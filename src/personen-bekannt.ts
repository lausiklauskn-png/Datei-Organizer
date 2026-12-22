// 0.4.52 (HS5 22.12.2026, Fund der Privaten Akte, Datenschutz): Personen, die der Organizer schon kennt, gibt er der Maske mit – die Maske allein erkennt einen
// Namen nur an Anrede, Feldwort oder als Wortpaar („jörg müller zahlt“, „Müller war da“ blieben lesbar). Quellen: Personen der Akte über den Rahmen
// (`DO_RAHMEN.haushalt`), du selbst (`DO_RAHMEN.ich`) und sichere volle Namen im Feld „betrifft“. Nur im Speicher, nichts davon geht hinaus.
import { ichJetzt } from "../lib/ich.ts";
import { haushaltSetzen } from "../lib/siebe.ts";
import type { Haushalt } from "../lib/personen.ts";
import type { Datei } from "../lib/typen.ts";

let akteHaushalt: Haushalt | null = null;
/** Haushalt aus der Akte: für die Siebe (Kern) und für die Maske. */
export function haushaltMerken(h: Haushalt | null | undefined) { akteHaushalt = h && Array.isArray(h.personen) ? h : null; haushaltSetzen(h); }
const VOLL = /^\p{Lu}\p{Ll}+(?:[ -]\p{Lu}\p{Ll}+)+$/u;
export function bekanntePersonen(dateien: readonly Datei[]): string[] {
  const akte = (akteHaushalt?.personen || []).map((p) => `${p?.vorname || ""} ${p?.name || ""}`), ich = ichJetzt()?.name || "";
  const betrifft = dateien.map((d) => d.felder.betrifft?.sicher || d.bestaetigt?.betrifft ? (d.felder.betrifft?.wert || "").trim() : "").filter((b) => VOLL.test(b));
  return [...new Set([...akte, ich, ...betrifft].map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => x.length >= 3 && !/^(?:unbekannt|du)$/i.test(x)))].slice(0, 600);
}
