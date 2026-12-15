// Nachtlauf (HS2/Klaus 14.12.2026, 2.28.120): komplett IM Organizer. Ein Knopf übernimmt den angefangenen Einlese-Stand (oder den gewählten
// Ordner), öffnet die Quelle ohne neue Ordnerwahl und arbeitet alle Stapel durch: lesen, trennen, als Briefe in die Liste, danach alle Siebe
// ohne Halt. Ergebnis = getrennte, sortierte Briefe im Organizer, Unsicheres mit „bitte prüfen“. In eine Akte geht NICHTS von selbst – erst
// nach einem Klick (Alle-Haken → Übergeben, rotes „Bestätigen?“). Der Stand wird nach jedem Stapel gemerkt (übersteht Neustart und Update);
// schon erledigte Stapel werden übersprungen. Der eigentliche Motor (Textschicht, Name, Absender, Datum, unsichere Wörter) kommt aus dem
// Stapel-Werkzeug der Familienakte; hier nur der Anschluss.
import { useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { Info } from "./ui.tsx";
import { fotoAufbereiten, pdfAusSeiten } from "./scan.ts";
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
  /** Nicht-PDF nach Art (HS2 15.12.: aufschlüsseln, Bilder als PDF anbieten); Bilder = Pfade in der Liste */
  bilder?: string[]; sonstige?: number;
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
  if (!was) { z.setMeldung({ text: "Zum automatischen Verarbeiten erst einen Ordner wählen.", art: "halt" }); return; }
  let q: Quelle | null = await z.quelleWieder(was).catch(() => null);
  if (!q && z.quelle && z.quelle.name === was.quelleName) q = z.quelle;
  if (!q) { z.setMeldung({ text: `„${was.quelleName}“ ist gerade nicht erreichbar (Speicherkarte, Freigabe). Bitte den Ordner einmal wählen – erledigte Stapel werden übersprungen.`, art: "halt" }); return; }
  let liste: QuellDatei[];
  try { liste = await q.dateien(); } catch (e) { z.setMeldung({ text: `„${q.name}“ ist nicht lesbar: ${(e as Error).message}`, art: "fehler" }); return; }

  const pdfs = liste.filter(fuerStapel), andere = liste.filter((d) => !fuerStapel(d));
  const zuGross = andere.filter((d) => /\.pdf$/i.test(d.name) && !d.pfad.startsWith(`${TEIL_ORDNER}/`)).length;
  const ausTeilen = andere.filter((d) => d.pfad.startsWith(`${TEIL_ORDNER}/`)).length;
  const keinPdfListe = andere.filter((d) => !/\.pdf$/i.test(d.name) && !d.pfad.startsWith(`${TEIL_ORDNER}/`));
  const bilder = keinPdfListe.filter((d) => BILD.test(d.name)).map((d) => d.pfad);
  stand = { fassung: 1, quelleName: q.name, quelleArt: q.art, merkId: q.merkId || was.merkId, gesamt: liste.length, stapel: pdfs.length,
    erledigt: offen?.erledigt || [], pfade: offen?.pfade || [], unlesbar: offen?.unlesbar || [], keinPdf: andere.length - zuGross - ausTeilen, zuGross, ausTeilen,
    bilder: offen?.bilder || bilder, sonstige: keinPdfListe.length - bilder.length,
    laeuft: true, text: `Datei ${andere.length + (offen?.erledigt.length || 0) + 1} von ${liste.length} wird gelesen …` };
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
      const dnr: number = stand.gesamt - stand.stapel + nr; // Datei-Zähler über ALLE Dateien (Klaus: „Stapel 2 von 94“ gegen „97 Dateien“)
      let seite = "";
      const text = (_t: string, st?: { seite: number; n: number }) => { if (st) seite = ` · Seite ${st.seite} von ${st.n}`; stand = { ...stand!, text: `Datei ${dnr} von ${stand!.gesamt}${seite} · ${d.name}` }; melden(); rahmenVorgang("do-nachtlauf", { text: `Automatisch · ${stand.text}`, wert: dnr, max: stand.gesamt }); };
      text("wird gelesen …");
      let neu: QuellDatei[] = [];
      try {
        const file = new File([await d.lesen() as BlobPart], d.name, { type: "application/pdf", lastModified: d.geaendert });
        const belegt = new Set(jetztZ().dateien.map((x) => x.pfad));
        const r = await stapelZuBriefen(file, d.name, d.pfad, belegt, text, signal);
        neu = r.neu;
        await dazuLegen(neu.filter((x) => !inListe(x.pfad) || r.ganz));
        if (!r.ganz && inListe(d.pfad)) { jetztZ().entfernen([d.pfad], "Der getrennte Stapel wurde"); await tick(); }
      } catch (e) {
        if (signal.aborted) break;
        stand = { ...stand!, unlesbar: [...stand!.unlesbar, d.name] };
        neu = [d]; if (!inListe(d.pfad)) await dazuLegen(neu); // nichts geht verloren: ungetrennt in die Liste (zählt als ein Brief)
        void e;
      }
      stand = { ...stand!, erledigt: [...stand!.erledigt, d.pfad], pfade: [...stand!.pfade, ...neu.map((x) => x.pfad)],
        text: `Datei ${dnr} von ${stand!.gesamt}: ${neu.length} ${neu.length === 1 ? "Brief" : "Briefe"} im Organizer · ${noch} weitere in Arbeit` };
      melden();
    }
    if (!signal.aborted) {
      // Alle Siebe ohne Halt: Unsicheres bleibt als „bitte prüfen“ stehen, nichts geht von selbst weiter.
      jetztZ().naechstes(5, { ohneHalt: true }); await tick(); jetztZ().setMeldung(null); // das Ergebnis steht in der einen Zeile
      stand = { ...stand!, laeuft: false, fertig: new Date().toISOString(), text: undefined };
      await jetztZ().angefangenWeg().catch(() => {});
    } else stand = { ...stand!, laeuft: false, text: `Angehalten bei Datei ${stand!.gesamt - stand!.stapel + stand!.erledigt.length} von ${stand!.gesamt}. „Automatisch weitermachen“ macht dort weiter.` };
  } finally {
    rahmenVorgang("do-nachtlauf", null); abbruch = null;
    if (stand) stand = { ...stand, laeuft: false };
    melden();
  }
}
export const nachtAnhalten = () => { abbruch?.abort(); };
const BILD = /\.(jpe?g|png|heic|heif|webp|gif|bmp|tiff?)$/i;
/** Wie viele Dateien der automatische Lauf noch vor sich hat (für „Automatisch weitermachen (k übrig)“). */
export function uebrig(z: AppZustand): number | null {
  if (stand && !stand.fertig) return Math.max(0, stand.stapel - stand.erledigt.length);
  if (z.angefangen) return Math.max(0, z.angefangen.gesamt - z.angefangen.erledigt.length);
  return null;
}
let bildLauf = false;
/** Bilder (Fotos, Scans als JPG …) aus diesem Lauf als PDF übernehmen: je Bild ein PDF in der Liste, das Bild selbst geht aus der Liste. */
export async function bilderAlsPdf(z: AppZustand): Promise<void> {
  if (!stand?.bilder?.length || bildLauf) return;
  bildLauf = true;
  const fehlt: string[] = [], neu: QuellDatei[] = [], alt: string[] = [];
  try {
    for (const pfad of stand.bilder) {
      if (!(zAktuell() || z).dateien.some((d) => d.pfad === pfad)) continue;
      try {
        const b = await (zAktuell() || z).original(pfad); if (!b) throw new Error("nicht erreichbar");
        const s = await fotoAufbereiten(b); URL.revokeObjectURL(s.url);
        const pdf = pdfAusSeiten([s]), ziel = pfad.replace(/\.[^./]+$/, "") + ".pdf";
        neu.push({ pfad: ziel, name: ziel.split("/").pop() || ziel, geaendert: Date.now(), groesse: pdf.length, lesen: async () => pdf }); alt.push(pfad);
      } catch { fehlt.push(pfad.split("/").pop() || pfad); }
    }
    // Erst das Bild weg, dann die PDFs dazu – je mit frischem Zustand (sonst überschreibt ein alter Stand die neuen Einträge).
    if (alt.length) { (zAktuell() || z).entfernen(alt, alt.length === 1 ? "Das Bild wurde als PDF übernommen und" : `${alt.length} Bilder wurden als PDF übernommen und`); await tick(); }
    if (neu.length) { await (zAktuell() || z).einlesenAus({ art: "auswahl", name: stand!.quelleName, dateien: async () => neu }, true, { direkt: true }); await tick(); }
    stand = { ...stand!, bilder: [], pfade: [...stand!.pfade, ...neu.map((x) => x.pfad)] }; melden();
    (zAktuell() || z).setMeldung({ text: `${neu.length} ${neu.length === 1 ? "Bild" : "Bilder"} als PDF übernommen${fehlt.length ? ` · nicht möglich: ${fehlt.join(", ")}` : ""}. „Zurück“ auf der Seite Sortieren holt die Bilder wieder.`, art: fehlt.length ? "halt" : undefined });
  } finally { bildLauf = false; }
}
export const nachtSchliessen = () => { if (stand?.laeuft) return; stand = null; melden(); };

/** Kurz erklärt, warum „Stapel von N“ und „von M Dateien“ verschieden sind (Klaus: „Stapel 2 von 94“ beim Einlesen „von 97 Dateien“). */
export function unterschied(s: NachtStand): string {
  const t: string[] = [];
  if (s.keinPdf) { const b = s.bilder?.length ?? 0, so = s.sonstige ?? 0;
    t.push(s.bilder ? [b ? `${b} ${b === 1 ? "Bild" : "Bilder"}` : "", so ? `${so} sonstige` : ""].filter(Boolean).join(" + ") || `${s.keinPdf} keine PDF` : `${s.keinPdf} keine PDF`); }
  if (s.zuGross) t.push(`${s.zuGross} PDF über 30 MB (ungetrennt)`);
  if (s.ausTeilen) t.push(`${s.ausTeilen} schon getrennte Teile`);
  return t.length ? `${s.gesamt} Dateien = ${s.stapel} Stapel + ${t.join(" + ")}` : "";
}

/** EINE Zeile für den Nachtlauf (Fortschritt nur hier) bzw. das Ergebnis danach. */
export function NachtlaufZeile({ z, nurPruefen }: { z: AppZustand; nurPruefen: () => void }) {
  const s = useNacht();
  if (!s) return null;
  if (s.laeuft) return <p className="status-zeile nacht-zeile" role="status" aria-live="polite" data-nachtlauf="laeuft"><span className="punkte" aria-hidden="true"><i/><i/><i/></span>
    <span>{s.text}</span>
    <button type="button" className="text-link" onClick={nachtAnhalten} data-nacht-anhalten>Anhalten</button></p>;
  const meine = new Set(s.pfade), briefe = z.dateien.filter((d) => meine.has(d.pfad));
  const pruefen = z.dateien.filter((d) => offeneFelder(d).length > 0).length; // wie der Filter „Nur bitte prüfen“: die ganze Liste
  if (!s.fertig) return <p className="status-zeile nacht-zeile" role="status" data-nachtlauf="angehalten"><span>{s.text}</span></p>;
  const u = unterschied(s), anh = z.dateien.filter((d) => d.pfad.includes(" › ")).length;
  const nb = (s.bilder || []).filter((p) => z.dateien.some((d) => d.pfad === p)).length;
  const punkte = [u ? `${u}.` : "", "Aus jedem Stapel werden ein oder mehrere Briefe; ein unlesbarer Stapel bleibt ungetrennt ein Brief.",
    anh ? `Dazu ${anh === 1 ? "steht 1 Anhang" : `stehen ${anh} Anhänge`} aus Mails in der Liste (${s.gesamt + anh} Einträge).` : "",
    "In die Akte geht erst etwas nach deinem Klick auf „Übergeben“."].filter(Boolean);
  return <p className="status-zeile nacht-zeile" role="status" data-nachtlauf="fertig">
    <span data-nacht-ergebnis>{s.gesamt} Dateien → {briefe.length} {briefe.length === 1 ? "Brief" : "Briefe"} · {pruefen ? <button type="button" className="text-link" onClick={nurPruefen} data-nacht-pruefen>{pruefen} bitte prüfen</button> : "0 bitte prüfen"} · {s.unlesbar.length} unlesbar{nb > 0 && <> · <button type="button" className="text-link" onClick={() => void bilderAlsPdf(z)} data-bilder-pdf>Bilder als PDF ({nb})</button></>}</span>
    <Info titel="So setzt sich das zusammen" punkte={punkte} label="Erklärung zum Ergebnis"/>
    <button type="button" className="text-link status-weg" aria-label="Ergebnis schließen" title="Ergebnis schließen" onClick={nachtSchliessen}><X size={14}/></button></p>;
}
