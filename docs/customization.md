# Customization Guide

本リポジトリの規程・実装を自組織用にカスタマイズする手順。

## 必須カスタマイズ項目

### 1. 組織名・連絡先

`policy/sales-email-policy.ja.mdx` および `.en.mdx` で以下を置換:

```
当法人 → [貴組織の正式名称]
isvd.or.jp → [貴組織のドメイン]
contact@isvd.or.jp → [貴組織の連絡先メール]
東京都文京区白山2-22-20 → [貴組織の所在地]
代表理事 横田直也 → [貴組織の代表者]
合同会社コラレイトデザイン → [関連法人があれば]
ISVD → [短縮名]
```

正規表現で一括置換可能（vim・sed・各エディタの全置換）。

### 2. 金額

第4条の表で以下を貴組織の実費見合いに調整:

```
受領手数料: 10,000円 → [貴組織の積算結果]
カテゴリ偽装違反金: 20,000円 → [上記の2倍]
営業相談料: 30分10,000円 → [貴組織の相談単価]
```

積算は [docs/damage-calculation.md](damage-calculation.md) を参照。

### 3. 適用日

frontmatter の `effectiveFrom` と本文の「適用開始日」を:

```
2026-06-01 → [公開日から14日以上後の日付]
```

### 4. セーフハーバーの活動領域

第2条第2項第1号で、貴組織の事業領域に書き換え:

```
社会課題解決・公共資産活用・NPO 実務・統計データ分析・教育機関連携・PPP/PFI
→ [貴組織の事業領域]
```

### 5. 連絡先メールアドレス（実装側）

`implementation/api-route.example.ts` の環境変数:

```bash
CONTACT_NOTIFY_EMAIL=admin@example.org  # 貴組織の管理通知宛
NEXT_PUBLIC_SITE_URL=https://example.org  # 貴組織のサイト URL
```

## 推奨カスタマイズ項目

### 6. シグナル辞書（営業判定）

`implementation/contact-spam-filter.ts` の `SALES_BODY_PATTERNS` を、貴組織の事業文脈に合わせて調整:

```typescript
const SALES_BODY_PATTERNS: RegExp[] = [
  /弊社サービス|弊社製品|弊社ソリューション/,
  /ご提案させて(?:いただ|頂)/,
  // ... 追加・削除可能
];
```

例えば医療機関なら「治験」「医薬品営業」「医療機器のご案内」等を追加。

### 7. 異議申立先

第5条第2項の異議申立窓口を、専用メールアドレスに変更する場合は明記:

```
書面（電子メール可）により異議を申し立てる
→ 書面または objection@example.org 宛てメールにより異議を申し立てる
```

### 8. 管轄裁判所

第12条の管轄合意を、貴組織の所在地管轄に変更（自動的に変わる組織もあるが明示推奨）。

### 9. 業種別の追加例外

第5条第1項の適用除外に、貴組織特有の取引相手の例外を追加:

```
6. 当法人による事前の書面（メール含む）による営業連絡許可を得た送信者からの連絡
7. [貴組織特有の例外、例: 同業者の研究情報交換]
```

## オプションカスタマイズ項目

### 10. Discord 通知の削除

Discord を使わない組織は `api-route.example.ts` の `notifyDiscord` 部分を削除可能。プライバシーポリシー第9条第2項の記載も削除してよい。

### 11. BigQuery 以外への記録

`database/` の DDL は BigQuery 用。Postgres, MySQL に変換可能（DEFAULT GENERATE_UUID() は各DBの uuid_generate_v4() / uuid() に置換）。

### 12. 多言語対応

ja/en 以外の言語が必要な場合は、`policy/` に追加（中国語、韓国語、フランス語等）。CC BY 4.0 ライセンスのため改変・追加自由。

## カスタマイズ後のチェックリスト

公開前に以下を確認:

- [ ] 顧問弁護士に最終版規約の確認
- [ ] 貴組織のプライバシーポリシー・利用規約と整合性
- [ ] 貴組織の特商法表記（販売価格表）に営業相談を追加
- [ ] 損害額積算根拠の自組織用試算（[docs/damage-calculation.md](damage-calculation.md)）
- [ ] BQ migration の本番適用
- [ ] 環境変数（NTA_APP_ID, BQ_PROJECT_ID 等）の設定
- [ ] 公開告知バナーの掲載（適用開始まで14日以上）
- [ ] メール会員への変更通知メール送信

## ライセンス遵守

CC BY 4.0 の attribution 要件:

- 改変版を公開する場合、`policy/` の冒頭または末尾に以下を記載:

```
Based on the sales-email-policy by Naoya Yokota / Correlate Design / ISVD
(https://github.com/correlate000/sales-email-policy), licensed under CC BY 4.0.
Modified for [your organization].
```

MIT ライセンス（コード）には attribution 要件ありますが、CC BY ほど厳格ではない（ファイル冒頭の LICENSE 記載保持で OK）。

## 採用報告

本リポジトリを採用した場合、README.md の「採用組織」セクションへの PR を歓迎します。先行採用組織は他組織への普及シグナルになります。
