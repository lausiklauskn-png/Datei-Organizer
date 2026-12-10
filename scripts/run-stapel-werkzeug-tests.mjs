// Probe Kern des gemeinsamen Stapel-Werkzeugs (stapel-werkzeug/kern, ohne Browser): Zusammenführen und Zerlegen mit erfundenen PDFs.
//   node scripts/run-stapel-werkzeug-tests.mjs               → grün
//   node scripts/run-stapel-werkzeug-tests.mjs --gegenprobe  → Zusammenführen ohne Umsortieren (alte Reihenfolge) – muss ROT werden (exit 0, wenn rot)
import { readFileSync } from "node:fs";
import { zusammenfuehren } from "../stapel-werkzeug/kern/zusammen.ts";
import { stapelZerlegen, lesbareKopie } from "../stapel-werkzeug/kern/stapel.ts";

const gegenprobe = process.argv.includes("--gegenprobe");
const welt = {}; new Function("exports", "module", "define", "self", readFileSync("src/public/vendor/pdf-lib/pdf-lib.min.js", "utf8")).call(welt, undefined, undefined, undefined, welt);
const PDFLib = welt.PDFLib; if (!PDFLib) { console.error("pdf-lib nicht geladen"); process.exit(1); }
const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
pdfjs.GlobalWorkerOptions.workerSrc = new URL("../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url).href;

let gruen = 0, rot = 0;
const soll = (name, bed, mehr = "") => { if (bed) { gruen++; console.log(`🟢 ${name}`); } else { rot++; console.log(`🔴 ${name}${mehr ? ` – ${mehr}` : ""}`); } };
async function pdf(name, seiten) {
  const d = await PDFLib.PDFDocument.create(); const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  for (const s of seiten) { const p = d.addPage([595, 842]); p.drawText(`${name} ${s}`, { x: 60, y: 760, size: 18, font: f }); }
  return d.save();
}
async function texte(bytes) {
  const d = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, verbosity: 0 }).promise; const out = [];
  for (let i = 1; i <= d.numPages; i++) out.push((await (await d.getPage(i)).getTextContent()).items.map((x) => x.str).join(" ").trim());
  const info = await d.getMetadata().catch(() => ({ info: {} })); await d.destroy(); return { seiten: out, info: info.info || {} };
}

// Drei erfundene PDFs (je zwei Seiten): Mietvertrag Wiesengrund, Stromrechnung Nordheim, Arztbrief Lindenhof.
const Q = { A: await pdf("Mietvertrag-Wiesengrund", ["Seite-1", "Seite-2"]), B: await pdf("Stromrechnung-Nordheim", ["Seite-1", "Seite-2"]), C: await pdf("Arztbrief-Lindenhof", ["Seite-1", "Seite-2"]) };
// Kasten: zwei Seiten nach rechts (B#2, A#1), dann C#1 dazu; C#1 nach oben geschoben, dann A#1 entfernt → Ergebnis: C#1, B#2.
let kasten = [{ quelle: "B", seite: 1 }, { quelle: "A", seite: 0 }];
kasten.push({ quelle: "C", seite: 0 });
const umsortiert = gegenprobe ? kasten : [kasten[2], kasten[0], kasten[1]];
const ohneA = umsortiert.filter((s) => !(s.quelle === "A" && s.seite === 0));
const ergebnis = await zusammenfuehren(Q, gegenprobe ? kasten : ohneA, PDFLib, "Probe-App");
const t = await texte(ergebnis);
soll("Zusammengeführt: genau diese Seiten in dieser Reihenfolge (Arztbrief S. 1, Stromrechnung S. 2)", t.seiten.length === 2 && t.seiten[0] === "Arztbrief-Lindenhof Seite-1" && t.seiten[1] === "Stromrechnung-Nordheim Seite-2", JSON.stringify(t.seiten));
soll("Zusammengeführt: Erzeuger aus dem Anschluss (marke), kein fester Name", t.info.Producer === "Probe-App" && /Probe-App/.test(t.info.Creator || ""), JSON.stringify(t.info));
const q2 = await texte(Q.B);
soll("Quellen bleiben unverändert", q2.seiten.length === 2 && q2.seiten[1] === "Stromrechnung-Nordheim Seite-2");
let wirft = false; try { await zusammenfuehren(Q, [{ quelle: "A", seite: 5 }], PDFLib); } catch { wirft = true; }
soll("Seite, die es nicht gibt → Fehler statt leerer Seite", wirft);
// Zerlegen (Trennen) mit marke und Drehung
const teile = await stapelZerlegen(new Uint8Array(await pdf("Stapel", ["1", "2", "3"])), [[0, 1], [2]], PDFLib, { 2: 90 }, "Probe-App");
const t1 = await texte(teile[0]), t2 = await texte(teile[1]);
soll("Zerlegen: zwei Teile mit den richtigen Seiten, Erzeuger aus marke", t1.seiten.join("|") === "Stapel 1|Stapel 2" && t2.seiten.join("|") === "Stapel 3" && t1.info.Producer === "Probe-App", `${t1.seiten} / ${t2.seiten} / ${t1.info.Producer}`);
const ohneMarke = await texte((await stapelZerlegen(new Uint8Array(Q.A), [[0]], PDFLib))[0]);
soll("Zerlegen ohne marke: kein App-Name als Erzeuger", !/Familienakte|Organizer|Akte/.test(ohneMarke.info.Producer || ""), String(ohneMarke.info.Producer));
const kopie = await texte(await lesbareKopie(new Uint8Array(Q.A), { titel: "Mietvertrag", marke: "Probe-App" }, [], PDFLib));
soll("Lesbare Kopie: Erzeuger aus marke", kopie.info.Producer === "Probe-App" && kopie.info.Title === "Mietvertrag", JSON.stringify(kopie.info));

console.log(`Stapel-Werkzeug (Kern): ${gruen} grün, ${rot} rot${gegenprobe ? " (Gegenprobe)" : ""}`);
if (gegenprobe) { if (!rot) { console.error("✗ Gegenprobe blieb grün"); process.exit(1); } console.log(`🟢 Gegenprobe wie erwartet ROT (${rot})`); process.exit(0); }
process.exit(rot ? 1 : 0);
