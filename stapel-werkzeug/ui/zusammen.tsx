/**
 * Kasten „Zusammenführen“ des gemeinsamen Stapel-Werkzeugs: Seiten oder ganze PDFs hineinziehen (Maus; am Handy langer Druck) oder per
 * Knopf hineinlegen, umsortieren, entfernen, ansehen, „Als ein PDF zusammenführen“, teilen. Klein, kein großer Bearbeiter.
 * Der Inhalt bleibt im Gerätespeicher (IndexedDB, Name aus dem Anschluss): Schließen und wieder Öffnen zeigt denselben Kasten.
 * Der Text je Seite wandert mit – es wird nichts ein zweites Mal erkannt.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowDown, ArrowUp, Eye, FileText, Share2, X } from "lucide-react";
import { PdfLeser } from "./pdf-leser.tsx";
import { anschluss } from "../anschluss.ts";
import { zusammenfuehren, type ZusammenPdfLib, type ZusammenSeite } from "../kern/zusammen.ts";
import { bildVerhaeltnis, seitenZahl, stapelSeiteZeichnen, stapelText, textMerken } from "../lesen.ts";
import type { StapelDatei, StapelTeil } from "./stapel-werkzeug.tsx";

/** Ein Stück im Kasten: eine Seite einer PDF oder eine ganze PDF (`seite` = −1). */
export type ZusammenStueck = { id: string; art: "seite" | "datei"; quelle: string; name: string; seite: number; bild?: string; text: string; drehung: number; /** Text je Seite einer ganzen PDF */ texte?: string[] };

// ---------- Speicher (IndexedDB) und Zustand ----------
const FACH = "kasten";
function db(): Promise<IDBDatabase | null> {
  return new Promise((ok) => { try { const r = indexedDB.open(`${anschluss().speicher}StapelZusammen1`, 1); r.onupgradeneeded = () => r.result.createObjectStore(FACH); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
}
async function lesen<T>(k: string): Promise<T | undefined> {
  const d = await db(); if (!d) return undefined;
  try { return await new Promise((ok) => { const r = d.transaction(FACH, "readonly").objectStore(FACH).get(k); r.onsuccess = () => ok(r.result as T); r.onerror = () => ok(undefined); }); } finally { d.close(); }
}
async function schreiben(eintraege: Array<[string, unknown]>, loeschen: string[] = []) {
  const d = await db(); if (!d) return;
  try { await new Promise<void>((ok) => { const t = d.transaction(FACH, "readwrite"); const f = t.objectStore(FACH); for (const [k, v] of eintraege) f.put(v, k); for (const k of loeschen) f.delete(k); t.oncomplete = () => ok(); t.onerror = () => ok(); }); } finally { d.close(); }
}

let stuecke: ZusammenStueck[] = [];
let geladen: Promise<void> | null = null;
const dateienImSpeicher = new Map<string, File>();
const hoerer = new Set<() => void>();
const melden = () => hoerer.forEach((h) => h());
const neueId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Kasten aus dem Gerätespeicher holen (einmal). */
export function zusammenLaden(): Promise<void> {
  if (!geladen) geladen = lesen<ZusammenStueck[]>("stuecke").then((s) => { if (Array.isArray(s) && !stuecke.length) stuecke = s; melden(); }).catch(() => undefined);
  return geladen;
}
async function merken(neu: Array<[string, File]> = []) {
  const quellen = new Set(stuecke.map((s) => s.quelle));
  const weg = [...dateienImSpeicher.keys()].filter((q) => !quellen.has(q));
  for (const q of weg) dateienImSpeicher.delete(q);
  await schreiben([["stuecke", stuecke], ...neu.map(([q, f]) => [`q:${q}`, f] as [string, unknown])], weg.map((q) => `q:${q}`));
}
async function dateiZu(quelle: string): Promise<File | null> {
  const f = dateienImSpeicher.get(quelle) || await lesen<File>(`q:${quelle}`); if (f) dateienImSpeicher.set(quelle, f); return f || null;
}
/** Stücke einer Quell-PDF hineinlegen (hinten an); die PDF wird unter dem Schlüssel `quelle` der Stücke mit gemerkt. */
export async function zusammenDazu(neu: Array<Omit<ZusammenStueck, "id">>, datei: File) {
  await zusammenLaden();
  const paare: Array<[string, File]> = [...new Set(neu.map((s) => s.quelle))].map((q) => [q, datei]);
  for (const [q, f] of paare) dateienImSpeicher.set(q, f);
  stuecke = [...stuecke, ...neu.map((s) => ({ ...s, id: neueId() }))];
  melden(); await merken(paare);
}
export async function zusammenSetzen(liste: ZusammenStueck[]) { stuecke = liste; melden(); await merken(); }
export const zusammenStuecke = () => stuecke;
function useStuecke() { return useSyncExternalStore((h) => { hoerer.add(h); return () => { hoerer.delete(h); }; }, () => stuecke); }

/** Reihenfolge der Seiten für den Kern (ganze PDFs aufgefächert) und Text je Seite. */
export async function zusammenFolge(liste: ZusammenStueck[]): Promise<{ folge: ZusammenSeite[]; texte: string[] }> {
  const folge: ZusammenSeite[] = [], texte: string[] = [];
  for (const s of liste) {
    if (s.art === "seite") { folge.push({ quelle: s.quelle, seite: s.seite, drehung: s.drehung }); texte.push(s.text); continue; }
    const f = await dateiZu(s.quelle); const n = f ? await seitenZahl(f) : 0;
    if (!n) throw new Error(`„${s.name}“ ließ sich nicht lesen.`);
    for (let i = 0; i < n; i++) { folge.push({ quelle: s.quelle, seite: i, drehung: 0 }); texte.push(s.texte?.[i] ?? (i === 0 ? s.text : "")); }
  }
  return { folge, texte };
}

const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const pdfName = (n: string) => { const t = n.replace(/[/\\:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim() || `Zusammengeführt ${heute()}`; return /\.pdf$/i.test(t) ? t : `${t}.pdf`; };

export function Zusammenfuehren({ dateien, onFertig, onZahl, onSchliessen }: {
  dateien: StapelDatei[];
  onFertig?: (teil: StapelTeil, quellen: string[]) => void | Promise<void>;
  onZahl?: (n: number) => void; onSchliessen?: () => void;
}) {
  const liste = useStuecke();
  useEffect(() => { void zusammenLaden(); }, []);
  useEffect(() => { onZahl?.(liste.length); }, [liste.length, onZahl]);
  const [name, setName] = useState("");
  const [arbeit, setArbeit] = useState("");
  const [fehler, setFehler] = useState("");
  const [fertig, setFertig] = useState<File | null>(null);
  const [ansicht, setAnsicht] = useState<ZusammenStueck | null>(null);

  const schieben = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= liste.length) return; const neu = [...liste]; [neu[i], neu[j]] = [neu[j], neu[i]]; void zusammenSetzen(neu); };
  const entfernen = (id: string) => void zusammenSetzen(liste.filter((s) => s.id !== id));
  const dateiHinein = async (d: StapelDatei) => {
    const text = (await stapelText(d.file).catch(() => null)) || "";
    await zusammenDazu([{ art: "datei", quelle: d.key, name: d.name, seite: -1, text, drehung: 0 }], d.file);
  };
  const los = async () => {
    setFehler(""); setFertig(null); setArbeit("Wird zusammengeführt …");
    try {
      const a = anschluss();
      const { folge, texte } = await zusammenFolge(liste);
      const quellen = new Map<string, Uint8Array>();
      for (const q of new Set(folge.map((f) => f.quelle))) { const f = await dateiZu(q); if (!f) throw new Error("Eine Quelle fehlt im Gerätespeicher – bitte neu hineinlegen."); quellen.set(q, new Uint8Array(await f.arrayBuffer())); }
      const bytes = await zusammenfuehren(quellen, folge, await a.pdfLib() as unknown as ZusammenPdfLib, a.marke);
      const datei = new File([bytes as BlobPart], pdfName(name), { type: "application/pdf", lastModified: Date.now() });
      const text = texte.filter((t) => t.trim()).join("\n\n");
      textMerken(datei, text);
      // Quellen, die ganz im Kasten lagen, haben ihre Aufgabe erfüllt (die App nimmt sie aus ihrer Liste; Originale bleiben unberührt).
      const ganz = [...new Set(liste.filter((s) => s.art === "datei").map((s) => s.quelle))];
      (globalThis as { __zusammenProbe?: unknown }).__zusammenProbe = { folge, texte, name: datei.name };
      await onFertig?.({ datei, text, quelle: "", seiten: folge.map((_, i) => i), sicher: false, ganz: false }, ganz);
      setFertig(datei); setName("");
      await zusammenSetzen([]);
    } catch (e) { setFehler(e instanceof Error ? e.message : "Zusammenführen ging nicht."); }
    finally { setArbeit(""); }
  };
  const teilen = async (f: File) => {
    const n = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (n.share && n.canShare?.({ files: [f] })) { try { await n.share({ files: [f], title: f.name }); return; } catch (e) { if ((e as DOMException)?.name === "AbortError") return; } }
    const u = URL.createObjectURL(f); const el = document.createElement("a"); el.href = u; el.download = f.name; el.click(); window.setTimeout(() => URL.revokeObjectURL(u), 4000);
  };

  return <aside className="sw-kasten" aria-label="Zusammenführen" data-zusammen>
    <div className="sw-kasten-kopf"><h3>Zusammenführen</h3>{onSchliessen && <button type="button" className="icon-button" onClick={onSchliessen} aria-label="Kasten ausblenden" data-zusammen-zu><X size={16}/></button>}</div>
    <ol className={`sw-kasten-liste${liste.length ? "" : " leer"}`} data-zusammen-kasten data-zusammen-zahl={liste.length}>
      {!liste.length && <li className="sw-kasten-hinweis">Seiten oder PDFs hierher ziehen (am Handy: lange drücken, dann ziehen) – oder „Zum Zusammenführen“ antippen.</li>}
      {liste.map((s, i) => <li key={s.id} className="sw-stueck" data-zusammen-stueck={i} data-zusammen-wert={s.art === "seite" ? `${s.name}#${s.seite + 1}` : s.name}>
        {s.bild ? <img src={s.bild} alt="" className="sw-stueck-bild"/> : <FileText size={22} aria-hidden="true" className="sw-stueck-bild"/>}
        <span className="sw-stueck-text" title={s.name}>{s.art === "seite" ? `Seite ${s.seite + 1}` : "ganze PDF"}<small>{s.name}</small></span>
        <span className="sw-stueck-knoepfe">
          <button type="button" className="icon-button" disabled={i === 0} onClick={() => schieben(i, -1)} aria-label="Nach oben schieben" data-zusammen-hoch={i}><ArrowUp size={15}/></button>
          <button type="button" className="icon-button" disabled={i === liste.length - 1} onClick={() => schieben(i, 1)} aria-label="Nach unten schieben" data-zusammen-runter={i}><ArrowDown size={15}/></button>
          <button type="button" className="icon-button" onClick={() => setAnsicht(s)} aria-label="Ansehen" data-zusammen-ansehen={i}><Eye size={15}/></button>
          <button type="button" className="icon-button" onClick={() => entfernen(s.id)} aria-label="Aus dem Kasten nehmen" data-zusammen-weg={i}><X size={15}/></button>
        </span>
      </li>)}
    </ol>
    {dateien.length > 1 && <details className="sw-kasten-pdfs"><summary>Ganze PDFs hineinlegen</summary>
      <ul>{dateien.map((d) => <li key={d.key}><span className="sw-griff" aria-hidden="true" title="Ziehen: in den Kasten" {...zieh({ art: "datei", quelle: d.key, name: d.name, seite: -1, text: "", drehung: 0 }, d.file)}>⠿</span><span className="sw-stueck-text" title={d.name}>{d.name}</span>
        <button type="button" className="button secondary klein" onClick={() => void dateiHinein(d)} data-zusammen-datei={d.name}>Hineinlegen</button></li>)}</ul></details>}
    <label className="sw-kasten-name"><span>Name</span><input value={name} placeholder={`Zusammengeführt ${heute()}`} onChange={(e) => setName(e.target.value)} data-zusammen-name/></label>
    {arbeit && <p className="sw-unterzeile" role="status">{arbeit}</p>}
    {fehler && <p className="form-error" data-zusammen-fehler>{fehler}</p>}
    <div className="sw-kasten-knoepfe">
      <button type="button" className="button primary klein" disabled={!liste.length || !!arbeit} onClick={() => void los()} data-zusammen-los>Als ein PDF zusammenführen</button>
      {fertig && <button type="button" className="button secondary klein" onClick={() => void teilen(fertig)} data-zusammen-teilen><Share2 size={14} aria-hidden="true"/>„{fertig.name}“ teilen</button>}
    </div>
    {ansicht && <StueckAnsicht s={ansicht} onZu={() => setAnsicht(null)}/>}
  </aside>;
}

function StueckAnsicht({ s, onZu }: { s: ZusammenStueck; onZu: () => void }) {
  const [datei, setDatei] = useState<File | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => { void dateiZu(s.quelle).then(async (f) => { setDatei(f); setN(s.art === "seite" ? 1 : f ? await seitenZahl(f) : 0); }); }, [s]);
  const seiten = Array.from({ length: n }, () => ({ verhaeltnis: s.bild ? bildVerhaeltnis(s.bild) : 1.414 }));
  return <div className="modal-backdrop" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onZu(); }}>
    <div className="modal sw-ansicht" role="dialog" aria-modal="true" aria-label={`${s.name} ansehen`} data-zusammen-ansicht>
      <div className="sw-kasten-kopf"><h3>{s.art === "seite" ? `Seite ${s.seite + 1} · ` : ""}{s.name}</h3><button type="button" className="icon-button" onClick={onZu} aria-label="Ansicht schließen"><X size={16}/></button></div>
      {datei && n > 0 && <PdfLeser seiten={seiten} zeichne={(i, c, breite, grad) => stapelSeiteZeichnen(datei, s.art === "seite" ? s.seite : i, c, breite, ((s.art === "seite" ? s.drehung : 0) + grad) % 360)}/>}
    </div>
  </div>;
}

// ---------- Ziehen (Maus: gleich; Finger: langer Druck) in den Kasten „Zusammenführen“ ----------
const LANG = 450;
/** Eigenschaften für ein Element, das man in den Kasten ziehen kann. Fallen gelassen über `[data-zusammen-kasten]` → hinein. */
export function zieh(stueck: Omit<ZusammenStueck, "id">, datei: File, danach?: () => void) {
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      const start = { x: e.clientX, y: e.clientY }; const finger = e.pointerType !== "mouse";
      let aktiv = false, geist: HTMLElement | null = null, timer = 0;
      const los = () => {
        aktiv = true; geist = document.createElement("div"); geist.className = "sw-geist"; geist.textContent = stueck.art === "seite" ? `Seite ${stueck.seite + 1}` : stueck.name;
        document.body.appendChild(geist); document.body.classList.add("sw-zieht");
      };
      if (finger) timer = window.setTimeout(los, LANG);
      const bewegen = (ev: PointerEvent) => {
        if (!aktiv) { if (finger) { if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 10) aufraeumen(); return; } if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return; los(); }
        ev.preventDefault(); if (geist) { geist.style.left = `${ev.clientX + 8}px`; geist.style.top = `${ev.clientY + 8}px`; }
        const k = document.querySelector("[data-zusammen-kasten]"); const r = k?.getBoundingClientRect();
        k?.classList.toggle("ziel", !!r && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom);
      };
      const loslassen = (ev: PointerEvent) => {
        const k = document.querySelector("[data-zusammen-kasten]"); const r = k?.getBoundingClientRect();
        if (aktiv && r && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) void zusammenDazu([stueck], datei).then(() => danach?.());
        aufraeumen();
      };
      const aufraeumen = () => { window.clearTimeout(timer); geist?.remove(); document.body.classList.remove("sw-zieht"); document.querySelector("[data-zusammen-kasten]")?.classList.remove("ziel");
        window.removeEventListener("pointermove", bewegen); window.removeEventListener("pointerup", loslassen); window.removeEventListener("pointercancel", aufraeumen); };
      window.addEventListener("pointermove", bewegen, { passive: false }); window.addEventListener("pointerup", loslassen); window.addEventListener("pointercancel", aufraeumen);
    },
  };
}
