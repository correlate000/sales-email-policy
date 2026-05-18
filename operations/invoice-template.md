<!--
請求書テンプレ — 営業メール送信ポリシー違反
適用規程: https://isvd.or.jp/sales-email-policy (適用開始 2026-06-01)

【使い方】
1. `{{var}}` プレースホルダを手動で置換、または以下のような sed で一括置換:
     sed -e 's/{{violation_id}}/abc123/' -e 's/{{issued_date}}/2026-06-15/' ... \
       invoice-template.md > out.md
2. pandoc で PDF 化:
     pandoc out.md -o invoice.pdf \
       --pdf-engine=lualatex -V mainfont="Hiragino Sans" \
       --css=~/dev/shared/proposal-kit/estimate-style.css
3. ~/dev/scripts/legal/record-violation.py で BQ に記録（invoice_pdf_url 後追い更新可）

【Handlebars 風記法だが処理は手動】
本テンプレに Handlebars テンプレートエンジンは適用していない。`{{#if disguise}}` は
disguise=true の場合のみ該当行を残し、else は手動削除する運用。
-->

# 請求書

**請求書番号**: ISVD-SEP-{{violation_id}}
**発行日**: {{issued_date}}
**支払期限**: {{due_date}} （発行日から14日）

---

**請求先**:
{{sender_company_or_name}} 御中
{{sender_name}} 様
（メール: {{sender_email}}）

---

**発行元**:
一般社団法人 社会構想デザイン機構（ISVD）
代表理事 横田 直也
〒112-0001 東京都文京区白山2-22-20
Email: contact@isvd.or.jp

---

## ご請求内容

下記のとおり、貴殿（または貴社）より {{occurred_date}} に当法人宛てに送信された営業連絡について、当法人サイトに公開されている「営業メール送信ポリシー」（https://isvd.or.jp/sales-email-policy ）第4条所定の手数料をご請求申し上げます。

| 品目 | 内容 | 金額（税別） |
|------|------|------------:|
| 営業連絡受領手数料 | {{violation_type_label}} | ¥{{invoice_amount}} |
{{#if disguise}}
| カテゴリ偽装違反金 | 同条第3項に基づく加算（2倍適用） | ¥{{disguise_penalty}} |
{{/if}}
| **小計** | | **¥{{subtotal}}** |
| 消費税（10%） | | ¥{{tax}} |
| **合計** | | **¥{{total}}** |

---

## 違反内容（証拠）

- **送信日時**: {{occurred_at}}
- **送信経路**: {{channel}}（フォーム選択違反 / フォーム外送信）
- **選択カテゴリ**（フォーム送信の場合）: {{selected_subject}}
- **検出シグナル**: {{detection_hits}}
- **元メール保管**: {{evidence_url}}

---

## お支払方法

下記口座へ、支払期限までに振込送金してください。振込手数料は貴殿（貴社）負担とします。

```
金融機関名:    {{bank_name}}
支店名:        {{branch_name}}
口座種別:      {{account_type}}
口座番号:      {{account_number}}
口座名義:      {{account_holder}}
```

---

## 注意事項

1. 支払期限までにお支払いいただけない場合、当法人は登記情報・公開情報等に基づき貴殿（貴社）の所在地を特定のうえ、内容証明郵便による催告手続に移行することがあります。
2. 本請求に異議がある場合は、支払期限までに書面（メール可）にてその旨をご通知ください。
3. 本請求書の根拠規程の全文は <https://isvd.or.jp/sales-email-policy> をご参照ください。

---

ご不明な点は contact@isvd.or.jp までお問い合わせください。
