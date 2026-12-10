/**
 * Zusammenführen (gemeinsames Stapel-Werkzeug): Seiten aus mehreren PDFs in einer gewählten Reihenfolge zu EINER PDF. Ohne Importe;
 * pdf-lib wird hineingegeben. Die Quellen bleiben unverändert.
 *
 *   zusammenfuehren(quellen, folge, pdfLib, marke?) → Uint8Array
 *     quellen: Schlüssel → Bytes einer PDF;  folge: [{ quelle, seite (0-basiert), drehung? }] in der Reihenfolge der neuen PDF
 */
type Seite = { getRotation: () => { angle: number }; setRotation: (d: unknown) => void };
type Dok = { copyPages: (von: Dok, idx: number[]) => Promise<Seite[]>; addPage: (s: Seite) => unknown; save: () => Promise<Uint8Array>; setProducer: (s: string) => void; setCreator: (s: string) => void; getPageCount: () => number };
export type ZusammenPdfLib = { PDFDocument: { create: () => Promise<Dok>; load: (b: Uint8Array, o?: unknown) => Promise<Dok> }; degrees?: (d: number) => unknown };
export type ZusammenSeite = { quelle: string; seite: number; drehung?: number };

export async function zusammenfuehren(quellen: Map<string, Uint8Array> | Record<string, Uint8Array>, folge: ZusammenSeite[], pdfLib: ZusammenPdfLib, marke = ""): Promise<Uint8Array> {
  if (!folge.length) throw new Error("Nichts zum Zusammenführen.");
  const holen = (k: string) => quellen instanceof Map ? quellen.get(k) : quellen[k];
  const P = pdfLib.PDFDocument; const ziel = await P.create();
  if (marke) { ziel.setProducer(marke); ziel.setCreator(`${marke} · zusammengeführt`); }
  const geladen = new Map<string, Dok>();
  for (const f of folge) {
    let q = geladen.get(f.quelle);
    if (!q) { const b = holen(f.quelle); if (!b) throw new Error(`Quelle fehlt: ${f.quelle}`); q = await P.load(b, { ignoreEncryption: true }); geladen.set(f.quelle, q); }
    if (f.seite < 0 || f.seite >= q.getPageCount()) throw new Error(`Seite ${f.seite + 1} gibt es in der Quelle nicht.`);
    const [s] = await ziel.copyPages(q, [f.seite]);
    const d = (((f.drehung || 0) % 360) + 360) % 360;
    if (d && pdfLib.degrees) s.setRotation(pdfLib.degrees((s.getRotation().angle + d) % 360));
    ziel.addPage(s);
  }
  return ziel.save();
}
