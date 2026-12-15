// Nachtlauf (HS2/Klaus 14.12.2026, 2.28.120): komplett IM Organizer. Ein Knopf übernimmt den angefangenen Einlese-Stand (oder den gewählten
// Ordner), öffnet die Quelle ohne neue Ordnerwahl und arbeitet alle Stapel durch: lesen, trennen, als Briefe in die Liste, danach alle Siebe
// ohne Halt. Ergebnis = getrennte, sortierte Briefe im Organizer, Unsicheres mit „bitte prüfen“. In eine Akte geht NICHTS von selbst – erst
// nach einem Klick (Alle-Haken → Übergeben, rotes „Bestätigen?“). Der Stand wird nach jedem Stapel gemerkt (übersteht Neustart und Update);
// schon erledigte Stapel werden übersprungen. Der eigentliche Motor (Textschicht, Name, Absender, Datum, unsichere Wörter) kommt aus dem
// Stapel-Werkzeug der Familienakte; hier nur der Anschluss.
import { useSyncExternalStore } from "react";
import { Moon, X } from "lucide-react";
import { offeneFelder } from "../lib/siebe.ts";
import { fuerStapel, stapelZuBriefen, zAktuell } from "./stapel-fenster.tsx";
import { TEIL_ORDNER } from "./stapel-namen.ts";
import { rahmenVorgang } from "./rahmen.ts";
import type { AppZustand } from "./app.tsx";
import type { Quelle, QuellDatei } from "./quellen.ts";

const MERKER = "do-nachtlauf-v1";
export type NachtStand = {
  fassung: 1; quelleName: string; quelleArt: string; merkId?: string;
  /** Dateien im Ordner, davon PDFs (Stapel) */
  gesamt: number; stapel: number;
  /** erledigte Stapel (Pfad im Ordner) */
  erledigt: string[];
  /** Briefe, die dieser Lauf in die Liste gebracht hat (Pfad in der Liste) */
  pfade: string[];
  unlesbar: string[]; keinPdf: number; zuGross: number; ausTeilen: number;
  laeuft: boolean; fertig?: string; text?: string;
};
let stand: NachtStand | null = lesen();
let abbruch: AbortController | null = null;
const hoerer = new Set<() => void>();
const melden = () => { schreiben(); hoerer.forEach((h) => h()); };
function lesen(): NachtStand | null { try { const x = JSON.parse(localStorage.getItem(MERKER) || "null"); return x && x.fassung === 1 ? { ...x, laeuft: false } : null; } catch { return null; } }
function schreiben() { try { if (stand) localStorage.setItem(MERKER, JSON.stringify(stand)); else localStorage.removeItem(MERKER); } catch { /* nur diese Sitzung */ } }
const abo = (f: () => void) => { hoerer.add(f); return () => { hoerer.delete(f); }; };
export const nachtStand = () => stand;
export const useNacht = () => useSyncExternalStore(abo, () => stand);
const tick = () => new Promise<void>((ok) => setTimeout(ok, 120));
const basis = (name: string) => name.replace(/\.pdf$/i, "");

/** Ob der Organizer einen Nachtlauf anbieten kann: angefangener Stand, unfertiger Nachtlauf oder ein gewählter Ordner mit PDFs. */
export function nachtMoeglich(z: AppZustand): boolean {
  if (stand && !stand.fertig) return true;
  if (z.angefangen) return true;
  return !!z.quelle && z.dateien.some((d) => d.art === "pdf" && !d.pfad.startsWith(`${TEIL_ORDNER}/`));
}

/** Nachtlauf starten bzw. fortsetzen. Kein erneutes Ordnerwählen, wo die App die Quelle still wieder öffnen kann. */
export async function nachtStarten(z: AppZustand): Promise<void> {
  if (stand?.laeuft) return;
  const lauf = z.angefangen ?? (await z.angefangenHolen().catch(() => null));
  const offen = stand && !stand.fertig ? stand : null;
  const was = offen ? { quelleName: offen.quelleName, quelleArt: offen.quelleArt, merkId: offen.merkId }
    : lauf ? { quelleName: lauf.quelleName, quelleArt: lauf.quelleArt, merkId: lauf.merkId }
    : z.quelle ? { quelleName: z.quelle.name, quelleArt: z.quelle.art, merkId: z.quelle.merkId } : null;
  if (!was) { z.setMeldung({ text: "Für den Nachtlauf erst einen Ordner wählen.", art: "halt" }); return; }
  let q: Quelle | null = await z.quelleWieder(was).catch(() => null);
  if (!q && z.quelle && z.quelle.name === was.quelleName) q = z.quelle;
  if (!q) { z.setMeldung({ text: `„${was.quelleName}“ ist gerade nicht erreichbar (Speicherkarte, Freigabe). Bitte den Ordner einmal wählen – erledigte Stapel werden übersprungen.`, art: "halt" }); return; }
  let liste: QuellDatei[];
  try { liste = await q.dateien(); } catch (e) { z.setMeldung({ text: `„${q.name}“ ist nicht lesbar: ${(e as Error).message}`, art: "fehler" }); return; }

  const pdfs = liste.filter(fuerStapel), andere = liste.filter((d) => !fuerStapel(d));
  const zuGross = andere.filter((d) => /\.pdf$/i.test(d.name) && !d.pfad.startsWith(`${TEIL_ORDNER}/`)).length;
  const ausTeilen = andere.filter((d) => d.pfad.startsWith(`${TEIL_ORDNER}/`)).length;
  stand = { fassung: 1, quelleName: q.name, quelleArt: q.art, merkId: q.merkId || was.merkId, gesamt: liste.length, stapel: pdfs.length,
    erledigt: offen?.erledigt || [], pfade: offen?.pfade || [], unlesbar: offen?.unlesbar || [], keinPdf: andere.length - zuGross - ausTeilen, zuGross, ausTeilen,
    laeuft: true, text: `Stapel 1 von ${pdfs.length} wird gelesen …` };
  abbruch = new AbortController(); const signal = abbruch.signal;
  melden();
  const jetztZ = () => zAktuell() || z;
  const inListe = (p: string) => jetztZ().dateien.some((d) => d.pfad === p);
  const schonGetrennt = (name: string) => jetztZ().dateien.some((d) => d.pfad.startsWith(`${TEIL_ORDNER}/${basis(name)} – Brief`));
  const dazuLegen = async (neu: QuellDatei[]) => { if (!neu.length) return; await jetztZ().einlesenAus({ ...q!, dateien: async () => neu }, true, { direkt: true }); await tick(); jetztZ().setMeldung(null); }; // die Nachtlauf-Zeile sagt den Stand, keine Meldung je Stapel

  try {
    // Alles, was kein Stapel ist (Fotos, Word, Mails …), kommt gleich dazu.
    await dazuLegen(andere.filter((d) => !inListe(d.pfad)));
    const erledigt = new Set(stand.erledigt);
    const rest = pdfs.filter((d) => !erledigt.has(d.pfad) && !schonGetrennt(d.name));
    for (const [i, d] of rest.entries()) {
      if (signal.aborted) break;
      const nr: number = stand.erledigt.length + 1, noch: number = rest.length - i - 1;
      const text = (t: string) => { stand = { ...stand!, text: `Stapel ${nr} von ${stand!.stapel}: ${t}` }; melden(); rahmenVorgang("do-nachtlauf", { text: `Nachtlauf · ${stand.text}`, wert: nr, max: stand.stapel }); };
      text("wird gelesen …");
      let neu: QuellDatei[] = [];
      try {
        const file = new File([await d.lesen() as BlobPart], d.name, { type: "application/pdf", lastModified: d.geaendert });
        const belegt = new Set(jetztZ().dateien.map((x) => x.pfad));
        const r = await stapelZuBriefen(file, d.name, d.pfad, belegt, (t) => text(t), signal);
        neu = r.neu;
        await dazuLegen(neu.filter((x) => !inListe(x.pfad) || r.ganz));
        if (!r.ganz && inListe(d.pfad)) { jetztZ().entfernen([d.pfad], "Der getrennte Stapel wurde"); await tick(); }
      } catch (e) {
        if (signal.aborted) break;
        stand = { ...stand!, unlesbar: [...stand!.unlesbar, d.name] };
        if (!inListe(d.pfad)) { neu = [d]; await dazuLegen(neu); } // nichts geht verloren: ungetrennt in die Liste
        void e;
      }
      stand = { ...stand!, erledigt: [...stand!.erledigt, d.pfad], pfade: [...stand!.pfade, ...neu.map((x) => x.pfad)],
        text: `Stapel ${nr}: ${neu.length} ${neu.length === 1 ? "Brief" : "Briefe"} im Organizer · ${noch} weitere in Arbeit` };
      melden();
    }
    if (!signal.aborted) {
      // Alle Siebe ohne Halt: Unsicheres bleibt als „bitte prüfen“ stehen, nichts geht von selbst weiter.
      jetztZ().naechstes(5, { ohneHalt: true }); await tick();
      stand = { ...stand!, laeuft: false, fertig: new Date().toISOString(), text: undefined };
      await jetztZ().angefangenWeg().catch(() => {});
    } else stand = { ...stand!, laeuft: false, text: `Angehalten nach Stapel ${stand!.erledigt.length} von ${stand!.stapel}. „Nachtlauf fortsetzen“ macht weiter.` };
  } finally {
    rahmenVorgang("do-nachtlauf", null); abbruch = null;
    if (stand) stand = { ...stand, laeuft: false };
    melden();
  }
}
export const nachtAnhalten = () => { abbruch?.abort(); };
export const nachtSchliessen = () => { if (stand?.laeuft) return; stand = null; melden(); };

/** Kurz erklärt, warum „Stapel von N“ und „von M Dateien“ verschieden sind (Klaus: „Stapel 2 von 94“ beim Einlesen „von 97 Dateien“). */
export function unterschied(s: NachtStand): string {
  const t: string[] = [];
  if (s.keinPdf) t.push(`${s.keinPdf} keine PDF`);
  if (s.zuGross) t.push(`${s.zuGross} PDF über 30 MB (ungetrennt)`);
  if (s.ausTeilen) t.push(`${s.ausTeilen} schon getrennte Teile`);
  return t.length ? `${s.gesamt} Dateien = ${s.stapel} Stapel + ${t.join(" + ")}` : "";
}

/** EINE Zeile für den Nachtlauf (Fortschritt nur hier) bzw. das Ergebnis danach. */
export function NachtlaufZeile({ z, nurPruefen }: { z: AppZustand; nurPruefen: () => void }) {
  const s = useNacht();
  if (!s) return null;
  if (s.laeuft) return <p className="status-zeile nacht-zeile" role="status" aria-live="polite" data-nachtlauf="laeuft"><Moon size={14} aria-hidden="true"/>
    <span>Nachtlauf · {s.text}</span>
    <button type="button" className="text-link" onClick={nachtAnhalten} data-nacht-anhalten>Anhalten</button></p>;
  const meine = new Set(s.pfade), briefe = z.dateien.filter((d) => meine.has(d.pfad));
  const pruefen = z.dateien.filter((d) => offeneFelder(d).length > 0).length; // wie der Filter „Nur bitte prüfen“: die ganze Liste
  if (!s.fertig) return <p className="status-zeile nacht-zeile" role="status" data-nachtlauf="angehalten"><Moon size={14} aria-hidden="true"/><span>{s.text}</span></p>;
  const u = unterschied(s);
  return <p className="status-zeile nacht-zeile" role="status" data-nachtlauf="fertig"><Moon size={14} aria-hidden="true"/>
    <span data-nacht-ergebnis>{s.gesamt} Dateien → {briefe.length} {briefe.length === 1 ? "Brief" : "Briefe"} · {pruefen ? <button type="button" className="text-link" onClick={nurPruefen} data-nacht-pruefen>{pruefen} bitte prüfen</button> : "0 bitte prüfen"} · {s.unlesbar.length} unlesbar</span>
    {u && <span className="leise" data-nacht-unterschied>({u})</span>}
    <button type="button" className="text-link status-weg" aria-label="Ergebnis schließen" title="Ergebnis schließen" onClick={nachtSchliessen}><X size={14}/></button></p>;
}
