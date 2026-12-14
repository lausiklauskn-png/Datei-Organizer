// Ziel und Abschluss (Strang A2', 10.12.2026): ① oben auf „Ordner“ steht, wohin es am Ende geht („Ziel: … ▾“), einmal bestätigt;
// ⑤ unten auf „Sortieren“ EIN Knopf, der das Fertige dorthin übergibt. Nur Fertiges geht (alle Felder sicher oder bestätigt) –
// Unbestätigtes bleibt im Organizer. Im Rahmen nennt die Hülle das Ziel (DO_RAHMEN.ziel); eigenständig gilt ab Werk
// „Familienakte (über Pro-Tresor)“, wo es den Pro-Tresor gibt.
import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { rahmen, aktePartner, AKTE_ADRESSE, type Rahmen } from "./rahmen.ts";
import { KurzWort } from "./ui.tsx";
import { tresorPlugin, tresorZiel } from "./pro-tresor.ts";
import { nativPlattform } from "./quellen.ts";
import { offeneFelder, gesperrt } from "../lib/siebe.ts";
import type { Datei } from "../lib/typen.ts";
import type { AppZustand } from "./app.tsx";

export type Ziel = { id: string; text: string; knopf: string; weg: () => Rahmen | "index" };
export function ziele(): Ziel[] {
  const r = rahmen();
  if (r) return [{ id: "rahmen", text: r.ziel?.name || r.name, knopf: `An die ${r.name} übergeben`, weg: () => r }];
  const l: Ziel[] = [];
  if (tresorPlugin()) {
    l.push({ id: "tresor-familienakte", text: "Familienakte (über Pro-Tresor)", knopf: "An die Familienakte übergeben", weg: () => tresorZiel("familienakte") });
    l.push({ id: "tresor-private-akte", text: "Private Akte (über Pro-Tresor)", knopf: "An die Private Akte übergeben", weg: () => tresorZiel("private-akte") });
  } else if (nativPlattform() && nativPlattform() !== "web") {
    l.push({ id: "index-familienakte", text: "Familienakte (Sortierung im Ordner)", knopf: "Sortierung für die Familienakte speichern", weg: () => "index" });
  } else {
    l.push({ id: "web-private-akte", text: "Private Akte (in diesem Browser)", knopf: "An die Private Akte übergeben", weg: () => aktePartner(window.open(AKTE_ADRESSE, "private-akte")) });
  }
  return l;
}
const MERKER = "do-ziel-v1";
type Wahl = { id: string; bestaetigt: string };
const wahlLesen = (): Wahl | null => { try { return JSON.parse(localStorage.getItem(MERKER) || "null"); } catch { return null; } };
const wahlSchreiben = (w: Wahl) => { try { localStorage.setItem(MERKER, JSON.stringify(w)); } catch { /* nur diese Sitzung */ } };
/** Gewähltes Ziel (sonst das erste) und ob es – mit genau diesem Text – bestätigt ist. */
export function zielJetzt(): { ziel: Ziel; bestaetigt: boolean } {
  const l = ziele(), w = wahlLesen();
  const ziel = l.find((z) => z.id === w?.id) || l[0];
  return { ziel, bestaetigt: !!w && w.id === ziel.id && w.bestaetigt === ziel.text };
}
export const zielBestaetigen = (z: Ziel) => wahlSchreiben({ id: z.id, bestaetigt: z.text });
/** Fertig = gesiebt und kein Feld mehr offen. Nur das geht beim Abschluss hinaus. */
export const istFertig = (d: Datei) => d.stufe >= 2 && offeneFelder(d).length === 0 && !gesperrt(d) && !d.doppeltVon;

/** ① Ziel zeigen und bestätigen. */
export function ZielZeile() {
  const [, neu] = useState(0);
  const l = ziele(); const { ziel, bestaetigt } = zielJetzt();
  return <div className="ziel-zeile" data-ziel-zeile data-ziel={ziel.id}>
    <span className="ziel-wort">Ziel:</span>
    {l.length > 1 ? <select value={ziel.id} onChange={(e) => { wahlSchreiben({ id: e.target.value, bestaetigt: "" }); neu((n) => n + 1); }} aria-label="Ziel wählen" data-ziel-wahl>
      {l.map((z) => <option key={z.id} value={z.id}>{z.text}</option>)}</select>
      : <b data-ziel-text>{ziel.text}</b>}
    {ziel.id === "rahmen" && rahmen()?.zielAendern && <button type="button" className="text-link" data-ziel-aendern onClick={() => void rahmen()!.zielAendern!().then((n) => { if (n) neu((x) => x + 1); })}>ändern</button>}
    {bestaetigt ? <span className="ziel-ok" data-ziel-bestaetigt><Check size={15} aria-hidden="true"/>bestätigt</span>
      : <button type="button" className="button klein" onClick={() => { zielBestaetigen(ziel); neu((n) => n + 1); }} data-ziel-bestaetigen>Bestätigen</button>}
  </div>;
}

/** ⑤ Ein Abschluss-Knopf: Fertiges an das Ziel. */
export function Abschluss({ z }: { z: AppZustand }) {
  const [, neu] = useState(0);
  const { ziel, bestaetigt } = zielJetzt();
  const fertig = z.dateien.filter(istFertig).length, offen = z.dateien.filter((d) => !istFertig(d) && !gesperrt(d) && !d.doppeltVon).length;
  const los = () => {
    if (!bestaetigt) { if (!confirm(`Ziel: ${ziel.text} – stimmt das?`)) return; zielBestaetigen(ziel); neu((n) => n + 1); }
    const w = ziel.weg();
    if (w === "index") void z.indexSichern(true, "In der Familienakte diesen Ordner als Eingangsordner wählen – sie übernimmt die Sortierung.");
    else void z.uebergeben(true, w, { nurFertig: true });
  };
  if (!z.dateien.length) return null;
  return <section className="card abschluss" data-abschluss>
    <div className="button-row">
      <button type="button" className="button primary ohne-symbol-handy" disabled={!fertig || z.fortschritt?.phase === "uebergeben"} onClick={los} aria-label={`${ziel.knopf} (${fertig})`} title={`${ziel.knopf} (${fertig})`} data-abschluss-knopf><Share2 size={18}/><KurzWort lang={`${ziel.knopf} (${fertig})`} kurz="Übergeben"/></button>
    </div>
    <p className="status-zeile" data-abschluss-hinweis>{fertig} fertig · Ziel: {ziel.text}{bestaetigt ? "" : " (noch nicht bestätigt)"}. {offen ? `${offen} noch nicht fertig – bleiben hier.` : "Alles fertig."}</p>
  </section>;
}
