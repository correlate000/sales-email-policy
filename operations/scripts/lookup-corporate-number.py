#!/usr/bin/env python3
"""法人番号公表サイトから登記情報（社名・住所）を取得する補助スクリプト。

国税庁の法人番号公表サイト Web-API v4 を利用する。

**前提**: NTA Web-API は app id（アプリケーション ID）が必須。事前に
https://www.houjin-bangou.nta.go.jp/webapi/ で登録のうえ、環境変数
`NTA_APP_ID` に設定すること。未設定の場合は本スクリプトはフェイルし、
代替手段（登記情報提供サービス: https://www1.touki.or.jp/ 1件332円）を
案内する。

Usage:
    export NTA_APP_ID="<app id>"

    # 法人番号から検索
    python3 lookup-corporate-number.py --number 1234567890123

    # 社名から検索（部分一致）
    python3 lookup-corporate-number.py --name "株式会社サンプル"

    # メールドメインから企業推定（疑似的、社名候補をユーザーに提示）
    python3 lookup-corporate-number.py --domain example.co.jp

Reference:
    https://www.houjin-bangou.nta.go.jp/webapi/
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from typing import Optional

NTA_API_BASE = "https://api.houjin-bangou.nta.go.jp/4"
NTA_APP_ID_ENV = "NTA_APP_ID"


def _require_app_id() -> str:
    """環境変数から NTA app id を取得。未設定なら代替手段を案内して終了。"""
    app_id = os.environ.get(NTA_APP_ID_ENV, "").strip()
    if not app_id:
        print(
            "[error] NTA_APP_ID is not set. The NTA Corporate Number Web-API "
            "requires a registered app id.\n"
            "  1) Register at https://www.houjin-bangou.nta.go.jp/webapi/\n"
            "  2) export NTA_APP_ID=\"<your app id>\"\n"
            "Or, for one-off lookups, use the paid Registry Information "
            "Service (https://www1.touki.or.jp/ — JPY 332 / record).",
            file=sys.stderr,
        )
        sys.exit(2)
    return app_id


@dataclass
class CorporateRecord:
    corporate_number: str
    name: str
    name_kana: Optional[str]
    postal_code: Optional[str]
    address: str
    process_type: Optional[str]
    close_date: Optional[str]

    def to_dict(self) -> dict:
        return {
            "corporate_number": self.corporate_number,
            "name": self.name,
            "name_kana": self.name_kana,
            "postal_code": self.postal_code,
            "address": self.address,
            "process_type": self.process_type,
            "close_date": self.close_date,
        }


def _http_get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "isvd-legal-lookup/1.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        return resp.read()


def _parse_xml(payload: bytes) -> list[CorporateRecord]:
    root = ET.fromstring(payload)
    out: list[CorporateRecord] = []
    for corp in root.findall(".//corporation"):
        def text(tag: str) -> Optional[str]:
            el = corp.find(tag)
            return el.text if el is not None and el.text else None

        out.append(
            CorporateRecord(
                corporate_number=text("corporateNumber") or "",
                name=text("name") or "",
                name_kana=text("furigana"),
                postal_code=text("postCode"),
                address="".join(
                    filter(
                        None,
                        [
                            text("prefectureName"),
                            text("cityName"),
                            text("streetNumber"),
                        ],
                    )
                ),
                process_type=text("process"),
                close_date=text("closeDate"),
            )
        )
    return out


def lookup_by_number(number: str) -> list[CorporateRecord]:
    """法人番号13桁から検索。NTA Web-API は app id 必須。"""
    app_id = _require_app_id()
    url = (
        f"{NTA_API_BASE}/num"
        f"?id={urllib.parse.quote(app_id)}"
        f"&number={urllib.parse.quote(number)}"
        f"&type=12"
    )
    try:
        payload = _http_get(url)
    except Exception as e:
        print(f"[error] HTTP fetch failed: {e}", file=sys.stderr)
        return []
    return _parse_xml(payload)


def lookup_by_name(name: str, mode: int = 2) -> list[CorporateRecord]:
    """社名から検索。mode=1: 前方一致, mode=2: 部分一致 (default)."""
    app_id = _require_app_id()
    url = (
        f"{NTA_API_BASE}/name"
        f"?id={urllib.parse.quote(app_id)}"
        f"&name={urllib.parse.quote(name)}"
        f"&mode={mode}"
        f"&type=12"
    )
    try:
        payload = _http_get(url)
    except Exception as e:
        print(f"[error] HTTP fetch failed: {e}", file=sys.stderr)
        return []
    return _parse_xml(payload)


def suggest_from_domain(domain: str) -> list[str]:
    """メールドメインから社名候補を推定する（簡易ヒューリスティック）。

    例: "yokoyama-consulting.co.jp" → ["yokoyama-consulting", "yokoyama"]
    """
    base = domain.split(".")[0]
    candidates = [base]
    for sep in ("-", "_"):
        if sep in base:
            candidates.extend(base.split(sep))
    # 重複除去 + 短すぎる候補除外
    seen: set[str] = set()
    out = []
    for c in candidates:
        if len(c) < 3:
            continue
        if c in seen:
            continue
        seen.add(c)
        out.append(c)
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    src = parser.add_mutually_exclusive_group(required=True)
    src.add_argument("--number", help="法人番号 (13桁)")
    src.add_argument("--name", help="社名（部分一致）")
    src.add_argument("--domain", help="メールドメインから社名候補を推定")
    parser.add_argument("--json", action="store_true", help="JSON で出力")
    args = parser.parse_args()

    records: list[CorporateRecord] = []
    if args.number:
        records = lookup_by_number(args.number)
    elif args.name:
        records = lookup_by_name(args.name)
    elif args.domain:
        candidates = suggest_from_domain(args.domain)
        if not candidates:
            print(
                f"[info] no plausible name candidates from domain {args.domain}",
                file=sys.stderr,
            )
            return 1
        print(
            f"[info] domain={args.domain} → name candidates: "
            + ", ".join(candidates),
            file=sys.stderr,
        )
        for c in candidates:
            records.extend(lookup_by_name(c))

    if not records:
        print("[info] no matching corporations found", file=sys.stderr)
        return 1

    if args.json:
        json.dump(
            [r.to_dict() for r in records],
            sys.stdout,
            ensure_ascii=False,
            indent=2,
        )
        sys.stdout.write("\n")
    else:
        for r in records:
            print(f"法人番号: {r.corporate_number}")
            print(f"社名:     {r.name}")
            if r.name_kana:
                print(f"フリガナ: {r.name_kana}")
            if r.postal_code:
                print(f"郵便番号: 〒{r.postal_code}")
            print(f"所在地:   {r.address}")
            if r.close_date:
                print(f"閉鎖日:   {r.close_date}")
            print("---")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
