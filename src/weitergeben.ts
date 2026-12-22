/** 0.4.52 (Datenschutz, HS5 22.12.2026): PDFs, die der Organizer oder eine unserer Apps früher geschrieben hat (getrennte Briefe, Zusammengeführtes …), können noch
 *  Weggelassenes tragen. Gespeichert bleiben sie, wie sie sind; auf dem Weg nach draußen (Übergabe an die Akten, Teilen, Öffnen im Browser) geht eine saubere
 *  Kopie. Fremde Originale gehen immer Byte für Byte hinaus. */
import type { Datei } from "../lib/typen.ts";
import { arbeitEintrag } from "./arbeit-ablage.ts";
import { pdfLibLaden } from "./stapel-anschluss.tsx";
import { TEIL_ORDNER } from "./stapel-namen.ts";
import { pdfWarnen } from "./pdf-warnung.tsx";

type Eintrag = Pick<Datei, "pfad" | "name" | "herkunft" | "fassungVon">;
/** Hat der Organizer diese PDF geschrieben? (Fassungen fremder PDFs behalten deren Ersteller, darum auch nach dem Eintrag in der Liste.) */
const eigenerEintrag = (d: Eintrag): boolean => !!d.herkunft || !!d.fassungVon || !!arbeitEintrag(d.pfad) || d.pfad.startsWith(`${TEIL_ORDNER}/`);
/** Dieselbe Liste wie in den Akten (HS5 22.12.2026): „Hersteller“ oder „Programm“ der PDF beginnt mit einem dieser Namen. */
const ERSTELLER = ["Familienakte", "Datei-Organizer", "Workflow PDF", "Private Akte", "Private Brain"];
const HEX = ERSTELLER.map((n) => [...n].map((c) => c.charCodeAt(0).toString(16).padStart(4, "0")).join("")); // so schreibt pdf-lib Texte (UTF-16)
type Laden = { PDFDocument: { load: (b: Uint8Array, o: unknown) => Promise<{ getProducer: () => string | undefined; getCreator: () => string | undefined }> } };
async function vonUnserenApps(b: Uint8Array, lib: Laden): Promise<boolean> {
  // Erst nur die Bytes ansehen: ohne Namen und ohne gepackte Verzeichnisse (dort stünde er verborgen) muss nichts geöffnet werden
  const dek = new TextDecoder("latin1"), teil = 1 << 20; let kann = false;
  for (let i = 0; i < b.length && !kann; i += teil) { const t = dek.decode(b.subarray(Math.max(0, i - 128), i + teil)), klein = t.toLowerCase(); kann = t.includes("/ObjStm") || ERSTELLER.some((n) => t.includes(n)) || HEX.some((h) => klein.includes(h)); }
  if (!kann) return false;
  try { const d = await lib.PDFDocument.load(b, { ignoreEncryption: true, updateMetadata: false }); return [d.getProducer(), d.getCreator()].some((x) => ERSTELLER.some((n) => x?.startsWith(n))); } catch { return false; }
}

/** Der Baustein (ab Fassung 5) konnte nicht alles entfernen, ohne Sichtbares zu gefährden: gemeinsame Ressourcen bzw. angehängte Änderungen. */
const UNSICHER = ["gemeinsam", "angehaengt"];
/** Könnte beim Weitergeben eine bereinigte Kopie entstehen? Nur nach dem Eintrag, ohne die Datei zu lesen (Ersteller aus dem Prüfkern). */
export const vielleichtBereinigt = (d: Datei): boolean => /\.pdf$/i.test(d.name) && (eigenerEintrag(d) || [d.innen?.programm, d.innen?.erzeuger].some((x) => ERSTELLER.some((n) => x?.startsWith(n))));
/** Saubere Kopie (dieselbe Datei, wenn nichts zu tun ist); `unsicher`: es könnte noch etwas darin stecken. Warnt selbst nicht – auch der Abgleich mit der
 *  Akte rechnet damit, ohne dass etwas hinausgeht. */
export async function saubereKopie(d: Eintrag, b: Blob): Promise<{ blob: Blob; unsicher: boolean }> {
  if (!/\.pdf$/i.test(d.name) && b.type !== "application/pdf") return { blob: b, unsicher: false };
  try {
    const lib = await pdfLibLaden(), rein = (window as unknown as { WFPPdfRein: { bytes: (b: Uint8Array, l: unknown, o: { gepackt: boolean }) => Promise<{ bytes: Uint8Array; geaendert: boolean; grund?: string }> } }).WFPPdfRein;
    const roh = new Uint8Array(await b.arrayBuffer()); if (!eigenerEintrag(d) && !(await vonUnserenApps(roh, lib as unknown as Laden))) return { blob: b, unsicher: false };
    const r = await rein.bytes(roh, lib, { gepackt: true });
    return { blob: r.geaendert ? new Blob([r.bytes as BlobPart], { type: "application/pdf" }) : b, unsicher: UNSICHER.includes(r.grund || "") };
  } catch (e) { console.warn("PDF aufräumen", e); return { blob: b, unsicher: true }; }
}
/** Für draußen: die saubere Kopie. Geht das Aufräumen nicht, geht die Datei trotzdem mit – und die Warnung erscheint. */
export async function fuerDraussen(d: Eintrag, b: Blob): Promise<Blob> { const r = await saubereKopie(d, b); if (r.unsicher) pdfWarnen(); return r.blob; }
