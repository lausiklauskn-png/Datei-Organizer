/** 2.28.125 (HS5/Klaus 18.12.): der eigene Name ist nie der Absender. Quellen: „du“ aus der Akte (`DO_RAHMEN.ich()` → `ichSetzen`) und das
 *  Empfängerfeld des Briefs („Herrn⏎Name“, „Frau Name“). Ohne Oberfläche, ohne Netz; die Anschrift kommt nie hierher. */
export type Ich = { name: string; imText: (text: string) => { name: boolean; anschrift: boolean } };
let ICH: Ich | null = null;
export function ichSetzen(i: Ich | null | undefined) { ICH = i && i.name && typeof i.imText === "function" ? i : null; }
export const ichJetzt = (): Ich | null => ICH;

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** Wörter eines Namens ohne Anrede/Titel („Herrn Dr. Erik Muster“ → erik, muster). */
const teile = (s: string) => norm(s).split(" ").filter((w) => w.length >= 2 && !/^(herrn?|frau|dr|prof|dipl|ing|von|van|der|den|und)$/.test(w));

/** Namen aus dem Empfängerfeld: „Herrn“/„Frau“ allein in einer Zeile → nächste Zeile, sonst der Rest der Zeile. */
export function empfaengerImText(text: string): string[] {
  const z = (text || "").slice(0, 2500).split("\n").map((l) => l.trim());
  const aus: string[] = [];
  z.forEach((l, i) => {
    const m = /^(?:herrn?|frau)\b\.?\s*(.*)$/i.exec(l); if (!m) return;
    const n = (m[1] || "").trim() || (z[i + 1] || "");
    if (n && teile(n).length >= 1 && !/\d{3,}/.test(n)) aus.push(n);
  });
  return aus;
}

/** true, wenn `wert` der eigene Name (aus der Akte) oder der Empfänger dieses Briefs ist: alle Namenswörter von `wert` (mind. zwei bzw. der Nachname)
 *  stecken im eigenen Namen bzw. im Empfänger. Firmen mit Rechtsform sind nie „eigen“. */
export function istEigenerName(wert: string | undefined, text = ""): boolean {
  if (!wert || /\b(gmbh|ag|kg|ohg|e\.?\s?v|eg|se|mbh|ug|gbr|bank|kasse|amt|stadt|gemeinde|versicherung)\b/i.test(wert)) return false;
  const w = teile(wert); if (!w.length) return false;
  const passt = (name: string) => { const n = new Set(teile(name)); return n.size > 0 && w.every((x) => n.has(x)) && (w.length >= 2 || n.size <= 2); };
  if (ICH && passt(ICH.name)) return true;
  return empfaengerImText(text).some(passt);
}
