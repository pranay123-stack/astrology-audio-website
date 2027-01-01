/**
 * The New Year 2027 greeting: shown once to each visitor from 1 to 15 January 2027 (India time).
 * While it is waiting to be seen, the offer popup (Admin › Home) holds back, so the two never open together.
 */

/** 1 January 2027, 00:00 IST. */
export const NEW_YEAR_FROM = Date.parse("2027-01-01T00:00:00+05:30");
/** End of 15 January 2027, IST. */
export const NEW_YEAR_UNTIL = Date.parse("2027-01-16T00:00:00+05:30");

/** localStorage: set once the visitor has closed the greeting. */
export const NEW_YEAR_CLOSED_KEY = "new-year-2027-closed";

/** `?greeting=preview` shows it at any date, even if already closed (for checking the design). */
export const NEW_YEAR_PREVIEW_PARAM = "greeting";

/** Builds can switch it off (the end-to-end tests do, so it never covers the pages they click). */
export const newYearSwitchedOff = () => process.env.NEXT_PUBLIC_NEW_YEAR_GREETING === "off";

export const newYearIsLive = (now: number) => now >= NEW_YEAR_FROM && now < NEW_YEAR_UNTIL;

function closedBefore(): boolean {
  try {
    return window.localStorage.getItem(NEW_YEAR_CLOSED_KEY) !== null;
  } catch {
    return false;
  }
}

export const newYearPreview = () => new URLSearchParams(window.location.search).get(NEW_YEAR_PREVIEW_PARAM) === "preview";

/** Whether this visitor should see the greeting now (browser only). */
export function newYearDue(now: number): boolean {
  if (newYearPreview()) return true;
  return !newYearSwitchedOff() && newYearIsLive(now) && !closedBefore();
}

export function markNewYearClosed(now: number) {
  try {
    window.localStorage.setItem(NEW_YEAR_CLOSED_KEY, String(now));
  } catch {
    /* storage blocked */
  }
}
