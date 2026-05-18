-- BQ view: contact_violations_summary
-- Generated: 2026-05-18
-- Purpose: 月次サマリー + 回収率 + 反復ドメインTOPを単一クエリで返す
--
-- Apply:
--   bq query --use_legacy_sql=false --location=US < db/views/contact-violations-summary.sql

CREATE OR REPLACE VIEW `correlate-workspace.isvd_sdi.contact_violations_summary` AS
WITH base AS (
  SELECT
    DATE_TRUNC(DATE(created_at), MONTH) AS month,
    violation_type,
    status,
    sender_domain,
    invoice_total,
    paid_at
  FROM `correlate-workspace.isvd_sdi.contact_violations`
),
monthly AS (
  SELECT
    month,
    COUNT(*) AS violations_count,
    COUNTIF(status = "invoiced") AS invoiced_count,
    COUNTIF(status = "paid") AS paid_count,
    COUNTIF(status IN ("unpaid", "abandoned")) AS unpaid_count,
    COUNTIF(status = "disputed") AS disputed_count,
    SUM(IF(status = "paid", invoice_total, 0)) AS recovered_jpy,
    SUM(IF(status IN ("invoiced", "paid", "unpaid"), invoice_total, 0)) AS billed_jpy,
    SAFE_DIVIDE(
      COUNTIF(status = "paid"),
      NULLIF(COUNTIF(status IN ("invoiced", "paid", "unpaid", "abandoned")), 0)
    ) AS recovery_rate,
    COUNTIF(violation_type = "out_of_form") AS out_of_form_count,
    COUNTIF(violation_type = "form_category_violation") AS form_category_count,
    COUNTIF(violation_type = "category_disguise") AS disguise_count
  FROM base
  GROUP BY month
)
SELECT * FROM monthly
ORDER BY month DESC;

-- Repeat-offender domains (top 20 last 365 days)
CREATE OR REPLACE VIEW `correlate-workspace.isvd_sdi.contact_violations_top_domains` AS
SELECT
  sender_domain,
  COUNT(*) AS violations_count,
  SUM(invoice_total) AS total_billed_jpy,
  COUNTIF(status = "paid") AS paid_count,
  MAX(created_at) AS last_violation_at,
  ANY_VALUE(sender_company) AS sample_company
FROM `correlate-workspace.isvd_sdi.contact_violations`
WHERE created_at >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 365 DAY)
  AND sender_domain IS NOT NULL
GROUP BY sender_domain
HAVING violations_count >= 2
ORDER BY violations_count DESC, total_billed_jpy DESC
LIMIT 20;
