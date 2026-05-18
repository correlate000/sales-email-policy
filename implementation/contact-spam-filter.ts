/**
 * 問い合わせフォームのスパム判定。
 *
 * 検出器は3層で構成する:
 *   1. 決定的シグナル（ハニーポット / 異常な送信タイミング）— 1ヒットで block
 *   2. 強 gibberish シグナル（極端に低い母音率など）— 1ヒットで block
 *   3. 弱 gibberish シグナル（並のランダム英数字）— 2ヒットで block
 *
 * 主にターゲットにしているのは「全フィールドにランダム英数字を詰めて
 * 送ってくる bot」だが、honeypot / timing でより広範な bot も捕捉する。
 *
 * `route.ts` 側では `isSpam=true` を既存の blacklist と同じフローに乗せ、
 * BQ にレコードは保存しつつ通知メール送信のみ抑止する（silent block）。
 */

const JAPANESE_CHAR_RE =
  /[　-〿぀-ゟ゠-ヿ一-鿿＀-￯]/;
const VOWELS_RE = /[aeiouAEIOU]/g;
const CONSONANT_RUN_RE = /[bcdfghjklmnpqrstvwxyzBCDFGHJKLMNPQRSTVWXYZ]{5,}/;

const MIN_LEN = 12;
const VOWEL_RATIO_MAX = 0.25;
const UPPER_RATIO_MIN = 0.4;
/** 強シグナル閾値: これより低い母音率 / 高い大文字率は単独でも block */
const STRONG_VOWEL_RATIO_MAX = 0.15;
const STRONG_UPPER_RATIO_MIN = 0.55;
const STRONG_MIN_LEN = 16;

/**
 * 入力された文字列が「ランダム生成された bot 文字列」かを判定。
 * 真の名前・社名（日本語、スペース入り、短い英名）はスキップする。
 */
export function looksLikeRandomString(raw: string): boolean {
  if (!raw) return false;
  const s = raw.trim();
  if (s.length < MIN_LEN) return false;
  if (JAPANESE_CHAR_RE.test(s)) return false;
  if (/\s/.test(s)) return false;
  if (!/^[A-Za-z0-9._-]+$/.test(s)) return false;

  const letters = s.replace(/[^A-Za-z]/g, "");
  if (letters.length < MIN_LEN - 2) return false;

  const upper = (letters.match(/[A-Z]/g) || []).length;
  const lower = (letters.match(/[a-z]/g) || []).length;
  if (upper === 0 || lower === 0) return false;

  const vowelCount = (letters.match(VOWELS_RE) || []).length;
  const vowelRatio = vowelCount / letters.length;
  const upperRatio = upper / letters.length;

  if (vowelRatio < VOWEL_RATIO_MAX) return true;
  if (upperRatio >= UPPER_RATIO_MIN) return true;
  if (CONSONANT_RUN_RE.test(letters)) return true;

  return false;
}

/**
 * ランダム文字列の中でも特に強いシグナル。1 件だけでも block 対象。
 * 例: 母音率 < 15%（"pHgwfJxjOXxTVNcjFLcaJ" は 9.5%）。
 */
export function looksLikeStrongRandomString(raw: string): boolean {
  if (!looksLikeRandomString(raw)) return false;
  const s = raw.trim();
  if (s.length < STRONG_MIN_LEN) return false;

  const letters = s.replace(/[^A-Za-z]/g, "");
  const upper = (letters.match(/[A-Z]/g) || []).length;
  const vowelCount = (letters.match(VOWELS_RE) || []).length;
  const vowelRatio = vowelCount / letters.length;
  const upperRatio = upper / letters.length;

  return (
    vowelRatio < STRONG_VOWEL_RATIO_MAX || upperRatio >= STRONG_UPPER_RATIO_MIN
  );
}

export type ContactPayload = {
  name?: string;
  email?: string;
  company?: string;
  subject?: string;
  referrer?: string;
  message?: string;
  /** ハニーポット（humans は空のまま、bots が埋める） */
  website?: string;
  fax?: string;
  /** クライアントでフォームが render された時刻のミリ秒 epoch */
  renderedAt?: string;
  /** API でリクエストを受けた時点のミリ秒 epoch（route.ts が注入） */
  receivedAt?: number;
};

/**
 * 本文に「営業らしさ」が現れる典型語彙。
 *
 * 単独で営業を断定するシグナルではない（"ご提案" は協業提案でも出る）ので、
 * `detectSalesContentInNonSalesCategory` では複数ヒット時に偽装疑いとして扱う。
 *
 * 日本語の typical sales boilerplate を中心に、必要なら英語も並列で追加。
 */
const SALES_BODY_PATTERNS: RegExp[] = [
  // 売り込みの基本動詞
  /弊社サービス|弊社製品|弊社ソリューション/,
  /ご提案させて(?:いただ|頂)/,
  /ご紹介させて(?:いただ|頂)/,
  /(?:無料(?:の)?デモ|無料(?:お)?試し|無料トライアル)/,
  /(?:アポイント|お打ち合わせ|オンラインMTG|オンライン面談).{0,15}(?:お時間|頂戴|ご調整)/,
  /(?:ホワイトペーパー|資料(?:を)?(?:お)?送り|資料DL)/,
  // 業種営業の頻出
  /SEO対策|被リンク|MEO対策|リスティング広告.{0,10}運用代行/,
  /採用支援|人材紹介|エンジニア(?:派遣|紹介|の(?:ご)?提案)/,
  /Web制作|ホームページ制作|サイトリニューアル.{0,15}(?:ご提案|ご案内)/,
  /(?:営業代行|テレアポ代行|インサイドセールス代行)/,
  /(?:成果報酬|完全成果報酬|月額\s*\d+万円～)/,
  // メール冒頭テンプレ
  /突然のご連絡(?:失礼|大変失礼)/,
  /(?:お忙しい(?:中|ところ)|ご多忙(?:の|中))(?:恐れ入|失礼)/,
];

/**
 * カテゴリ偽装シグナル検知。
 *
 * 「営業・セールスのご提案」**以外**のカテゴリで送信された連絡が、
 * 本文・件名・社名・紹介者欄に営業らしい語彙を複数含む場合に偽装疑いとして報告する。
 *
 * 単一ヒットでは false positive が多いため 2 ヒット以上を要求する。
 */
export function detectSalesContentInNonSalesCategory(payload: {
  subject?: string;
  message?: string;
  company?: string;
  referrer?: string;
}): { suspected: boolean; hits: string[] } {
  const subject = (payload.subject || "").trim();
  // sales category 自体は対象外（営業カテゴリで営業内容を送るのは正常）
  if (/営業|セールス|Sales|Business Proposal/i.test(subject)) {
    return { suspected: false, hits: [] };
  }
  const body = [payload.message, payload.company, payload.referrer]
    .filter(Boolean)
    .join("\n");
  if (!body) return { suspected: false, hits: [] };

  const hits: string[] = [];
  for (const re of SALES_BODY_PATTERNS) {
    if (re.test(body)) hits.push(re.source);
  }
  // 2 ヒット以上で偽装疑い
  return { suspected: hits.length >= 2, hits };
}

export type SpamCheckResult = {
  isSpam: boolean;
  reason: string | null;
  score: number;
  signals: string[];
};

const EMAIL_DOTS_THRESHOLD = 4;
const SCORE_BLOCK_THRESHOLD = 2;
/** 「人間がフォームを開いてから送信」までの最低秒数。これ未満は bot 疑い */
const MIN_HUMAN_FILL_MS = 1500;
/** renderedAt から N 日以上経った値はクロックスキューや改竄として無視 */
const MAX_RENDER_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * 入力内容からヒューリスティックでスパム判定する。
 * 副作用なし、テスタブル。
 */
export function detectContactSpam(payload: ContactPayload): SpamCheckResult {
  const signals: string[] = [];

  // === 決定的シグナル: 1ヒットで block ===
  if (payload.website && payload.website.trim().length > 0) {
    signals.push("honeypot-website");
  }
  if (payload.fax && payload.fax.trim().length > 0) {
    signals.push("honeypot-fax");
  }

  // 異常に速い送信は bot とみなす（受信時刻と比較）
  const renderedAtRaw = (payload.renderedAt || "").trim();
  if (renderedAtRaw && payload.receivedAt) {
    const renderedAt = Number(renderedAtRaw);
    if (Number.isFinite(renderedAt) && renderedAt > 0) {
      const elapsed = payload.receivedAt - renderedAt;
      if (
        elapsed >= 0 &&
        elapsed < MIN_HUMAN_FILL_MS &&
        elapsed > -MAX_RENDER_AGE_MS
      ) {
        signals.push("submitted-too-fast");
      }
    }
  }

  // 決定的シグナルが立っていれば即 block
  if (signals.length > 0) {
    return {
      isSpam: true,
      reason: `spam-pattern:${signals.join(",")}`,
      score: signals.length,
      signals,
    };
  }

  // === 強 gibberish シグナル: 1ヒットで block ===
  if (looksLikeStrongRandomString(payload.name || "")) {
    signals.push("name-strong-random");
  }
  if (looksLikeStrongRandomString(payload.company || "")) {
    signals.push("company-strong-random");
  }
  if (looksLikeStrongRandomString(payload.referrer || "")) {
    signals.push("referrer-strong-random");
  }
  if (looksLikeStrongRandomString(payload.message || "")) {
    signals.push("message-strong-random");
  }
  if (signals.length > 0) {
    return {
      isSpam: true,
      reason: `spam-pattern:${signals.join(",")}`,
      score: signals.length,
      signals,
    };
  }

  // === 弱 gibberish シグナル: 2ヒットで block ===
  if (looksLikeRandomString(payload.name || "")) signals.push("name-random");
  if (looksLikeRandomString(payload.company || "")) signals.push("company-random");
  if (looksLikeRandomString(payload.referrer || "")) signals.push("referrer-random");
  if (looksLikeRandomString(payload.message || "")) signals.push("message-random");

  const email = (payload.email || "").trim().toLowerCase();
  const local = email.split("@")[0] || "";
  if (local) {
    const dotCount = (local.match(/\./g) || []).length;
    if (dotCount >= EMAIL_DOTS_THRESHOLD) signals.push("email-many-dots");
    if (looksLikeRandomString(local.replace(/[._-]/g, ""))) {
      signals.push("email-local-random");
    }
  }

  const score = signals.length;
  if (score >= SCORE_BLOCK_THRESHOLD) {
    return {
      isSpam: true,
      reason: `spam-pattern:${signals.join(",")}`,
      score,
      signals,
    };
  }

  return { isSpam: false, reason: null, score, signals };
}
