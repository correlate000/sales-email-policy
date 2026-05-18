-- BQ migration: contact_violations table
-- Generated: 2026-05-18
-- Owner: ISVD operations (横田)
--
-- Purpose:
--   Track invoiced violations under the Sales Email Policy
--   (src/content/{ja,en}/legal/sales-email-policy.mdx).
--
--   Source records live in `contact_submissions`. When the operator
--   decides to invoice a sender (sales subject submission or category
--   disguise detected), a row is appended here.
--
-- Apply:
--   bq query --use_legacy_sql=false --location=US < db/migrations/2026-05-18-contact-violations.sql
--
-- Idempotent: uses CREATE TABLE IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS `correlate-workspace.isvd_sdi.contact_violations` (
  -- 違反ID (BigQuery DEFAULT で UUID v4 自動採番)
  violation_id     STRING DEFAULT GENERATE_UUID() NOT NULL,
  -- 違反種別: "out_of_form_first" / "out_of_form_resubmit" / "form_category_violation" / "category_disguise"
  violation_type   STRING NOT NULL,
  -- 元の contact_submissions レコードの submitted_at (フォーム送信の場合)
  submitted_at     TIMESTAMP,
  -- フォーム外メールの場合は受信日時を別途記録
  received_at      TIMESTAMP,
  -- 送信者
  sender_email     STRING NOT NULL,
  sender_domain    STRING,
  sender_name      STRING,
  sender_company   STRING,
  -- 法人特定 (任意。法人番号公表サイトから取得した値)
  corporate_number STRING,
  registered_address STRING,
  -- 偽装の場合の選択カテゴリ
  selected_subject STRING,
  -- 検出パターン (sales-disguise シグナル / null if manual classification)
  detection_hits   STRING,
  -- 請求書発行
  invoice_number   STRING,
  invoice_amount   INT64,  -- 税別 (JPY)
  tax_amount       INT64,
  invoice_total    INT64,
  invoice_issued_at TIMESTAMP,
  invoice_due_at   TIMESTAMP,
  invoice_pdf_url  STRING,
  -- 内容証明
  demand_letter_sent_at TIMESTAMP,
  demand_letter_tracking STRING,
  -- 状態: "pending" / "invoiced" / "paid" / "unpaid" / "abandoned" / "disputed"
  status           STRING NOT NULL,
  paid_at          TIMESTAMP,
  -- 証拠保全
  evidence_url     STRING,  -- 元メールの保管先 (Drive 等)
  -- 運用メモ
  operator_note    STRING,
  -- 監査用
  created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP() NOT NULL,
  updated_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP() NOT NULL
)
PARTITION BY DATE(created_at)
CLUSTER BY status, violation_type, sender_domain;

-- Idempotency guard: emit a soft-fail (via ASSERT_FALSE) if a row would
-- duplicate an existing (sender_email, occurred date) pair when invoked
-- through record-violation.py. The script wraps INSERT with a MERGE check.
-- (BigQuery does not support table comments via DDL beyond schema; see INFORMATION_SCHEMA.)
