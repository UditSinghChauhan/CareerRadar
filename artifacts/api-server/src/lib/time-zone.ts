export const DEFAULT_TIME_ZONE = "Asia/Kolkata";

/**
 * Whether `value` is a zone name such as Asia/Kolkata. A UTC offset like
 * "+05:30" is refused although Intl accepts it: Postgres reads its sign the
 * other way round.
 */
export function isTimeZone(value: string): boolean {
  if (!/^[A-Za-z]/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
