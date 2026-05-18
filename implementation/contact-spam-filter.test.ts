import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  detectContactSpam,
  detectSalesContentInNonSalesCategory,
  looksLikeRandomString,
  looksLikeStrongRandomString,
} from "./contact-spam-filter";

describe("looksLikeRandomString", () => {
  it("flags long mixed-case ASCII gibberish", () => {
    assert.equal(looksLikeRandomString("pHgwfJxjOXxTVNcjFLcaJ"), true);
    assert.equal(looksLikeRandomString("WYKTXQhGUCdAaQXpnAVSMGl"), true);
    assert.equal(looksLikeRandomString("evwomLmgGJcLiqODZJQIGy"), true);
    assert.equal(looksLikeRandomString("yPRnKATJAmYowIjMnX"), true);
    assert.equal(looksLikeRandomString("RQUblobmUlAnZlYrkFXtNYJ"), true);
    assert.equal(looksLikeRandomString("oSqJXsopUxIGUVMRbRY"), true);
    assert.equal(looksLikeRandomString("cFlvYZcetaSJyFSHKaEPLuD"), true);
  });

  it("does not flag short names", () => {
    assert.equal(looksLikeRandomString("John"), false);
    assert.equal(looksLikeRandomString("JohnSmith"), false);
    assert.equal(looksLikeRandomString("OpenAI"), false);
  });

  it("does not flag names with whitespace", () => {
    assert.equal(looksLikeRandomString("John Smith"), false);
    assert.equal(looksLikeRandomString("Mary Jane Watson"), false);
  });

  it("does not flag Japanese names", () => {
    assert.equal(looksLikeRandomString("山田太郎"), false);
    assert.equal(looksLikeRandomString("やまだたろう"), false);
    assert.equal(looksLikeRandomString("一般社団法人ISVD研究所"), false);
  });

  it("does not flag legitimate longer English company names", () => {
    assert.equal(looksLikeRandomString("OpenAITechnology"), false);
    assert.equal(looksLikeRandomString("MarketingExperts"), false);
    assert.equal(
      looksLikeRandomString("OpenAITechnologyCorporation"),
      false,
    );
  });

  it("returns false for empty / undefined-ish input", () => {
    assert.equal(looksLikeRandomString(""), false);
    assert.equal(looksLikeRandomString("   "), false);
  });
});

describe("looksLikeStrongRandomString", () => {
  it("flags strings with extremely low vowel ratio", () => {
    // pHgwfJxjOXxTVNcjFLcaJ: vowels=2/19=10.5% (well below 15%)
    assert.equal(looksLikeStrongRandomString("pHgwfJxjOXxTVNcjFLcaJ"), true);
    // cFlvYZcetaSJyFSHKaEPLuD: vowels=3/23=13%
    assert.equal(looksLikeStrongRandomString("cFlvYZcetaSJyFSHKaEPLuD"), true);
  });

  it("flags strings with extremely high upper ratio", () => {
    // yPRnKATJAmYowIjMnX: 11/18 = 61% upper
    assert.equal(looksLikeStrongRandomString("yPRnKATJAmYowIjMnX"), true);
    // oSqJXsopUxIGUVMRbRY: 12/19 = 63%
    assert.equal(looksLikeStrongRandomString("oSqJXsopUxIGUVMRbRY"), true);
  });

  it("does not flag legitimate company names", () => {
    assert.equal(looksLikeStrongRandomString("OpenAITechnology"), false);
    assert.equal(
      looksLikeStrongRandomString("OpenAITechnologyCorporation"),
      false,
    );
    assert.equal(looksLikeStrongRandomString("MarketingExperts"), false);
  });

  it("does not flag short names", () => {
    assert.equal(looksLikeStrongRandomString("JohnSmith"), false);
    assert.equal(looksLikeStrongRandomString("OpenAI"), false);
  });
});

describe("detectContactSpam — bot examples", () => {
  it("blocks the example bot submissions on strong-signal alone", () => {
    const r1 = detectContactSpam({
      name: "pHgwfJxjOXxTVNcjFLcaJ",
      email: "m.uquj.awoj.os.e2.6@gmail.com",
      company: "WYKTXQhGUCdAaQXpnAVSMGl",
      referrer: "ZhIbqLexnLGfSPituEm",
      message: "oSqJXsopUxIGUVMRbRY",
    });
    assert.equal(r1.isSpam, true);
    assert.ok(r1.signals.some((s) => s.endsWith("strong-random")));

    const r2 = detectContactSpam({
      name: "evwomLmgGJcLiqODZJQIGy",
      email: "mcbaldwin@aol.com",
      company: "yPRnKATJAmYowIjMnX",
      referrer: "RQUblobmUlAnZlYrkFXtNYJ",
      message: "cFlvYZcetaSJyFSHKaEPLuD",
    });
    assert.equal(r2.isSpam, true);
    assert.ok(r2.signals.some((s) => s.endsWith("strong-random")));
  });

  it("blocks even single-field strong gibberish", () => {
    const r = detectContactSpam({
      name: "山田太郎",
      email: "test@example.com",
      company: "株式会社サンプル",
      message: "pHgwfJxjOXxTVNcjFLcaJxyzwQRTuvWX",
    });
    assert.equal(r.isSpam, true);
    assert.ok(r.signals.includes("message-strong-random"));
  });
});

describe("detectContactSpam — honeypot", () => {
  it("blocks if honeypot 'website' is filled", () => {
    const r = detectContactSpam({
      name: "山田太郎",
      email: "yamada@example.co.jp",
      message: "問い合わせです",
      website: "http://spam.example/",
    });
    assert.equal(r.isSpam, true);
    assert.ok(r.signals.includes("honeypot-website"));
  });

  it("blocks if honeypot 'fax' is filled", () => {
    const r = detectContactSpam({
      name: "山田太郎",
      email: "yamada@example.co.jp",
      message: "問い合わせです",
      fax: "555-1234",
    });
    assert.equal(r.isSpam, true);
    assert.ok(r.signals.includes("honeypot-fax"));
  });

  it("ignores empty honeypot", () => {
    const r = detectContactSpam({
      name: "山田太郎",
      email: "yamada@example.co.jp",
      message: "問い合わせです",
      website: "",
      fax: "   ",
    });
    assert.equal(r.isSpam, false);
  });
});

describe("detectContactSpam — submission timing", () => {
  it("blocks if submitted under 1.5s after render", () => {
    const now = Date.now();
    const r = detectContactSpam({
      name: "山田太郎",
      email: "yamada@example.co.jp",
      message: "問い合わせです",
      renderedAt: String(now - 100),
      receivedAt: now,
    });
    assert.equal(r.isSpam, true);
    assert.ok(r.signals.includes("submitted-too-fast"));
  });

  it("does not block normal-paced submission", () => {
    const now = Date.now();
    const r = detectContactSpam({
      name: "山田太郎",
      email: "yamada@example.co.jp",
      message: "問い合わせです",
      renderedAt: String(now - 30_000),
      receivedAt: now,
    });
    assert.equal(r.isSpam, false);
  });

  it("does not block when renderedAt missing", () => {
    const r = detectContactSpam({
      name: "山田太郎",
      email: "yamada@example.co.jp",
      message: "問い合わせです",
      receivedAt: Date.now(),
    });
    assert.equal(r.isSpam, false);
  });

  it("ignores absurd renderedAt values (clock skew / tampering)", () => {
    const now = Date.now();
    // renderedAt が遠未来 → elapsed が負の大きな値 → 判定対象外
    const r = detectContactSpam({
      name: "山田太郎",
      email: "yamada@example.co.jp",
      message: "問い合わせです",
      renderedAt: String(now + 365 * 24 * 60 * 60 * 1000),
      receivedAt: now,
    });
    assert.equal(r.isSpam, false);
  });
});

describe("detectContactSpam — gmail dot-trick + legit submissions", () => {
  it("flags the gmail dot-trick local part as a single signal only", () => {
    const r = detectContactSpam({
      name: "山田太郎",
      email: "m.uquj.awoj.os.e2.6@gmail.com",
      message: "問い合わせです",
    });
    assert.equal(r.isSpam, false);
    assert.ok(r.signals.includes("email-many-dots"));
  });

  it("does not block normal Japanese submissions", () => {
    const r = detectContactSpam({
      name: "山田太郎",
      email: "yamada@example.co.jp",
      company: "株式会社サンプル",
      referrer: "",
      message: "資料請求のご相談です。よろしくお願いいたします。",
    });
    assert.equal(r.isSpam, false);
    assert.equal(r.score, 0);
  });

  it("does not block normal English submissions", () => {
    const r = detectContactSpam({
      name: "John Smith",
      email: "john@acme.example",
      company: "Acme Inc.",
      referrer: "Referred by colleague",
      message: "I would like to inquire about your consulting services.",
    });
    assert.equal(r.isSpam, false);
    assert.equal(r.score, 0);
  });

  it("does not block legit long CamelCase company name with normal name", () => {
    const r = detectContactSpam({
      name: "John Smith",
      email: "john@example.com",
      company: "OpenAITechnologyCorporation",
      message: "Please contact us regarding partnership.",
    });
    assert.equal(r.isSpam, false);
  });
});

describe("detectSalesContentInNonSalesCategory", () => {
  it("flags sales-disguised submission under non-sales subject (2+ hits)", () => {
    const r = detectSalesContentInNonSalesCategory({
      subject: "協業やスポンサーシップに関するご相談",
      message:
        "突然のご連絡失礼いたします。弊社サービスのSEO対策について、無料デモのご提案させていただきたくご連絡しました。",
    });
    assert.equal(r.suspected, true);
    assert.ok(r.hits.length >= 2);
  });

  it("does not flag genuine collaboration inquiry", () => {
    const r = detectSalesContentInNonSalesCategory({
      subject: "協業やスポンサーシップに関するご相談",
      message:
        "ISVDの社会課題研究と弊団体の地域実践を組み合わせた共同研究を検討したく、ご相談させてください。",
    });
    assert.equal(r.suspected, false);
  });

  it("does not flag submissions under the sales category itself", () => {
    const r = detectSalesContentInNonSalesCategory({
      subject: "営業・セールスのご提案",
      message:
        "弊社サービスのSEO対策について、無料デモのご提案させていただきたく。",
    });
    assert.equal(r.suspected, false);
  });

  it("does not flag English sales-like single-hit inquiry", () => {
    const r = detectSalesContentInNonSalesCategory({
      subject: "Collaboration / Sponsorship Inquiries",
      message: "We'd love to discuss a potential partnership.",
    });
    assert.equal(r.suspected, false);
  });

  it("flags recruitment-agency sales disguised as career inquiry", () => {
    const r = detectSalesContentInNonSalesCategory({
      subject: "学生キャリア相談について",
      message:
        "突然のご連絡失礼いたします。エンジニアの紹介と採用支援について、ホワイトペーパーをお送りしたくご連絡しました。",
    });
    assert.equal(r.suspected, true);
  });
});
