// Erzeugt aus Datei-Organizer lib/ungenau.ts (scripts/kern-js.mjs). Nicht von Hand ändern.
import { istTabellenkopf } from "./erkennen.js";
const GATTUNG = /^(?:sv-?versicherung|sozialversicherung|krankenversicherung|rentenversicherung|pflegeversicherung|arbeitslosenversicherung|versicherung|versicherer|versicherungsnehmer(?: und)?|(?:gehalts|lohn|entgelt)?abrechnung|bescheinigung|meldebescheinigung|mitteilung|bescheid|rechnung|vertrag|kontoauszug|arbeitgeber(?:in)?|arbeitnehmer(?:in)?|darlehensnehmer(?:in)?|kreditnehmer(?:in)?|firma|absender|empfänger|kunde|kundin|bank|behörde|amt|finanzamt|krankenkasse|beschäftigung|unterlage|dokument|schreiben|brief)$/i;
const LEER = /^(?:unbekannt|unklar|keine?|ohne|n\/a|-+|—|\?+)$/i;
function absenderUngenau(wert) {
  const t = (wert || "").replace(/\s+/g, " ").trim();
  if (!t || LEER.test(t) || istTabellenkopf(t) || GATTUNG.test(t.replace(/[.,:;]+$/, ""))) return true;
  if (/^arbeitgeber\b.{0,20}betriebs[ -]{0,2}(?:nr|nummer)/i.test(t) || /^arbeitgeber \d{8}$/i.test(t)) return true;
  return /^(?:vor|nach)?name\s*:/i.test(t) || /^[[({<|]/.test(t) || (t.match(/\p{L}/gu) || []).length < 2;
}
function titelBruchstueck(titel) {
  const t = titel.replace(/\.[a-z][a-z0-9]{1,4}$/i, "").trim();
  if (!t) return true;
  if (/^\S*[_\d]\S*$/.test(t)) return true;
  const klammern = (auf, zu) => t.split(auf).length !== t.split(zu).length;
  if (klammern("(", ")") || klammern("[", "]")) return true;
  const teile = t.split(/\s+[·–|]\s+/);
  return teile.some((x) => /^(?:vor|nach)?name\s*:|^(?:straße|anschrift|geburtsdatum|telefon|versicherungsnehmer|darlehensnehmer|kreditnehmer)\s*:/i.test(x) || /\s(?:und|oder|der|die|das|des|den|dem|für|von|vom|zur|zum|mit|im|in|an)$/i.test(x) || /^versicherungsnehmer$/i.test(x) || /^\d{4}-\d{2}-\d{2}[T _]\d{2}/.test(x));
}
function ungenau(d, titel = d.name, titelSchlecht = () => false) {
  const aus = [], person = d.felder.betrifft?.wert?.trim(), ohneEndung = titel.replace(/\.[a-z][a-z0-9]{1,4}$/i, "").trim();
  if (!d.felder.absender?.wert || LEER.test(d.felder.absender.wert.trim())) aus.push("ohne Absender");
  else if (absenderUngenau(d.felder.absender.wert)) aus.push(`Absender \u201E${d.felder.absender.wert.slice(0, 30)}\u201C sagt nichts`);
  if (!person || LEER.test(person)) aus.push("ohne Person");
  if (titelBruchstueck(titel) || titelSchlecht(ohneEndung)) aus.push("Name unklar");
  return aus;
}
export {
  absenderUngenau,
  titelBruchstueck,
  ungenau
};
