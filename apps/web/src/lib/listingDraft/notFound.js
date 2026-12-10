/*
 * Whether a rendered page is a "not found" page (lib/listingDraft/fetchSite.js
 * uses it on a page that answered 404 or 410). Only a page that says so
 * counts: by its title, or a not-found sentence opening its text. A bare
 * "404" in the text is not enough ("404 N Euclid" is an address), nor is a
 * short page (release 514 review). Pure, so it is tested on its own.
 */
const TITLE_RE = /\b(page (?:was )?not found|not found|error 404|404 error|no longer (?:available|exists)|does(?:n'?t| not) exist|could(?:n'?t| not) (?:be found|find))\b|^\s*404\s*(?:$|[-:|\u2013])/i;
const TEXT_RE = /\b(page (?:was )?not found|(?:this|the) page (?:could not be|couldn'?t be|can(?:no|')?t be) found|(?:this|the) page (?:does(?:n'?t| not) exist|no longer exists)|(?:this|the) listing is no longer available)\b/i;

export function isNotFoundPage({ title = "", text = "" } = {}) {
  if (TITLE_RE.test(String(title ?? ""))) return true;
  return TEXT_RE.test(String(text ?? "").slice(0, 600));
}
