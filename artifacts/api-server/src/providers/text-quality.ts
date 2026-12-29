/**
 * Text quality for postings that aggregators hand us.
 *
 * Aggregators (Adzuna above all) pass on whatever the employer's feed held,
 * and two kinds of damage reach the board as-is:
 *
 * - Mojibake: UTF-8 text decoded once as Latin-1 or Windows-1252 upstream.
 *   "Support Executive (IT) – Freshers" arrives as "Support Executive (IT)
 *   â\u0080\u0093 Freshers", which renders as "â" plus two control boxes.
 * - Employer names that are not names: a web address with its punctuation
 *   stripped ("httpswwwicloudemscomvlog") or the title of an error page the
 *   aggregator scraped ("WordPress › Error").
 *
 * Every provider goes through the normalizer, so the repair lives here and
 * the normalizer applies it once for all of them. All of it is
 * deterministic: no guessing a real employer from a broken one.
 */

/** Windows-1252 characters in 0x80–0x9F, mapped back to their byte. */
const CP1252_BYTE: Record<string, number> = {
  "\u20AC": 0x80,
  "\u201A": 0x82,
  "\u0192": 0x83,
  "\u201E": 0x84,
  "\u2026": 0x85,
  "\u2020": 0x86,
  "\u2021": 0x87,
  "\u02C6": 0x88,
  "\u2030": 0x89,
  "\u0160": 0x8a,
  "\u2039": 0x8b,
  "\u0152": 0x8c,
  "\u017D": 0x8e,
  "\u2018": 0x91,
  "\u2019": 0x92,
  "\u201C": 0x93,
  "\u201D": 0x94,
  "\u2022": 0x95,
  "\u2013": 0x96,
  "\u2014": 0x97,
  "\u02DC": 0x98,
  "\u2122": 0x99,
  "\u0161": 0x9a,
  "\u203A": 0x9b,
  "\u0153": 0x9c,
  "\u017E": 0x9e,
  "\u0178": 0x9f,
};

/** One character that stands for a UTF-8 continuation byte (0x80–0xBF). */
const CONT = `[\\u0080-\\u00BF${Object.keys(CP1252_BYTE).join("")}]`;

/**
 * A UTF-8 lead byte read as one character, followed by exactly the number
 * of continuation characters that lead byte announces.
 */
const MOJIBAKE_RUN = new RegExp(
  `[\\u00C2-\\u00DF]${CONT}|[\\u00E0-\\u00EF]${CONT}{2}|[\\u00F0-\\u00F4]${CONT}{3}`,
  "g",
);

const STRICT_UTF8 = new TextDecoder("utf-8", { fatal: true });

function toByte(ch: string): number {
  return CP1252_BYTE[ch] ?? ch.charCodeAt(0);
}

/**
 * Undo one round of UTF-8-read-as-Latin-1/Windows-1252, run by run. A run
 * that does not decode as valid UTF-8 is genuine text ("Café") and is left
 * untouched, so clean strings and correct accents pass through unchanged.
 */
export function repairMojibake(input: string): string {
  return input.replace(MOJIBAKE_RUN, (run) => {
    const bytes = Uint8Array.from(Array.from(run, toByte));
    try {
      return STRICT_UTF8.decode(bytes);
    } catch {
      return run;
    }
  });
}

/** C0 and C1 control characters, other than tab and newline. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

/** Repaired, without control characters, on one line with single spaces. */
export function cleanText(input: string): string {
  return repairMojibake(input)
    .replace(CONTROL_CHARS, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Like cleanText, but keeps line breaks for descriptions. */
export function cleanLongText(input: string): string {
  return repairMojibake(input).replace(CONTROL_CHARS, "");
}

/** A web address with its punctuation stripped: "httpswwwexamplecom…". */
const STRIPPED_URL = /^(?:https?)?www[a-z0-9]{3,}$/i;

/** The title of an error page, alone or after a site name and separator. */
const ERROR_PAGE_TITLE =
  /^(?:.+\s[›»|]\s)?(?:error|page not found|404 not found|not found|access denied|forbidden|just a moment\.*)$/i;

/** "https://www.example.com/x" or "www.example.com" as a hostname, else null. */
function hostOf(name: string): string | null {
  if (/\s/.test(name)) return null;
  const candidate = /^https?:\/\//i.test(name)
    ? name
    : /^www\./i.test(name)
      ? `https://${name}`
      : null;
  if (!candidate) return null;
  try {
    const host = new URL(candidate).hostname.replace(/^www\./i, "");
    return host.includes(".") ? host : null;
  } catch {
    return null;
  }
}

/**
 * The employer's name, cleaned, or null when the value is not a name at all
 * and the caller should treat the employer as unknown.
 *
 * - A full web address becomes its hostname ("icloudems.com"): that is what
 *   the employer published, minus the noise.
 * - A web address with its punctuation already stripped cannot be read back
 *   reliably, so it is unknown.
 * - An error page's title is unknown.
 */
export function cleanCompanyName(
  input: string | null | undefined,
): string | null {
  if (!input) return null;
  const name = cleanText(input);
  if (!name) return null;
  const host = hostOf(name);
  if (host) return host;
  if (STRIPPED_URL.test(name)) return null;
  if (ERROR_PAGE_TITLE.test(name)) return null;
  return name;
}

export const UNKNOWN_COMPANY = "Unknown Company";

/** Names typed into the employer field while trying out a job board. */
const PLACEHOLDER_WORDS = new Set([
  "test",
  "testing",
  "demo",
  "dummy",
  "sample",
  "xyz",
]);

/** Words that leave a placeholder a placeholder: "Test Company Pvt Ltd 2". */
const FILLER_WORD =
  /^(?:company|employer|account|client|organi[sz]ation|pvt|private|ltd|limited|inc|\d+)$/;

/**
 * True when nothing in the name identifies an employer: "Test", "XYZ",
 * "Demo Company". Aggregators carry the adverts that recruiting tools post
 * while someone tries them out, and those are not jobs.
 *
 * Every word has to be a placeholder or filler, so TestGorilla, Testlio and
 * "XYZ Robotics" are employers.
 */
export function isPlaceholderCompany(name: string): boolean {
  const words = name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return (
    words.some((w) => PLACEHOLDER_WORDS.has(w)) &&
    words.every((w) => PLACEHOLDER_WORDS.has(w) || FILLER_WORD.test(w))
  );
}
