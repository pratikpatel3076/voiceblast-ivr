// Mirrors normalisePhone() in server/routes/campaigns.js so the counts
// shown before launch match what the server will actually call.
export function normalisePhone(raw) {
  let p = String(raw).replace(/\D/g, "");
  if (String(raw).includes("+") && !(p.length === 12 && p.startsWith("91"))) return null;   // another country's number
  if (p.length === 12 && p.startsWith("91")) p = p.slice(2);
  else if (p.length === 11 && p.startsWith("0")) p = p.slice(1);
  if (p.length === 10 && /^[6-9]/.test(p)) return "+91" + p;
  return null;
}

export function parseContacts(text) {
  const valid = [];
  const invalid = [];
  for (const entry of String(text).split(/[\n,;]+/)) {
    const t = entry.trim();
    if (!t) continue;
    const n = normalisePhone(t);
    if (n) valid.push(n); else invalid.push(t);
  }
  const unique = [...new Set(valid)];
  return { phones: unique, invalid, duplicates: valid.length - unique.length };
}
