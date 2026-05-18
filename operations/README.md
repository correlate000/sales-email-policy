# Operations

請求書発行・内容証明送付・違反履歴記録の運用ドキュメント + スクリプト一式。

## Files

| File | Use |
|------|-----|
| `invoice-template.md` | 請求書テンプレ（手動置換 + pandoc PDF 化） |
| `demand-letter-template.md` | 内容証明郵便用 催告書テンプレ |
| `scripts/lookup-corporate-number.py` | 国税庁法人番号 Web-API v4 連携（住所特定） |
| `scripts/record-violation.py` | BigQuery `contact_violations` テーブルへの違反履歴 INSERT |

## Workflow

```
[1] フォーム送信 or フォーム外メール受信
       │
       ▼
[2] 管理通知メール確認 ([⚠️ 営業] or [⚠️ カテゴリ偽装疑い])
       │     └ Discord 通知（CONTACT_DISCORD_WEBHOOK_URL 設定時）
       ▼
[3] 請求判断
       ├ 営業価値ありそう → 聞く（無料 or 有料相談）
       ├ 悪質 → 請求実施
       └ それ以外 → ブラックリスト即時
       ▼
[4-a] 請求実施
       │ invoice-template.md → pandoc PDF 化 → メール送付（14日支払期限）
       ▼
[5] BQ contact_violations に行追加（record-violation.py）
       │ status: invoiced
       ▼
[6] 14日後の確認:
       ├ 入金あり → status: paid
       ├ 入金なし & 法人特定可能 → demand-letter-template.md で内容証明
       │                          → status: unpaid
       └ 入金なし & 法人特定不可 → status: abandoned + ドメインBL化

[4-b] 請求不要と判断: ブラックリスト化のみ（管理メール内のリンクから1クリック）
```

## Legal Construction Reference (請求書に必ず記載すべき根拠)

| 経路 | 法的根拠 | 請求書記載例 |
|------|---------|------------|
| フォーム経由・営業カテゴリ | 民法第522条以下（契約）+ 第548条の2（定型約款） | 「貴殿の同意のうえ送信された営業連絡に対する受領手数料」 |
| フォーム選択違反 | 民法第548条の2 + 第95条第3項 | 「貴殿が同意した『営業目的を含まない』との表示に違反する送信に対する手数料」 |
| **フォーム外送信・初回** | **民法第709条**（不法行為）+ 第1条第2項信義則 + 特電法第3条 | 「貴殿が当法人サイト公開の本ポリシーに定める注意義務に違反して送信した営業連絡により当法人が被った業務妨害に対する損害賠償」 |
| フォーム外送信・再送 | 規約引用通知後14日経過、契約構成準用 | 「規約引用通知（YYYY-MM-DD 送付）受領後14日経過後の再送に対する受領手数料」 |

### ⚠️ 請求実務での禁則事項

- **「不当利得」「民法703条」を引用してはなりません**。本規程は民法703条を一切根拠としていません
- 海外送信者への請求は管轄合意があるものの執行困難。回収目的より抑止・受信拒否を優先
- 金額の独自上乗せ禁止。基準額（10,000円）+ 偽装2倍以外の請求発行は別途規約改訂が必要

## Required Environment Variables

```bash
# 法人番号 Web-API（lookup-corporate-number.py）
NTA_APP_ID=xxxxxxxx       # https://www.houjin-bangou.nta.go.jp/webapi/ で取得

# BigQuery（record-violation.py）
BQ_PROJECT_ID=your-project-id
BQ_DATASET_ID=your_dataset

# Google Cloud 認証
GOOGLE_APPLICATION_CREDENTIALS=/path/to/sa-key.json
```

## Damage Calculation Basis (運用台帳用)

請求金額 ¥10,000 / 通の積算根拠:

| 内訳 | 工数 | 単価 | 金額 |
|------|----:|----:|----:|
| メール内容確認（適用除外・セーフハーバー審査含む） | 30分 | ¥3,000/h | ¥1,500 |
| 証拠保全（ヘッダー含む保存、Drive 改ざん防止） | 15分 | ¥3,000/h | ¥750 |
| 規約引用通知の作成・送信（フォーム外） | 20分 | ¥3,000/h | ¥1,000 |
| BQ contact_violations へのレコード作成 | 10分 | ¥3,000/h | ¥500 |
| 受信拒否措置の実施 | 5分 | ¥3,000/h | ¥250 |
| 請求書作成・PDF化・送付 | 30分 | ¥3,000/h | ¥1,500 |
| **人件費小計** | | | **¥5,500** |
| 法務監査・規程運用維持・異議申立対応の按分 | | | ¥4,500 |
| **合計** | | | **¥10,000** |

訴訟になった場合の損害立証用に、**実際の対応工数を時系列で記録**しておくこと。詳細は [../docs/damage-calculation.md](../docs/damage-calculation.md) を参照。

## Templates Usage

```bash
# 請求書 PDF 化
sed -e 's/{{violation_id}}/abc123/' \
    -e 's/{{issued_date}}/2026-06-15/' \
    -e 's/{{due_date}}/2026-06-29/' \
    invoice-template.md > out.md
pandoc out.md -o invoice.pdf --pdf-engine=lualatex -V mainfont="Hiragino Sans"
```

`{{#if disguise}}` は disguise=true の場合のみ該当行を残し、else は手動削除する運用です。
