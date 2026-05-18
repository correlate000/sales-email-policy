/**
 * Sample API route handler for processing contact-form submissions under the
 * Sales Email Policy.
 *
 * Framework: Next.js 15+ App Router (adapt as needed for other frameworks).
 *
 * Responsibilities:
 *   1. Validate explicit consent (SALES_ACK_REQUIRED / SALES_PAID_ACK_REQUIRED)
 *   2. Call detectSalesContentInNonSalesCategory() for category-disguise check
 *   3. Persist submission to a tracking table (e.g., BigQuery)
 *   4. Send admin notification email with disguise warning if applicable
 *   5. Send PII-redacted Discord notification for sales-related submissions
 *
 * **Adapt the BigQuery / Resend / Discord webhook integrations to your stack.**
 * The legal-logic parts (consent gates, disguise detection, PII redaction)
 * should be preserved as-is to stay aligned with the published Policy.
 */

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import crypto from "crypto";
import {
  detectContactSpam,
  detectSalesContentInNonSalesCategory,
} from "./contact-spam-filter";

// === Configuration ===========================================================

const NOTIFY_TO = process.env.CONTACT_NOTIFY_EMAIL || "contact@example.org";
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  "https://example.org";
const DISCORD_WEBHOOK_URL = process.env.CONTACT_DISCORD_WEBHOOK_URL || "";

/** Translated subject values that indicate a sales/solicitation inquiry. */
const SALES_SUBJECTS = [
  "営業・セールスのご提案", // ja
  "Sales / Business Proposals", // en
];

// === Helpers =================================================================

/**
 * Discord notification with PII redaction per Sales-Email-Policy Article 9 §2:
 * forward only the irreversible SHA-256 hash of the sender domain (first 8
 * hex chars), the subject line, and the block reason. The sender's full
 * email, name, and message body are never transmitted.
 */
async function notifyDiscord(content: string): Promise<void> {
  if (!DISCORD_WEBHOOK_URL) return;
  try {
    await fetch(DISCORD_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    });
  } catch (err) {
    console.error("[contact] Discord notification failed:", err);
  }
}

// === Main handler ============================================================

export async function POST(req: NextRequest) {
  try {
    const receivedAt = Date.now();
    const body = await req.json();
    const name = (body.name || "").trim();
    const email = (body.email || "").trim().toLowerCase();
    const company = (body.company || "").trim();
    const subject = (body.subject || "").trim();
    const referrer = (body.referrer || "").trim();
    const message = (body.message || "").trim();
    const renderedAt =
      typeof body.renderedAt === "string" ? body.renderedAt : "";
    const salesAcknowledged = body.salesAcknowledged === true;
    const salesPaidAcknowledged = body.salesPaidAcknowledged === true;

    // i18n-stable sales subject identity (preferred over string comparison).
    const isSales =
      body.isSalesSubject === true || SALES_SUBJECTS.includes(subject);

    if (!name) {
      return NextResponse.json({ error: "NAME_REQUIRED" }, { status: 400 });
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "EMAIL_INVALID" }, { status: 400 });
    }

    // Sales-email-policy explicit consent gate (Article 3).
    if (!isSales && !salesAcknowledged) {
      return NextResponse.json(
        { error: "SALES_ACK_REQUIRED" },
        { status: 400 },
      );
    }
    if (isSales && !salesPaidAcknowledged) {
      return NextResponse.json(
        { error: "SALES_PAID_ACK_REQUIRED" },
        { status: 400 },
      );
    }

    // Spam detection.
    const spamCheck = detectContactSpam({
      name,
      email,
      company,
      subject,
      referrer,
      message,
      website: typeof body.website === "string" ? body.website : "",
      fax: typeof body.fax === "string" ? body.fax : "",
      renderedAt,
      receivedAt,
    });

    // Category-disguise check.
    const disguise = isSales
      ? { suspected: false, hits: [] as string[] }
      : detectSalesContentInNonSalesCategory({
          subject,
          message,
          company,
          referrer,
        });

    const blockReason =
      (spamCheck?.isSpam ? spamCheck.reason : null) ||
      (disguise.suspected ? "sales_category_disguise" : null);
    const silentBlock = Boolean(spamCheck?.isSpam);

    // TODO: persist to your tracking table (e.g., BigQuery contact_submissions).
    // The schema includes: name, email, subject, message, submitted_at,
    // ip_hash, blocked (silent_block), block_reason.

    if (silentBlock) {
      console.log(
        `[contact] Silently blocked from ${email} (reason: ${blockReason})`,
      );
      return NextResponse.json(
        { success: true, code: "CONTACT_SUCCESS" },
        { status: 200 },
      );
    }

    // === Admin email notification ===========================================
    // TODO: integrate your email provider (Resend, SendGrid, SES, etc.)
    const adminSubjectPrefix = disguise.suspected
      ? "[⚠️ カテゴリ偽装疑い]"
      : isSales
        ? "[⚠️ 営業]"
        : "[お問い合わせ]";
    const adminBody = [
      `氏名: ${name}`,
      `メール: ${email}`,
      company ? `会社名: ${company}` : "",
      `ご用件: ${subject || "未選択"}`,
      "",
      "--- 本文 ---",
      message || "(本文なし)",
      "",
      disguise.suspected
        ? `--- カテゴリ偽装疑いシグナル (${disguise.hits.length}件) ---\n${disguise.hits.join(" / ")}`
        : "",
      "",
      "--- 同意状況 (営業メール送信ポリシー第3条) ---",
      `salesAcknowledged: ${salesAcknowledged ? "✅" : "—"}`,
      `salesPaidAcknowledged: ${salesPaidAcknowledged ? "✅" : "—"}`,
    ]
      .filter(Boolean)
      .join("\n");

    console.log(
      `[contact] ADMIN NOTIFY (TODO: send via email provider):\nSubject: ${adminSubjectPrefix} ${subject} — ${name}\n${adminBody}`,
    );

    // === Discord notification (PII-redacted) =================================
    if (isSales || disguise.suspected) {
      const tag = disguise.suspected ? "⚠️ カテゴリ偽装疑い" : "⚠️ 営業件名";
      const billable = disguise.suspected
        ? "¥20,000 (偽装2倍)"
        : "¥10,000";
      const domain = email.split("@")[1] || "(unknown)";
      const domainHash = crypto
        .createHash("sha256")
        .update(domain)
        .digest("hex")
        .slice(0, 8);
      await notifyDiscord(
        [
          `**${tag}** ${subject || "件名なし"}`,
          `送信ドメイン (SHA-256/8): ${domainHash}`,
          `請求対象 (規程上): ${billable}`,
          `規約: <${SITE_URL}/sales-email-policy>`,
        ].join("\n"),
      );
    }

    return NextResponse.json(
      { success: true, code: "CONTACT_SUCCESS" },
      { status: 200 },
    );
  } catch (err) {
    console.error("[contact] Error:", err);
    return NextResponse.json({ error: "SEND_ERROR" }, { status: 500 });
  }
}
