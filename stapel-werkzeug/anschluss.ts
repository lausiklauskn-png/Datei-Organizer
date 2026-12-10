/**
 * Anschluss des gemeinsamen Stapel-Werkzeugs an eine App. Alles, was eine App ausmacht (Name, Speicher, Dateinamen, Trennblatt, pdf.js,
 * pdf-lib, Texterkennung, Drucken, Hintergrund-Dienst), kommt von hier – im Ordner stapel-werkzeug/ steht kein App-Name.
 * Jede App ruft vor dem ersten Gebrauch einmal `anschlussSetzen({ … })` auf (in ihrem eigenen Code, nicht in diesem Ordner).
 */
import type { PdfJs, PdfLib, StapelSeite } from "./kern/stapel.ts";
import type { Zeile } from "./kern/erkennung.ts";

export type StapelAnschluss = {
  /** Name der App: PDF-Erzeuger und -Programm der fertigen Teile. */
  marke: string;
  /** Vorsilbe für den Gerätespeicher (IndexedDB-Namen), z. B. "DateiOrganizer". Je App eigen, nie ändern. */
  speicher: string;
  /** Trennblatt: Adresse der PDF (relativ zur Seite) und Dateiname beim Drucken. Der Inhalt (QR FA-TRENNBLATT-1) ist überall gleich. */
  trennblatt: { adresse: string; dateiname: string };
  pdfjs: () => Promise<PdfJs>;
  pdfLib: () => Promise<PdfLib>;
  /** Texterkennung einer gezeichneten Seite (Zeilen in %); fehlt sie, wird nur die Textebene gelesen. */
  ocr?: (c: HTMLCanvasElement) => Promise<Zeile[]>;
  /** Drucken einer Datei (Trennblatt). Fehlt es, öffnet das Werkzeug die PDF in einem neuen Fenster. */
  drucken?: (f: File) => void;
  /** Langes Lesen am Handy weiterlaufen lassen (Android-Dienst); optional. */
  dienst?: { start: (text: string) => Promise<unknown>; stand?: (text: string, seite: number, n: number) => Promise<unknown>; ende: () => Promise<unknown> };
  /** Fortschritt nach außen (z. B. an eine Hülle); null = fertig. */
  fortschritt?: (f: { text: string; wert?: number; max?: number } | null) => void;
  /** Jede fertig gelesene Seite (z. B. für eine Probe). */
  seiteGelesen?: (datei: string, i: number, s: StapelSeite) => void;
};

let jetzt: StapelAnschluss | null = null;
export function anschlussSetzen(a: StapelAnschluss) { jetzt = a; }
export function anschluss(): StapelAnschluss {
  if (!jetzt) throw new Error("Stapel-Werkzeug: kein Anschluss gesetzt (anschlussSetzen fehlt).");
  return jetzt;
}
export const anschlussDa = () => !!jetzt;
