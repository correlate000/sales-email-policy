# sales-email-policy

**Open-source policy template and reference implementation for charging the senders of unsolicited sales emails.**

無断営業メールの送信者に対し、民事的根拠（契約 + 不法行為）に基づき手数料・損害賠償を請求する仕組みを、規約 + 実装コード + 運用テンプレート + データベース DDL の一式として提供します。

> **本リポジトリは法的助言ではありません。** AI（Claude）と一般社団法人社会構想デザイン機構（ISVD）が実装した規程草案の公開版です。各組織で運用する場合は、必ず顧問弁護士の確認を経て自組織の実情に合わせ調整してください。詳細は [DISCLAIMER.md](DISCLAIMER.md) を参照。

## なぜ作ったか

無断営業メールは「個別には少額の迷惑」だが、累積すると深刻な社会的コストを発生させます。1 通の確認・削除に最低 30 秒。1 日 30 通受信する組織は、年間 50 時間を営業メール処理に奪われます。

既存対策（特電法・スパムフィルタ・ブラックリスト）はどれも「送信側の経済合理性を変えない」対症療法です。送信コスト 0 円が変わらないので、対症療法の累積で消耗する側が疲弊します。

本リポジトリは、**受信側に発生する実費を、送信側に転嫁する経済構造の組み替え**を、規約と実装の一式として提供します。

## 構成

```
sales-email-policy/
├── README.md                    # 本ファイル
├── DISCLAIMER.md                # 法的免責、利用前の確認事項
├── LICENSE-CODE                 # MIT (implementation, scripts, database)
├── LICENSE-DOCS                 # CC BY 4.0 (policy text, operations docs)
├── policy/                      # 規程本体 (ja/en)
│   ├── sales-email-policy.ja.mdx
│   └── sales-email-policy.en.mdx
├── implementation/              # Web フォーム + API 実装の参考コード
│   ├── README.md
│   ├── contact-spam-filter.ts        # カテゴリ偽装検知 + spam検知
│   ├── contact-spam-filter.test.ts
│   ├── api-route.example.ts          # API バリデーション + 通知
│   └── form-client.example.tsx       # 同意チェックボックス UI
├── operations/                  # 運用テンプレート + スクリプト
│   ├── README.md
│   ├── invoice-template.md           # 請求書テンプレ
│   ├── demand-letter-template.md     # 内容証明テンプレ
│   └── scripts/
│       ├── lookup-corporate-number.py    # 国税庁法人番号 Web-API
│       └── record-violation.py           # BQ 違反記録
├── database/                    # BQ DDL
│   ├── contact-violations.sql
│   └── contact-violations-summary.sql
└── docs/                        # 解説ドキュメント
    ├── legal-construction.md         # 経路別法的構成
    ├── damage-calculation.md         # 損害額積算根拠
    └── customization.md              # 各組織向けカスタマイズガイド
```

## 法的構成のサマリー

経路ごとに異なる法的根拠で請求権を構成します。

| 経路 | 法的根拠 |
|------|---------|
| フォーム経由・営業カテゴリで同意 | 民法第522条以下（契約）+ 第548条の2（定型約款） |
| フォーム選択違反 | 民法第548条の2 + 第95条第3項（錯誤封じ） |
| フォーム外送信・初回 | 民法第709条（不法行為）+ 第1条第2項（信義則）+ 特電法第3条（オプトイン） |
| フォーム外送信・再送 | 規約引用通知後14日経過、契約構成準用 |

詳細は [docs/legal-construction.md](docs/legal-construction.md) を参照。

## 採用組織

本リポジトリの規程・実装を採用している組織を PR で追加してください。

- 一般社団法人社会構想デザイン機構（ISVD）<https://isvd.or.jp/sales-email-policy> — 2026-05-25 適用開始

## クイックスタート

1. [DISCLAIMER.md](DISCLAIMER.md) を読む
2. [policy/sales-email-policy.ja.mdx](policy/sales-email-policy.ja.mdx) を自組織用にカスタマイズ（[docs/customization.md](docs/customization.md) 参照）
3. 顧問弁護士に規程内容を確認
4. [implementation/](implementation/) のコードを自社サイトに統合
5. [database/](database/) の DDL を BigQuery 等に適用
6. [operations/](operations/) のテンプレートで請求書・内容証明を作成
7. サイトに規程を公開し、7〜14日の周知期間後に適用開始

## Professional Adoption Support / 有償導入支援

The full suite is open-sourced, so any organization may, in principle, adopt it independently. However, rather than directly using an AI-drafted regulation as-is, we recommend adapting it to your organization's business, operational structure, and legal-risk tolerance, with a review by your own legal counsel. The Institute (ISVD) offers paid adoption support in three tiers.

本リポジトリは OSS として公開しているため、各組織が自前で導入することは制度上可能です。ただし AI 草案ベースの規程をそのまま採用するのではなく、各組織の事業内容・運用体制・法務リスク許容度に応じた調整と顧問弁護士のレビューを経ることを推奨しています。当法人（ISVD）では、本規程の他組織導入を伴走支援する有償サービスを提供しています。

| Tier / 段階 | Scope / 内容 | Fee / 価格帯 | Lead time |
|------------|-------------|------------|----------|
| 1. Regulation customization + lawyer review arrangement / 規程カスタマイズ＋弁護士レビュー手配 | Adjusts the regulation draft to your business; arranges paid review by a partner law firm. / 規程草案調整 + 提携弁護士事務所への有償レビュー手配 | JPY 100,000–300,000 | 2–4 weeks |
| 2. Regulation + implementation integration / 規程＋実装統合 | Includes form consent UI, API validation, BigQuery / Discord notification integration to your existing stack. / フォーム同意UI・APIバリデーション・BQ/Discord通知の実装統合 | JPY 500,000–1,000,000 | 4–8 weeks |
| 3. Organization-wide operation + training + monthly reports / 全社運用化＋研修・月次レポート | Objection-handling training, monthly violation reports, regulation revision support, lawyer referral window for disputes. / 異議申立対応研修、月次違反レポート、規程改訂支援、紛争時の弁護士連携窓口 | JPY 1,500,000+ / annual | Custom |

In light of Article 72 of the Attorneys Act, the Institute cannot itself act as legal representative in dispute handling (post-invoice response, litigation, payment demand). For dispute representation, the Institute refers clients to attorneys or law firms.

弁護士法第72条との関係から、当法人は紛争代理（請求書発行後の対応、訴訟・支払督促等）の直接代理はできません。紛争代理が必要な局面では弁護士または弁護士法人をご紹介する設計としています。

Initial paid consultation of 30 minutes (JPY 10,000 excl. tax) is available to discuss applicability and the most suitable tier. Contact: <https://isvd.or.jp/contact?subject=営業メール送信ポリシー導入のご相談> (ja) / <https://isvd.or.jp/en/contact?subject=Sales Email Policy adoption inquiry> (en).

## ライセンス

**デュアルライセンス**:

- 規程文書（`policy/`, `operations/*.md`, `docs/`）: [CC BY 4.0](LICENSE-DOCS)
- コード（`implementation/`, `operations/scripts/`, `database/`）: [MIT](LICENSE-CODE)

改変・再配布自由。改変版を運用する場合、`policy/` 部分の改変箇所を明示することを推奨します（CC BY 4.0 要件）。

## 貢献

- 規程の改善提案: Issue or PR
- 実装の改善: PR
- 他組織での採用報告: README の「採用組織」セクションへの PR

## 関連

- ISVD の解説記事: <https://isvd.or.jp/columns/sales-email-policy>（公開予定）
- 設計の思想と社会的意義: [docs/legal-construction.md](docs/legal-construction.md)

---

Generated with [Claude Code](https://claude.com/claude-code) (Opus 4.7) and curated by [Naoya Yokota](https://github.com/correlate000) / [Correlate Design G.K.](https://correlate.design) / [ISVD](https://isvd.or.jp).
