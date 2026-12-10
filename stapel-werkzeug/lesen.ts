/**
 * Lesen, Merken und Zeichnen eines Stapels (gemeinsames Stapel-Werkzeug; Ausgangsstand und Pin: HERKUNFT.json). pdf.js, pdf-lib,
 * Texterkennung und Gerätespeicher kommen über den Anschluss (./anschluss.ts) – hier steht kein App-Name.
 *   stapelLesen(file)        → Analyse (einmal je Datei; Seite für Seite gemerkt, Fortsetzen nach Abbruch)
 *   stapelTeilen(file, …)    → je Teil eine fertige PDF-Datei; der Text je Teil liegt danach bei `stapelText(teil)`
 *   stapelSeiteZeichnen(…)   → eine Seite für den PDF-Leser
 */
import { anschluss } from "./anschluss.ts";
import type { LeserSeite } from "./ui/pdf-leser.tsx";
import { stapelAnalysieren, stapelZerlegen, teilText, wortKorrigieren, type StapelAnalyse, type StapelSeite } from "./kern/stapel.ts";
export { StapelAbgebrochen } from "./kern/stapel.ts";

export type { StapelAnalyse };
export type Stand = { seite: number; n: number; briefe: number };
export const stapelSchluessel = (f: Pick<File, "name" | "size">) => `${f.name}|${f.size}`;
const analysen = new Map<string, Promise<StapelAnalyse>>();
const texte = new Map<string, string>();

// ---------- Fortsetzen nach Unterbrechung: jede gelesene Seite liegt im Gerätespeicher (IndexedDB), bis der Stapel fertig ist ----------
const FACH = "seiten";
function db(): Promise<IDBDatabase | null> {
  return new Promise((ok) => {
    try { const r = indexedDB.open(`${anschluss().speicher}StapelLesen1`, 1); r.onupgradeneeded = () => r.result.createObjectStore(FACH); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); }
  });
}
/** Seiten ohne Wort-Box an unsicheren Wörtern (ältere Fassung) werden einmal neu gelesen, damit die Markierung am Wort sitzt. */
const veraltet = (s: StapelSeite | undefined) => !!s && !(s as { wb?: number }).wb && !!(s as { zeilen?: Array<{ unsicher?: Array<{ b?: unknown }> }> }).zeilen?.some((z) => z.unsicher?.some((u) => !u.b));
async function gemerkteSeiten(k: string, n: number): Promise<Array<StapelSeite | undefined>> {
  const d = await db(); if (!d) return [];
  try {
    return await new Promise((ok) => {
      const t = d.transaction(FACH, "readonly"), f = t.objectStore(FACH), out: Array<StapelSeite | undefined> = [];
      for (let i = 0; i < n; i++) { const r = f.get(`${k}#${i}`); r.onsuccess = () => { out[i] = veraltet(r.result as StapelSeite | undefined) ? undefined : r.result as StapelSeite | undefined; }; }
      t.oncomplete = () => ok(out); t.onerror = () => ok([]);
    });
  } finally { d.close(); }
}
async function seiteMerken(k: string, i: number, s: StapelSeite) {
  const d = await db(); if (!d) return;
  try { await new Promise<void>((ok) => { const t = d.transaction(FACH, "readwrite"); t.objectStore(FACH).put({ ...s, wb: 1 }, `${k}#${i}`); t.oncomplete = () => ok(); t.onerror = () => ok(); }); } finally { d.close(); }
}
/** Nach dem Übernehmen: gemerkte Seiten eines Stapels freigeben. */
export async function stapelVergessen(file: Pick<File, "name" | "size">) {
  const k = stapelSchluessel(file); analysen.delete(k); const d = await db(); if (!d) return;
  try { await new Promise<void>((ok) => { const t = d.transaction(FACH, "readwrite"); t.objectStore(FACH).delete(IDBKeyRange.bound(`${k}#`, `${k}#￿`)); t.oncomplete = () => ok(); t.onerror = () => ok(); }); } finally { d.close(); }
}
/** Wie viele Seiten eines Stapels schon gelesen und gemerkt sind (für „fortsetzen“). */
export async function stapelGemerkt(file: Pick<File, "name" | "size">, n: number) { return (await gemerkteSeiten(stapelSchluessel(file), n)).filter(Boolean).length; }

const halt = new Set<string>();
type Hoerer = (t: string, stand?: Stand) => void;
const zuhoerer = new Map<string, Set<Hoerer>>();
const letzterStand = new Map<string, [string, Stand | undefined]>();
/** „Abbrechen“: das Lesen hält vor der nächsten Seite an; Gelesenes bleibt gemerkt. */
export function stapelAbbrechen(file: Pick<File, "name" | "size">) { halt.add(stapelSchluessel(file)); }

/** Einmal je Datei (Name+Größe); weitere Aufrufe bekommen dasselbe Ergebnis. Seite für Seite, mit Fortsetzen und Abbrechen. */
export function stapelLesen(file: File, fortschritt?: Hoerer, o: { signal?: AbortSignal } = {}): Promise<StapelAnalyse> {
  const k = stapelSchluessel(file);
  let h = zuhoerer.get(k); if (!h) { h = new Set(); zuhoerer.set(k, h); }
  if (fortschritt) { h.add(fortschritt); const l = letzterStand.get(k); if (l) fortschritt(l[0], l[1]); }
  let p = analysen.get(k);
  if (!p) {
    const alle = h, a = anschluss();
    halt.delete(k);
    p = (async () => {
      const pdfjs = await a.pdfjs();
      const bytes = new Uint8Array(await file.arrayBuffer());
      const n = await pdfjs.getDocument({ data: bytes.slice() }).promise.then(async (d) => { const z = d.numPages; await d.destroy?.().catch(() => undefined); return z; }).catch(() => 0);
      const vorher = n ? await gemerkteSeiten(k, n) : [];
      await a.dienst?.start(`Stapel „${file.name}“ wird gelesen`).catch(() => undefined);
      try {
        return await stapelAnalysieren(bytes, {
          pdfjs, vorher, abbrechen: () => halt.has(k), signal: o.signal, ocr: a.ocr,
          seiteFertig: async (i, s) => { a.seiteGelesen?.(file.name, i, s); await seiteMerken(k, i, s); },
          fortschritt: (t, st) => { letzterStand.set(k, [t, st]); alle.forEach((f) => f(t, st)); if (st) void a.dienst?.stand?.(t, st.seite, st.n).catch(() => undefined); },
        });
      } finally { halt.delete(k); letzterStand.delete(k); zuhoerer.delete(k); await a.dienst?.ende().catch(() => undefined); }
    })();
    analysen.set(k, p); p.catch(() => analysen.delete(k));
  }
  return p;
}

/** Zerlegt und merkt den Text je Teil. `name(nr, anzahl)` gibt den Dateinamen. */
export async function stapelTeilen(file: File, analyse: StapelAnalyse, teile: number[][], name: (nr: number, anzahl: number) => string, drehung: Record<number, number> = {}): Promise<File[]> {
  const a = anschluss();
  const bytes = await stapelZerlegen(new Uint8Array(await file.arrayBuffer()), teile, await a.pdfLib(), drehung, a.marke);
  return bytes.map((b, i) => {
    const f = new File([b as BlobPart], name(i + 1, teile.length), { type: "application/pdf", lastModified: Date.now() });
    const t = teilText(analyse, teile[i]); if (t.trim()) texte.set(stapelSchluessel(f), t);
    return f;
  });
}
/** Text einer Datei für später merken (z. B. nach dem Zusammenführen). */
export const textMerken = (f: Pick<File, "name" | "size">, t: string) => { if (t.trim()) texte.set(stapelSchluessel(f), t); };
/** Schon gelesener Text eines Teils oder ganzen Stapels; null = nicht gelesen. */
export async function stapelText(file: Pick<File, "name" | "size">): Promise<string | null> {
  const k = stapelSchluessel(file);
  if (texte.has(k)) return texte.get(k)!;
  const a = await analysen.get(k)?.catch(() => null); if (!a || a.gelesen === "nur-trennblatt") return null;
  const t = teilText(a, a.seiten.map((_, i) => i)); return t.trim() ? t : null;
}

// ---------- Zeichnen für den PDF-Leser: nur sichtbare Seiten, ein geöffnetes Dokument je Datei ----------
type LeserDok = { numPages: number; getPage: (n: number) => Promise<{ getViewport: (o: { scale: number; rotation?: number }) => { width: number; height: number }; render: (o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void>; cancel?: () => void } }>; destroy?: () => Promise<void> };
const offen = new Map<string, Promise<LeserDok>>();
function leserDok(file: Blob & { name: string; size: number }): Promise<LeserDok> {
  const k = stapelSchluessel(file);
  let p = offen.get(k);
  if (!p) {
    p = (async () => { const pdfjs = await anschluss().pdfjs() as unknown as { getDocument: (o: { data: Uint8Array }) => { promise: Promise<LeserDok> } }; return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; })();
    offen.set(k, p); p.catch(() => offen.delete(k));
    while (offen.size > 3) { const [alt, ap] = offen.entries().next().value!; offen.delete(alt); void ap.then((d) => d.destroy?.()).catch(() => undefined); }
  }
  return p;
}
/** Seitenzahl einer PDF (0 = nicht lesbar). */
export async function seitenZahl(file: Blob & { name: string; size: number }): Promise<number> { try { return (await leserDok(file)).numPages; } catch { return 0; } }
/** Seite i (0-basiert) in `breite` Bildpunkten, gedreht um `drehung` Grad, auf die Leinwand zeichnen. */
export async function stapelSeiteZeichnen(file: Blob & { name: string; size: number }, i: number, c: HTMLCanvasElement, breite: number, drehung = 0) {
  const d = await leserDok(file); const s = await d.getPage(i + 1);
  const v1 = s.getViewport({ scale: 1, rotation: drehung }); const vp = s.getViewport({ scale: breite / v1.width, rotation: drehung });
  const neu = document.createElement("canvas"); neu.width = Math.round(vp.width); neu.height = Math.round(vp.height);
  const x = neu.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, neu.width, neu.height);
  await s.render({ canvasContext: x, viewport: vp }).promise;
  c.width = neu.width; c.height = neu.height; c.getContext("2d")!.drawImage(neu, 0, 0); neu.width = neu.height = 0;
}

/** Unsicheres Wort korrigieren (`neu`) oder als richtig bestätigen (null) – im gelesenen Text und in den gemerkten Seiten. */
export async function stapelKorrigieren(file: File, a: StapelAnalyse, seite: number, zeile: number, s: number, l: number, neu: string | null) {
  const x = a.seiten[seite]; const z = x?.zeilen?.[zeile]; if (!x || !z) return;
  x.zeilen = x.zeilen!.map((alt, j) => j === zeile ? wortKorrigieren(alt, s, l, neu) : alt);
  await seiteMerken(stapelSchluessel(file), seite, x).catch(() => undefined);
}
type Zeilen = StapelAnalyse["seiten"][number]["zeilen"];
/** „Alle als richtig“: alle Markierungen unsicherer Wörter weg, Text unverändert. Gibt den Stand davor zurück (zum Zurücknehmen). */
export async function stapelAlleRichtig(file: File, a: StapelAnalyse): Promise<Map<number, Zeilen>> {
  const k = stapelSchluessel(file); const vorher = new Map<number, Zeilen>();
  for (const [i, x] of a.seiten.entries()) { if (!x.zeilen?.some((z) => z.unsicher?.length)) continue; vorher.set(i, x.zeilen); x.zeilen = x.zeilen.map((z) => z.unsicher ? { ...z, unsicher: undefined } : z); }
  for (const i of vorher.keys()) await seiteMerken(k, i, a.seiten[i]).catch(() => undefined);
  return vorher;
}
export async function stapelAlleRichtigZurueck(file: File, a: StapelAnalyse, vorher: Map<number, Zeilen>) {
  const k = stapelSchluessel(file);
  for (const [i, zeilen] of vorher) { const x = a.seiten[i]; if (x) x.zeilen = zeilen; }
  for (const i of vorher.keys()) if (a.seiten[i]) await seiteMerken(k, i, a.seiten[i]).catch(() => undefined);
}

/** Seitenverhältnis (Höhe ÷ Breite) aus dem Bildchen des Kerns – ohne es zu laden (JPEG-Kopf), sonst A4. */
export function bildVerhaeltnis(url: string): number {
  try { const b = atob(url.slice(url.indexOf(",") + 1, url.indexOf(",") + 1 + 4000)); for (let i = 2; i < b.length - 9; i++) if (b.charCodeAt(i) === 0xff && (b.charCodeAt(i + 1) & 0xf0) === 0xc0 && b.charCodeAt(i + 1) !== 0xc4 && b.charCodeAt(i + 1) !== 0xc8 && b.charCodeAt(i + 1) !== 0xcc) { const h = (b.charCodeAt(i + 5) << 8) | b.charCodeAt(i + 6), w = (b.charCodeAt(i + 7) << 8) | b.charCodeAt(i + 8); if (w && h) return h / w; } } catch { /* A4 */ }
  return 1.414;
}
/** Seiten eines gelesenen Stapels für den PDF-Leser. */
export const leserSeiten = (a: Pick<StapelAnalyse, "seiten">): LeserSeite[] => a.seiten.map((s) => ({ verhaeltnis: bildVerhaeltnis(s.bild), miniatur: s.bild, zeilen: s.zeilen }));
