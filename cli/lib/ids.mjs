export function normalizeId(id) {
  return String(id).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function normName(name) {
  return `_${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '_')}_`;
}

/** Does a test name/title mention this criterion ID (bracketed or identifier style)? */
export function mentions(name, id) {
  return normName(name).includes(`_${normalizeId(id)}_`);
}

/** Raw (uppercase, hyphenated) ID tokens in a string. */
/** True when the text carries any ID, in bracketed (CART-003) or identifier (test_cart_003_x) style. */
export function hasAnyId(text, pattern) {
  return rawIds(text, pattern).length > 0 || rawIds(String(text).toUpperCase().replace(/_/g, '-'), pattern).length > 0;
}

export function rawIds(text, pattern) {
  const re = new RegExp(`(?<![A-Za-z0-9])(${pattern})(?![A-Za-z0-9])`, 'g');
  const out = new Set();
  let m;
  while ((m = re.exec(text))) out.add(m[1]);
  return [...out];
}

/** IDs referenced by a test name: known IDs (any style) + unknown raw tokens. */
export function referencedIds(name, knownIds, pattern) {
  const known = knownIds.filter((id) => mentions(name, id));
  const unknown = rawIds(name, pattern).filter((t) => !knownIds.includes(t));
  return { known, unknown };
}

export function parseIdList(s) {
  if (!s) return [];
  return String(s).split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
}
