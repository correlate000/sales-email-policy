#!/usr/bin/env python3
"""営業メール送信ポリシー違反を BQ contact_violations テーブルに記録する。

Usage:
    # 最小例: フォーム選択違反
    python3 record-violation.py \\
        --type form_category_violation \\
        --sender-email "spam@example.co.jp" \\
        --sender-name "Tarou Yamada" \\
        --sender-company "Example Inc." \\
        --selected-subject "事業構想・戦略設計について" \\
        --invoice-amount 10000

    # フォーム外送信（初回・不当利得）
    python3 record-violation.py \\
        --type out_of_form_first \\
        --sender-email "sales@example.co.jp" \\
        --received-at "2026-05-18T10:00:00+09:00" \\
        --invoice-amount 10000

    # 偽装（金額自動2倍化）
    python3 record-violation.py \\
        --type category_disguise \\
        --sender-email "fake@example.co.jp" \\
        --selected-subject "協業やスポンサーシップに関するご相談" \\
        --invoice-amount 10000 \\
        --detection-hits "弊社サービス|無料デモ"

冪等性:
    同一 sender_email + 同日 (occurred_at の日付部分) のレコードが既存の場合、
    新規行を作らずに既存レコードの violation_id を返す（誤って二重請求しない）。
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import uuid
from typing import Optional

try:
    from google.cloud import bigquery
except ImportError:
    print(
        "[error] google-cloud-bigquery is not installed.\n"
        "  pip install google-cloud-bigquery",
        file=sys.stderr,
    )
    sys.exit(2)

PROJECT_ID = os.environ.get("BQ_PROJECT_ID", "correlate-workspace")
DATASET_ID = os.environ.get("BQ_DATASET_ID", "isvd_sdi")
TABLE_ID = "contact_violations"

VALID_TYPES = {
    "form_category_violation",
    "out_of_form_first",
    "out_of_form_resubmit",
    "category_disguise",
}


def _now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def _domain_of(email: str) -> str:
    return email.split("@", 1)[1] if "@" in email else ""


def check_duplicate(
    client: bigquery.Client, sender_email: str, occurred_date: str
) -> Optional[str]:
    """同日同送信者の既存違反 ID を返す。なければ None。"""
    q = f"""
    SELECT violation_id
    FROM `{PROJECT_ID}.{DATASET_ID}.{TABLE_ID}`
    WHERE sender_email = @email
      AND DATE(COALESCE(submitted_at, received_at)) = @d
    LIMIT 1
    """
    cfg = bigquery.QueryJobConfig(
        query_parameters=[
            bigquery.ScalarQueryParameter("email", "STRING", sender_email),
            bigquery.ScalarQueryParameter("d", "DATE", occurred_date),
        ]
    )
    job = client.query(q, job_config=cfg)
    for row in job.result():
        return row.violation_id
    return None


def insert_violation(client: bigquery.Client, row: dict) -> str:
    table_ref = f"{PROJECT_ID}.{DATASET_ID}.{TABLE_ID}"
    errors = client.insert_rows_json(table_ref, [row])
    if errors:
        print(f"[error] BQ insert failed: {errors}", file=sys.stderr)
        sys.exit(1)
    return row["violation_id"]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--type", required=True, choices=sorted(VALID_TYPES))
    parser.add_argument("--sender-email", required=True)
    parser.add_argument("--sender-name", default="")
    parser.add_argument("--sender-company", default="")
    parser.add_argument("--corporate-number", default="")
    parser.add_argument("--registered-address", default="")
    parser.add_argument("--selected-subject", default="")
    parser.add_argument("--detection-hits", default="")
    parser.add_argument("--submitted-at", default="")
    parser.add_argument("--received-at", default="")
    parser.add_argument("--invoice-amount", type=int, required=True)
    parser.add_argument("--tax-rate", type=float, default=0.10)
    parser.add_argument("--evidence-url", default="")
    parser.add_argument("--operator-note", default="")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="BQ insert を行わず、生成行を JSON で stdout に出す",
    )
    args = parser.parse_args()

    # Auto-double for disguise (per sales-email-policy Article 4)
    invoice_amount = args.invoice_amount
    if args.type == "category_disguise":
        invoice_amount = invoice_amount * 2

    tax = round(invoice_amount * args.tax_rate)
    total = invoice_amount + tax

    occurred = args.submitted_at or args.received_at
    if not occurred:
        print(
            "[error] either --submitted-at or --received-at is required",
            file=sys.stderr,
        )
        return 2

    occurred_date = occurred[:10]  # YYYY-MM-DD

    domain = _domain_of(args.sender_email)
    now = _now_iso()
    invoice_due = (
        dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=14)
    ).isoformat()

    row = {
        "violation_id": str(uuid.uuid4()),  # client-side採番（BQ DEFAULTの保険）
        "violation_type": args.type,
        "submitted_at": args.submitted_at or None,
        "received_at": args.received_at or None,
        "sender_email": args.sender_email,
        "sender_domain": domain,
        "sender_name": args.sender_name or None,
        "sender_company": args.sender_company or None,
        "corporate_number": args.corporate_number or None,
        "registered_address": args.registered_address or None,
        "selected_subject": args.selected_subject or None,
        "detection_hits": args.detection_hits or None,
        "invoice_number": f"ISVD-SEP-{dt.datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6]}",
        "invoice_amount": invoice_amount,
        "tax_amount": tax,
        "invoice_total": total,
        "invoice_issued_at": now,
        "invoice_due_at": invoice_due,
        "invoice_pdf_url": None,
        "demand_letter_sent_at": None,
        "demand_letter_tracking": None,
        "status": "invoiced",
        "paid_at": None,
        "evidence_url": args.evidence_url or None,
        "operator_note": args.operator_note or None,
        "created_at": now,
        "updated_at": now,
    }

    if args.dry_run:
        json.dump(row, sys.stdout, ensure_ascii=False, indent=2)
        sys.stdout.write("\n")
        return 0

    client = bigquery.Client(project=PROJECT_ID)
    existing = check_duplicate(client, args.sender_email, occurred_date)
    if existing:
        print(
            f"[skip] duplicate violation for {args.sender_email} on "
            f"{occurred_date} already recorded: {existing}",
            file=sys.stderr,
        )
        print(existing)
        return 0

    violation_id = insert_violation(client, row)
    print(violation_id)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
