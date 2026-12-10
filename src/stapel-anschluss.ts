// Anschluss des Datei-Organizers an das gemeinsame Stapel-Werkzeug (stapel-werkzeug/, byte-gleich auch in Familienakte und Privater Akte).
// Hier – und nur hier – steht, was den Organizer ausmacht: Name, Speicher, Trennblatt, pdf.js, pdf-lib, Texterkennung, Android-Dienst.
import { anschlussSetzen, anschlussDa } from "../stapel-werkzeug/anschluss.ts";
import type { PdfJs, PdfLib } from "../stapel-werkzeug/kern/stapel.ts";
import { pdfJsLaden } from "./pdf.ts";
import { ocrZeilen } from "./vendor.ts";
import { dienstEnde, dienstStand, dienstStart } from "./hintergrund-dienst.ts";
import { rahmen } from "./rahmen.ts";

export const TRENNBLATT_PDF = "trennblatt-datei-organizer.pdf";
let pdfLib: Promise<PdfLib> | null = null;
/** pdf-lib (byte-gleich aus der Familienakte, src/public/vendor/pdf-lib/) erst beim ersten Gebrauch laden. */
export function pdfLibLaden(): Promise<PdfLib> {
  if (!pdfLib) pdfLib = new Promise<PdfLib>((ok, nein) => {
    const w = window as unknown as { PDFLib?: PdfLib }; if (w.PDFLib) { ok(w.PDFLib); return; }
    const s = document.createElement("script"); s.src = new URL("vendor/pdf-lib/pdf-lib.min.js", document.baseURI).href;
    s.onload = () => (w.PDFLib ? ok(w.PDFLib) : nein(new Error("pdf-lib nicht geladen"))); s.onerror = () => { pdfLib = null; nein(new Error("pdf-lib nicht geladen")); };
    document.head.appendChild(s);
  });
  return pdfLib;
}
const DIENST = "stapel";
export function stapelAnschliessen() {
  if (anschlussDa()) return;
  anschlussSetzen({
    marke: "Datei-Organizer", speicher: "DateiOrganizer",
    trennblatt: { adresse: TRENNBLATT_PDF, dateiname: "Trennblatt Datei-Organizer.pdf" },
    pdfjs: () => pdfJsLaden() as unknown as Promise<PdfJs>,
    pdfLib: pdfLibLaden,
    // Im Rahmen: Texterkennung der Hülle, wenn sie eine anbietet; sonst die eigene (Lesekern).
    ocr: async (c) => { const h = rahmen()?.ocr; const z = h ? await h(c) : await ocrZeilen(c); return z.map((x) => ({ text: x.text, y: x.y, x: x.x, w: x.w, h: x.h, ...(x.unsicher ? { unsicher: x.unsicher } : {}) })); },
    dienst: { start: (t) => dienstStart(DIENST, "Stapel trennen", t), stand: (t, i, n) => dienstStand(DIENST, t, i, n), ende: () => dienstEnde(DIENST) },
    fortschritt: (f) => rahmen()?.fortschritt?.(f),
    seiteGelesen: () => { const z = globalThis as { __stapelSeitenGelesen?: number }; z.__stapelSeitenGelesen = (z.__stapelSeitenGelesen || 0) + 1; }, // für die Probe
  });
}
