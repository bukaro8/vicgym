function words(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
}
function nearWord(left: string, right: string) {
  if (left.length < 4 || Math.abs(left.length - right.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (left.length === right.length && left[i] === right[j + 1] && left[i + 1] === right[j]) { i += 2; j += 2; }
    else if (left.length > right.length) i++;
    else if (left.length < right.length) j++;
    else { i++; j++; }
  }
  return edits + Number(i < left.length || j < right.length) <= 1;
}
export function matchesCatalogueSearch(query: string, fields: string[]) {
  const terms = words(query.slice(0, 200));
  if (!terms.length) return true;
  const candidates = words(fields.join(" "));
  return terms.every(term => candidates.some(word => word.includes(term) || nearWord(term, word)));
}
