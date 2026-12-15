// Namensvorschlag für einen Brief (2.28.121, HS2 B7/B8): „<Vorgang> · <Absender kurz> · <Datum>“, z. B. „HU 2024 · DEKRA · 02.04.2024“.
// Ohne Vorgang steht die Art vorn. Wird zum Titel bei der Übergabe (wie „Name ändern“).
import type { Datei } from "../lib/typen.ts";

const RECHTSFORM = /\b(gmbh|mbh|ag|kg|ohg|gbr|ug|e\.?\s?v\.?|se|co\.?|& co\.?|kgaa|haftungsbeschränkt)\b\.?/gi;
/** Absender kurz: ohne Rechtsform, höchstens zwei Wörter und 24 Zeichen. */
export function absenderKurz(a?: string): string {
  if (!a || a === "unbekannt") return "";
  const w = a.replace(RECHTSFORM, " ").replace(/[,&]+/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean).slice(0, 2).join(" ");
  return w.length > 24 ? `${w.slice(0, 23)}…` : w;
}
const datumKurz = (iso?: string) => iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "";
export function namensVorschlag(d: Datei, vorgang?: string): string {
  const vorn = (vorgang || d.felder.schriftstueck?.wert || "").replace(/[/\\:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return [vorn, absenderKurz(d.felder.absender?.wert), datumKurz(d.felder.datum?.wert)].filter(Boolean).join(" · ");
}
