# Implementation Guide

Web フォーム + API + 通知の参考実装。フレームワーク非依存の核（`contact-spam-filter.ts`）+ Next.js サンプル + React フォームサンプル の構成。

## Files

| File | Role | Framework |
|------|------|-----------|
| `contact-spam-filter.ts` | カテゴリ偽装検知 + spam検知。純粋関数。 | node 環境ならどこでも |
| `contact-spam-filter.test.ts` | テスト (node:test) | node:test (Node 18+) |
| `api-route.example.ts` | API バリデーション + 通知ロジック | Next.js 15+ App Router (要 adapt) |
| `form-client.example.tsx` | 同意チェックボックス UI | React 18+ (要 adapt) |

## Integration Steps

### 1. spam-filter を統合

`contact-spam-filter.ts` をプロジェクトの `src/lib/` 等にコピー。依存関係なし。テスト実行:

```bash
npx tsx --test contact-spam-filter.test.ts
```

### 2. API route を統合

`api-route.example.ts` を参考に、自プロジェクトの API ハンドラに以下のロジックを組み込む:

- 必須: 同意ガード（`SALES_ACK_REQUIRED` / `SALES_PAID_ACK_REQUIRED`）
- 必須: 偽装検知（`detectSalesContentInNonSalesCategory`）
- 必須: Discord 通知の PII redaction（SHA-256 ハッシュ化）
- 推奨: BigQuery 等への送信記録（[database/](../database/) 参照）

### 3. フォーム UI を統合

`form-client.example.tsx` を参考に、自プロジェクトのフォームに以下を組み込む:

- 必須: 営業以外カテゴリでの「営業内容を含まない」必須チェックボックス
- 必須: 営業カテゴリ選択時の有料相談同意（二重同意）
- 必須: ARIA 属性（`aria-invalid` / `aria-describedby` / `aria-live`）
- 必須: エラー時のフォーカス + scrollIntoView
- 必須: honeypot フィールド（website / fax）
- 必須: renderedAt タイムスタンプ送信

### 4. 環境変数

```bash
CONTACT_NOTIFY_EMAIL=admin@example.org          # 管理通知の宛先
NEXT_PUBLIC_SITE_URL=https://example.org        # サイト URL（規約リンク用）
CONTACT_DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...  # 任意
RESEND_API_KEY=re_...                            # メール送信プロバイダ（任意）
```

## Adaptation Notes

- **Next.js 以外**: `api-route.example.ts` の `NextRequest`/`NextResponse` を自フレームワークの request/response に置換
- **React 以外**: `form-client.example.tsx` の hooks 部分を自フレームワークの reactivity に置換
- **メール送信プロバイダ**: Resend, SendGrid, SES, Mailgun 等に置換
- **データベース**: BigQuery は example。Postgres, MySQL, DynamoDB 等に置換可
- **i18n**: STRINGS オブジェクトを自プロジェクトの i18n ライブラリに置換

## Critical Points (Do Not Modify)

以下は規程と整合させるため、改変しないでください。

- 同意ガードの順序（営業判定 → 該当 ack 検証）
- Discord 通知の PII redaction（規約 第9条第2項）
- 偽装検知の閾値（2 ヒット以上）
- `isSalesSubject` boolean 送信（i18n stability）

これらを改変すると規程の法的根拠が崩れます。

## Testing

```bash
# Unit tests
npx tsx --test contact-spam-filter.test.ts

# Manual flow test
1. フォームを開く
2. 営業以外のカテゴリを選択
3. ack なしで送信 → SALES_ACK_REQUIRED エラー、該当チェックボックスに focus
4. ack ON、送信 → 成功
5. 営業カテゴリを選択
6. paid ack なしで送信 → SALES_PAID_ACK_REQUIRED エラー
7. paid ack ON、送信 → 成功
8. 営業以外のカテゴリ + 営業文言の本文（例: 「弊社サービスの SEO 対策をご提案」）
   → 200 OK だが BQ block_reason: "sales_category_disguise"、管理メールに警告
```
