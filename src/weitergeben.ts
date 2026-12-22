/** 0.4.52 (Datenschutz, HS5 22.12.2026): PDFs, die der Organizer früher selbst geschrieben hat (getrennte Briefe, Zusammengeführtes, „– bearbeitet“), können noch
 *  Weggelassenes tragen. Gespeichert bleiben sie, wie sie sind; auf dem Weg nach draußen (Übergabe an die Akten, Teilen, Öffnen im Browser) geht eine saubere
 *  Kopie. Fremde Originale gehen immer Byte für Byte hinaus. */
import type { Datei } from "../lib/typen.ts";
import { arbeitEintrag } from "./arbeit-ablage.ts";
import { pdfLibLaden } from "./stapel-anschluss.tsx";
import { TEIL_ORDNER } from "./stapel-namen.ts";
import { pdfWarnen } from "./pdf-warnung.tsx";

type Eintrag = Pick<Datei, "pfad" | "name" | "herkunft" | "fassungVon">;
/** Hat der Organizer diese PDF geschrieben? (Briefe vor 0.4.48 tragen keine Herkunft – dann Ablage oder Name.) */
export const selbstGeschrieben = (d: Eintrag): boolean => !!d.herkunft || !!d.fassungVon || !!arbeitEintrag(d.pfad) || d.pfad.startsWith(`${TEIL_ORDNER}/`)
  || /( – Brief \d+ von \d+| – zusammengeführt( \(\d+\))?)\.pdf$|^Zusammengeführt – \d+ Seiten? /i.test(d.pfad.split("/").pop() || "");

/** Bytes für draußen: dieselben, wenn nichts zu tun ist. Geht das Aufräumen nicht, geht die Datei trotzdem mit – und die Warnung erscheint. */
export async function fuerDraussen(d: Eintrag, b: Blob): Promise<Blob> {
  if (!/\.pdf$/i.test(d.name) && b.type !== "application/pdf" || !selbstGeschrieben(d)) return b;
  try {
    const lib = await pdfLibLaden(), rein = (window as unknown as { WFPPdfRein: { bytes: (b: Uint8Array, l: unknown, o: { gepackt: boolean }) => Promise<{ bytes: Uint8Array; geaendert: boolean }> } }).WFPPdfRein;
    const r = await rein.bytes(new Uint8Array(await b.arrayBuffer()), lib, { gepackt: true });
    return r.geaendert ? new Blob([r.bytes as BlobPart], { type: "application/pdf" }) : b;
  } catch (e) { console.warn("PDF aufräumen", e); pdfWarnen(); return b; }
}
