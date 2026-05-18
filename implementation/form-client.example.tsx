/**
 * Sample contact-form component implementing the consent flow required by the
 * Sales Email Policy.
 *
 * Framework: React 18+ with hooks (adapt for Vue, Svelte, etc.).
 *
 * Key features:
 *   1. Non-sales submissions: mandatory "no sales content" acknowledgement
 *   2. Sales submissions: paid-consultation policy acknowledgement (double consent)
 *   3. Inline error messages (aria-invalid + focus + scrollIntoView)
 *   4. Honeypot fields for bot detection
 *   5. renderedAt timestamp for too-fast submission detection
 *   6. isSalesSubject boolean for i18n-stable category identification
 *
 * **Adapt the styling (Tailwind classes), i18n strings, and routing for your
 * stack.** The consent logic and ARIA attributes should be preserved as-is.
 */

"use client";

import { useRef, useState } from "react";

// === i18n strings (adapt to your i18n library) ===============================

const STRINGS = {
  salesSubjectValue: "営業・セールスのご提案",
  salesAcknowledgeLabel:
    "送信内容は営業・セールス目的を含みません（営業の場合は『営業・セールスのご提案』を選択してください）",
  salesAcknowledgeRequired:
    "送信内容に営業目的を含まない旨の確認にチェックを入れてください。",
  salesPaidConsultationLabel:
    "営業・セールスのご提案として送信します。本送信は営業メール送信ポリシーに基づく有料相談（30分 10,000円・税別）の申込みとみなされることに同意します。",
  salesPaidConsultationRequired:
    "営業・セールスのご提案として送信するには、有料相談制度への同意が必要です。",
  policyHref: "/sales-email-policy",
};

// === Component ===============================================================

export function ContactForm({
  subjectOptions,
}: {
  subjectOptions: string[];
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [selectedSubject, setSelectedSubject] = useState("");
  const [salesAcknowledged, setSalesAcknowledged] = useState(false);
  const [salesPaidAcknowledged, setSalesPaidAcknowledged] = useState(false);
  const [ackError, setAckError] = useState<"" | "main" | "paid">("");
  const ackMainRef = useRef<HTMLInputElement>(null);
  const ackPaidRef = useRef<HTMLInputElement>(null);

  // renderedAt: captured once on first client render (bot timing detection)
  const renderedAtRef = useRef<string>("");
  if (typeof window !== "undefined" && !renderedAtRef.current) {
    renderedAtRef.current = String(Date.now());
  }

  const isSalesSubject = selectedSubject === STRINGS.salesSubjectValue;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setAckError("");

    const formData = new FormData(e.currentTarget);
    const subject = formData.get("subject") as string;
    const isSales = subject === STRINGS.salesSubjectValue;

    // Client-side gate: non-sales submission must affirm "no sales content"
    if (!isSales && !salesAcknowledged) {
      setError(STRINGS.salesAcknowledgeRequired);
      setAckError("main");
      ackMainRef.current?.focus();
      ackMainRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    // Client-side gate: sales submission must consent to paid consultation
    if (isSales && !salesPaidAcknowledged) {
      setError(STRINGS.salesPaidConsultationRequired);
      setAckError("paid");
      ackPaidRef.current?.focus();
      ackPaidRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }

    setIsSubmitting(true);

    const body = {
      name: formData.get("name"),
      email: formData.get("email"),
      company: formData.get("company"),
      subject,
      referrer: formData.get("referrer"),
      message: formData.get("message"),
      // honeypot
      website: formData.get("website"),
      fax: formData.get("fax"),
      // submission timing
      renderedAt: renderedAtRef.current,
      // explicit consent
      salesAcknowledged,
      salesPaidAcknowledged,
      // i18n-stable sales subject flag
      isSalesSubject: isSales,
    };

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Submission failed");
      }
      // Success — redirect or show thanks
      window.location.href = "/contact/thanks";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {/* Honeypot fields */}
      <div
        aria-hidden="true"
        style={{ position: "absolute", left: "-10000px", width: 1, height: 1 }}
      >
        <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        <input type="text" name="fax" tabIndex={-1} autoComplete="off" />
      </div>

      <label>
        氏名 <span aria-label="必須">*</span>
        <input type="text" name="name" required autoComplete="name" />
      </label>

      <label>
        メールアドレス <span aria-label="必須">*</span>
        <input type="email" name="email" required autoComplete="email" />
      </label>

      <label>
        会社名
        <input type="text" name="company" autoComplete="organization" />
      </label>

      <label>
        ご用件
        <select
          name="subject"
          value={selectedSubject}
          onChange={(e) => setSelectedSubject(e.target.value)}
        >
          <option value="">選択してください</option>
          {subjectOptions.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>

      {/* Sales subject: paid consultation acknowledgement (double consent) */}
      {isSalesSubject && (
        <div className="sales-paid-consent">
          <p className="warning">
            ※ この用件で送信する場合は有料相談（¥10,000/30分）の申込みとみなされます。
          </p>
          <label>
            <input
              ref={ackPaidRef}
              type="checkbox"
              checked={salesPaidAcknowledged}
              onChange={(e) => {
                setSalesPaidAcknowledged(e.target.checked);
                if (e.target.checked && ackError === "paid") setAckError("");
              }}
              aria-required="true"
              aria-invalid={ackError === "paid"}
              aria-describedby={
                ackError === "paid" ? "ack-paid-error" : undefined
              }
            />
            {STRINGS.salesPaidConsultationLabel}{" "}
            <a href={STRINGS.policyHref} target="_blank" rel="noreferrer">
              (営業メール送信ポリシー)
            </a>
          </label>
          {ackError === "paid" && (
            <p
              id="ack-paid-error"
              role="alert"
              aria-live="polite"
              className="error"
            >
              {STRINGS.salesPaidConsultationRequired}
            </p>
          )}
        </div>
      )}

      <label>
        メッセージ
        <textarea name="message" rows={8} />
      </label>

      {/* Non-sales: mandatory "no sales content" acknowledgement */}
      {!isSalesSubject && (
        <div>
          <label>
            <input
              ref={ackMainRef}
              type="checkbox"
              checked={salesAcknowledged}
              onChange={(e) => {
                setSalesAcknowledged(e.target.checked);
                if (e.target.checked && ackError === "main") setAckError("");
              }}
              aria-required="true"
              aria-invalid={ackError === "main"}
              aria-describedby={
                ackError === "main" ? "ack-main-error" : undefined
              }
            />
            {STRINGS.salesAcknowledgeLabel}
          </label>
          {ackError === "main" && (
            <p
              id="ack-main-error"
              role="alert"
              aria-live="polite"
              className="error"
            >
              {STRINGS.salesAcknowledgeRequired}
            </p>
          )}
        </div>
      )}

      {error && (
        <div role="alert" aria-live="assertive" className="error">
          {error}
        </div>
      )}

      <button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "送信中..." : "送信"}
      </button>
    </form>
  );
}
