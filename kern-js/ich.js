// Erzeugt aus Datei-Organizer lib/ich.ts (scripts/kern-js.mjs). Nicht von Hand ändern.
let ICH = null;
function ichSetzen(i) {
  ICH = i && i.name && typeof i.imText === "function" ? i : null;
}
const ichJetzt = () => ICH;
const norm = (s) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const teile = (s) => norm(s).split(" ").filter((w) => w.length >= 2 && !/^(herrn?|frau|dr|prof|dipl|ing|von|van|der|den|und)$/.test(w));
function empfaengerImText(text) {
  const z = (text || "").slice(0, 2500).split("\n").map((l) => l.trim());
  const aus = [];
  z.forEach((l, i) => {
    const m = /^(?:herrn?|frau)\b\.?\s*(.*)$/i.exec(l);
    if (!m) return;
    const n = (m[1] || "").trim() || (z[i + 1] || "");
    if (n && teile(n).length >= 1 && !/\d{3,}/.test(n)) aus.push(n);
  });
  return aus;
}
function istEigenerName(wert, text = "") {
  if (!wert || /\b(gmbh|ag|kg|ohg|e\.?\s?v|eg|se|mbh|ug|gbr|bank|kasse|amt|stadt|gemeinde|versicherung)\b/i.test(wert)) return false;
  const w = teile(wert);
  if (!w.length) return false;
  const passt = (name) => {
    const n = new Set(teile(name));
    return n.size > 0 && w.every((x) => n.has(x)) && (w.length >= 2 || n.size <= 2);
  };
  if (ICH && passt(ICH.name)) return true;
  return empfaengerImText(text).some(passt);
}
export {
  empfaengerImText,
  ichJetzt,
  ichSetzen,
  istEigenerName
};
