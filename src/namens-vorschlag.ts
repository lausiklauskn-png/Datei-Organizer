// Namensvorschlag für einen Brief (2.28.121, HS2 B7/B8): „<Vorgang> · <Absender kurz> · <Datum>“, z. B. „HU 2024 · DEKRA · 02.04.2024“.
// Ohne Vorgang steht die Art vorn. Wird zum Titel bei der Übergabe (wie „Name ändern“).
import type { Datei } from "../lib/typen.ts";

const RECHTSFORM = /\b(gmbh|mbh|ag|kg|ohg|gbr|ug|e\.?\s?v\.?|se|co\.?|& co\.?|kgaa|haftungsbeschränkt)\b\.?/gi;
/** Absender kurz: ohne Rechtsform, höchstens zwei Wörter und 24 Zeichen. */
export function absenderKurz(a?: string): string {
  if (!a || a === "unbekannt") return "";
  // 2.28.124 (HS5/FA: „B&R …“ wurde „B R“): „&“ bleibt im Namen; ein freistehendes „&“ zählt nicht als Wort („Müller & Söhne“ = zwei Wörter)
  const toks = a.replace(RECHTSFORM, " ").replace(/,+/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const aus: string[] = []; let woerter = 0;
  for (const t of toks) { if (t === "&") { if (woerter && woerter < 2) aus.push(t); continue; } if (woerter >= 2) break; aus.push(t); woerter++; }
  while (aus[aus.length - 1] === "&") aus.pop();
  const w = aus.join(" ");
  return w.length > 24 ? `${w.slice(0, 23)}…` : w;
}
/** 2.28.124 (HS5/FA): ein Zeitraum („ab 01.02.1997“, „vom … bis …“, „seit …“, „mit Beginn am …“) gehört nicht in den Titel – das Datum steht hinten. */
const DATUM_TXT = String.raw`\d{1,2}\.\s?\d{1,2}\.\s?(?:\d{4}|\d{2})`;
const ZEITRAUM = new RegExp(String.raw`\s*(?:mit\s+beginn\s+(?:am|zum)|beginnend\s+(?:am|zum)|gültig\s+ab|ab|seit|vom|von|bis|zum)\s+${DATUM_TXT}(?:\s*(?:bis(?:\s+zum)?|–|-)\s*${DATUM_TXT})?`, "gi");
export const ohneZeitraum = (t: string) => t.replace(ZEITRAUM, " ").replace(/\s+([,.;:])/g, "$1").replace(/\s+/g, " ").replace(/[\s,;:–-]+$/, "").trim();
const datumKurz = (iso?: string) => iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "";
// 0.4.45 (Klaus 17.12.: „Arbeitsverhältnis · Kunstwerk Werbetechnik GmbH · Pers.-Nr. · Kunstwerk Werbetechnik · 15.01.2025“): Absender nur einmal,
// Feldnamen ohne Wert („Pers.-Nr.“) raus; Lohnsteuerbescheinigung/-karte heißt „Lohnsteuerbescheinigung 2024 · Arbeitgeber · Datum“.
const NUR_FELDNAME = /^(pers\.?\s*-?\s*nr\.?|personal-?nr\.?|personalnummer|kd\.?\s*-?\s*nr\.?|kunden-?nr\.?|kundennummer|nr\.?|az\.?|aktenzeichen|vertrags-?nr\.?|steuer-?nr\.?|id-?nr\.?)\s*:?$/i;
const formKurz = (x: string) => x.toLowerCase().replace(RECHTSFORM, " ").replace(/[^a-zäöüß0-9]/g, "");
function vornSauber(vorn: string, absender?: string): string {
  const abs = formKurz(absender || "");
  return vorn.split(/\s*·\s*/).map((t) => t.trim()).filter((t) => t && !NUR_FELDNAME.test(t) && !(abs && formKurz(t) && (abs.includes(formKurz(t)) || formKurz(t).includes(abs)))).join(" · ");
}
function lohnsteuerTitel(d: Datei): string {
  const t = d.volltext || d.kopfText || "";
  const m = /lohnsteuer\s*-?\s*(bescheinigung|karte)\b[^\n]{0,40}?\b((?:19|20)\d{2})\b/i.exec(t.split("\n").slice(0, 8).join("\n"));
  return m ? `Lohnsteuer${m[1].toLowerCase()} ${m[2]}` : "";
}
/** 2.28.124 (HS5/FA, Klaus' Titel „… · 17.12.2026“ = Übergabetag): ohne Datum im Text setzen die Siebe das Änderungsdatum der Datei (unsicher) –
 *  bei getrennten Briefen ist das der Moment des Trennens. Das gehört in keinen Namen: nur ein Datum aus dem Brief zählt. */
export const briefDatum = (d: Datei): string | undefined => { const w = d.felder.datum; return w && !(w.quelle === "regel" && !w.sicher && /kein Datum im Text|Änderungsdatum/.test(w.grund)) ? w.wert : undefined; };
/** 2.28.124 (Klaus): bei Gehaltsabrechnungen steht im Namen der Abrechnungsmonat ausgeschrieben („November 2002“), kein erfundener Tag. */
const datumText = (d: Datei, iso?: string) => { const g = d.felder.datum?.grund || ""; return iso && iso === d.felder.datum?.wert && g.startsWith("Abrechnungsmonat ") ? g.slice(17) : datumKurz(iso); };
const gehaltTitel = (d: Datei) => (d.gehalt || /^Abrechnungsmonat /.test(d.felder.datum?.grund || "") ? "Gehaltsabrechnung" : "");
export function namensVorschlag(d: Datei, vorgang?: string): string {
  const roh = lohnsteuerTitel(d) || gehaltTitel(d) || vornSauber(ohneZeitraum((vorgang || "").replace(/[/\\:*?"<>|]/g, " ").replace(/\s+/g, " ").trim()), d.felder.absender?.wert) || d.felder.schriftstueck?.wert || "";
  const vorn = roh.slice(0, 60);
  return [vorn, absenderKurz(d.felder.absender?.wert), datumText(d, briefDatum(d))].filter(Boolean).join(" · ");
}

/** 0.4.44 Punkt 9 (HS4/Klaus 16.12.): in den Listen steht statt „Stapel – Brief 3 von 12.pdf“ der Name „Art · Absender · Datum“, sobald die Siebe
 *  ihn kennen; der Dateiname bleibt im Hinweis der Zeile. Selbst umbenannte Dateien und alles ohne „Brief k von n“ behalten ihren Namen. */
export const AUTO_BRIEF = /Brief \d+ von \d+/;
/** 2.28.124 (HS5/Klaus 17.12.: „Brief 14 von 15.pdf“, obwohl die KI Art, Absender und Datum genannt hatte): KI-Vorschläge zählen wie stufe ≥ 3 –
 *  übernommene (Quelle „ki“/„du“) und, an der Plan-Zeile der KI-Karte, angezeigte (`vorschlag`). Vor dem 3. Sieb gilt nur, was sicher ist (kein Raten). */
export function listenName(d: Datei, vorschlag?: { art?: string; absender?: string; datum?: string }): string {
  if (!AUTO_BRIEF.test(d.name)) return d.name;
  const f = d.felder, vonKi = (w?: { quelle: string }) => !!w && (w.quelle === "ki" || w.quelle === "du");
  const frueh = d.stufe < 3;
  if (frueh && !vorschlag && !vonKi(f.schriftstueck) && !vonKi(f.absender)) return d.name;
  const nimm = (w?: { wert: string; sicher: boolean; quelle: string }) => (w && (!frueh || vonKi(w) || w.sicher) ? w.wert : "");
  const artRoh = lohnsteuerTitel(d) || gehaltTitel(d) || vorschlag?.art || nimm(f.schriftstueck);
  const art = artRoh && artRoh !== "unbekannt" ? artRoh : "";
  const teile = [art.replace(/\s+/g, " ").trim().slice(0, 40), absenderKurz(vorschlag?.absender || nimm(f.absender)), (vorschlag?.datum ? datumKurz(vorschlag.datum) : datumText(d, briefDatum(d) ? nimm(f.datum) : ""))].filter(Boolean);
  return teile.length >= 2 ? teile.join(" · ") : d.name;
}

/** 2.28.124: Hinweis an der Listenzeile – der Name und, wenn anders, der Dateiname (alter Name „… – Brief k von n.pdf“ bleibt so auffindbar). */
export function nameHinweis(d: Datei): string {
  const datei = d.pfad.split(" › ").pop()!.split("/").pop() || d.name;
  return datei !== d.name ? `${d.name} · Datei: ${datei}` : d.name;
}
