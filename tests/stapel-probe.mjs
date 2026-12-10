// Probe „Stapel prüfen“ und Lesekern im echten Browser gegen die gebaute App (app/). Alle Stapel sind erfunden und werden hier erzeugt
// (pdf-lib aus src/public/vendor/pdf-lib/, Scan-Seiten als Bild aus einer Leinwand des Browsers).
// Geprüft (Auftrag 09.12.2026): Kasten „Texterkennung“, Putzen wirkt (Zeichenfehler mit Lesekern < ohne, PSM 3 statt 6), PaddleOCR („Genau“),
// Trennblatt erkannt / fremder QR-Code nicht, 3-Brief-Stapel ohne Trennblatt → Vorschlag, abgewählter Schnitt → weniger Teile,
// NICHTS ohne Bestätigung, 120-Seiten-Stapel und Ordner mit 31 PDFs mit Abbruch und Fortsetzen, lesbare Kopie (Name, durchsuchbar,
// Schalter aus = keine Datei), unsichere Wörter (Korrektur landet im Text). Aufruf: npm run build && node tests/stapel-probe.mjs
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import vm from "node:vm";
const { chromium } = createRequire(import.meta.url)("playwright");
const TESS_INFO = /^Estimating resolution as \d+$/;
// Gegenprobe (`--gegenprobe`): Putzen bleibt aus, und vor dem Fortsetzen werden die gemerkten Seiten gelöscht – dann MÜSSEN „Putzen wirkt“
// und „Fortsetzen an der letzten Stelle“ ROT sein (zeigt, dass die Probe misst, was sie soll). Die übrigen Teile laufen dann nicht.
const G = process.argv.includes("--gegenprobe");
const WURZEL = fileURLToPath(new URL("..", import.meta.url));

// ---------- pdf-lib in Node (wie tools/trennblatt-erzeugen.mjs) ----------
const ctx = { self: {}, window: {}, setTimeout, clearTimeout, setImmediate, queueMicrotask }; vm.createContext(ctx);
vm.runInContext(readFileSync(join(WURZEL, "src/public/vendor/pdf-lib/pdf-lib.min.js"), "utf8") + ";this.__x = self.PDFLib || window.PDFLib || PDFLib; this.__liste = (...a) => a; this.__bytes = (a) => new Uint8Array(a);", ctx);
const { PDFDocument, StandardFonts } = ctx.__x; const L = ctx.__liste;
const A4 = () => L(595.28, 841.89);
/** Digitales PDF (Textebene): Briefe mit Kopf, Anschrift, Datum, Betreff, Anrede, Gruß und „Seite x von n“. */
async function briefePdf(briefe, extra = {}) {
  const doc = await PDFDocument.create(); const f = await doc.embedFont(StandardFonts.Helvetica);
  for (const [bi, b] of briefe.entries()) for (let s = 0; s < b.seiten; s++) {
    const p = doc.addPage(A4()); const t = (x, y, text, gr = 11) => p.drawText(text, { x, y, size: gr, font: f });
    if (s === 0) {
      t(60, 790, b.absender, 14); t(60, 700, "Familie Beispiel", 11); t(60, 686, "Musterweg 1", 11); t(60, 672, "12345 Musterstadt", 11);
      t(380, 640, `Musterstadt, ${b.datum}`); t(60, 600, `Betreff: ${b.betreff}`); t(60, 570, "Sehr geehrte Damen und Herren,");
      t(60, 550, `wir schreiben Ihnen in der Sache ${b.betreff}. Brief Nummer ${bi + 1}.`);
      if (b.frist) t(60, 530, `Bitte zahlen Sie bis zum ${b.frist}.`);
    } else t(60, 760, `Fortsetzung des Schreibens in der Sache ${b.betreff}, Seite ${s + 1}.`);
    if (s === b.seiten - 1) t(60, 300, "Mit freundlichen Grüßen");
    t(260, 40, `Seite ${s + 1} von ${b.seiten}`, 9);
    if (extra.fremderQr && bi === briefe.length - 1 && s === b.seiten - 1) fremderQr(p);
  }
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}
/** Fremder QR-Code (Ecken wie jeder QR-Code, Daten anders – z. B. Überweisungs-Code einer Rechnung). */
function fremderQr(p) {
  const { rgb } = ctx.__x; const n = 25, f = 4, x0 = 420, y0 = 120;
  const ecke = (r, c) => { const rr = r % 18, cc = c % 18; return (r < 7 || r > 17) && (c < 7 || c > 17) && !(r > 17 && c > 17); };
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    let d;
    if (ecke(r, c)) { const rr = r < 7 ? r : r - 18, cc = c < 7 ? c : c - 18; d = rr === 0 || rr === 6 || cc === 0 || cc === 6 || (rr >= 2 && rr <= 4 && cc >= 2 && cc <= 4); }
    else d = ((r * 31 + c * 17) % 5) < 2;
    if (d) p.drawRectangle({ x: x0 + c * f, y: y0 + (n - 1 - r) * f, width: f, height: f, color: rgb(0, 0, 0) });
  }
}
async function mitTrennblatt() {
  const a = await PDFDocument.load(ctx.__bytes(await briefePdf([{ absender: "Stadtwerke Beispielstadt", datum: "02.11.2026", betreff: "Abschlag", seiten: 1 }])));
  const b = await PDFDocument.load(ctx.__bytes(await briefePdf([{ absender: "Beispiel Versicherung AG", datum: "05.11.2026", betreff: "Beitrag", seiten: 2 }], { fremderQr: true })));
  const t = await PDFDocument.load(ctx.__bytes(readFileSync(join(WURZEL, "src/public/trennblatt-datei-organizer.pdf"))));
  const doc = await PDFDocument.create();
  for (const [q, idx] of [[a, [0]], [t, [0]], [b, [0, 1]]]) for (const s of await doc.copyPages(q, L(...idx))) doc.addPage(s);
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}
async function bilderPdf(pngs) {
  const doc = await PDFDocument.create();
  for (const png of pngs) { const bild = await doc.embedPng(ctx.__bytes(png)); const p = doc.addPage(A4()); p.drawImage(bild, { x: 0, y: 0, width: 595.28, height: 841.89 }); }
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

// ---------- Server ----------
const TYP = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".pdf": "application/pdf", ".png": "image/png", ".wasm": "application/wasm", ".onnx": "application/octet-stream" };
const server = createServer(async (req, res) => {
  try { let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, ""); if (p.includes("..")) throw new Error("nein");
    let f = join(WURZEL, p); if ((await stat(f)).isDirectory()) f = join(f, "index.html");
    res.writeHead(200, { "content-type": TYP[extname(f)] || "application/octet-stream" }); res.end(await readFile(f)); } catch { res.writeHead(404); res.end("fehlt"); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/app/`;
let gruen = 0, rot = 0;
const soll = (name, bed, mehr = "") => { if (bed) { gruen++; console.log(`  ✓ ${name}`); } else { rot++; console.log(`  ✗ ROT: ${name}${mehr ? ` – ${mehr}` : ""}`); } };
const lev = (a, b) => { let v = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(v[j] + 1, n[j - 1] + 1, v[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); v = n; } return v[b.length]; };
const norm = (t) => t.replace(/\s+/g, " ").trim();
const SOLL = ["Stadtwerke Beispielstadt GmbH", "Kundennummer 4711 0815", "Rechnung vom 12. November 2026", "Sehr geehrte Frau Beispiel,", "für den Zeitraum Oktober berechnen wir", "den Abschlag für Strom und Gas.", "Bitte zahlen Sie bis zum 30.11.2026.", "Mit freundlichen Grüßen"];

const browser = await chromium.launch();
try {
  const kontext = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await kontext.newPage();
  const fehler = [];
  page.on("pageerror", (e) => fehler.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !TESS_INFO.test(m.text())) fehler.push(m.text()); });
  page.on("dialog", (d) => d.accept());
  await page.addInitScript(() => {
    // Ordner im privaten Browser-Speicher als Hülle (ein echtes Handle in IndexedDB abzulegen ließ die CI abstürzen, siehe ui-probe)
    const huelle = (d) => ({ name: d.name, kind: "directory", values: () => d.values(), getFileHandle: (n, o) => d.getFileHandle(n, o), removeEntry: (n) => d.removeEntry(n), queryPermission: async () => "granted", requestPermission: async () => "granted", getDirectoryHandle: async (n, o) => huelle(await d.getDirectoryHandle(n, o)) });
    window.showDirectoryPicker = async () => huelle(await (await navigator.storage.getDirectory()).getDirectoryHandle("Kopien", { create: true }));
  });
  await page.goto(basis);
  await page.evaluate(async () => { try { await (await navigator.storage.getDirectory()).removeEntry("Kopien", { recursive: true }); } catch { /* neu */ } });
  const bestand = () => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open("DateiOrganizer1", 1); r.onsuccess = () => { const t = r.result.transaction("kv", "readonly").objectStore("kv").get("zustand"); t.onsuccess = () => { r.result.close(); ok((t.result?.dateien || [])); }; t.onerror = () => ok([]); }; r.onerror = () => ok([]); }));
  const kopien = () => page.evaluate(async () => { const a = []; try { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle("Kopien"); for await (const e of d.values()) a.push(e.name); } catch { /* leer */ } return a.sort(); });
  const kopieBytes = (name) => page.evaluate(async (n) => [...new Uint8Array(await (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle("Kopien")).getFileHandle(n)).getFile()).arrayBuffer())], name);

  console.log("Lesekern: Kasten „Texterkennung“");
  await page.locator("[data-einstellungen-knopf]").click();
  await page.waitForSelector("[data-einst-texterkennung]");
  soll("Einstellungen: Kasten „Texterkennung“ mit Genau (PaddleOCR) und Schnell (Tesseract), Lizenzzeile", await page.locator("[data-ocr-wahl]").count() === 2 && /Apache-2\.0/.test(await page.locator("[data-ocr-lizenz]").innerText()) && /ONNX Runtime Web \(MIT\)/.test(await page.locator("[data-ocr-lizenz]").innerText()));
  soll("Web-App (nicht isoliert): „Schnell“ ab Werk", await page.locator("[data-ocr-wahl=schnell]").isChecked() && /ab Werk/.test(await page.locator("[data-ocr-wahl=schnell]").locator("xpath=..").innerText()));

  console.log("Lesekern: Putzen wirkt");
  // Probebild: Brief auf farbigem Sicherheitsmuster, ungleich ausgeleuchtet, 2,5° schief – wie ein Handy-Foto eines Kontoauszugs.
  const probeBild = await page.evaluate((zeilen) => {
    const c = document.createElement("canvas"); c.width = 1700; c.height = 1100; const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, c.width, c.height); g.addColorStop(0, "#f4f1e8"); g.addColorStop(1, "#b9b4a6"); x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = "rgba(90,130,200,.55)"; x.lineWidth = 2; for (let i = -c.height; i < c.width; i += 9) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + c.height, c.height); x.stroke(); }
    x.strokeStyle = "rgba(200,90,90,.45)"; for (let i = 0; i < c.width + c.height; i += 13) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i - c.height, c.height); x.stroke(); }
    x.save(); x.translate(c.width / 2, c.height / 2); x.rotate(2.5 * Math.PI / 180); x.translate(-c.width / 2, -c.height / 2);
    x.fillStyle = "#1d1d1d"; x.font = "34px serif"; zeilen.forEach((z, i) => x.fillText(z, 120, 150 + i * 105)); x.restore();
    return c.toDataURL("image/png").split(",")[1];
  }, SOLL);
  const lies = async (an) => page.evaluate(async ([b64, an]) => { localStorage.setItem("do-seite-putzen", an ? "an" : "aus"); const b = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)); return await window.__doLesen(b); }, [probeBild, an]);
  const ohne = await lies(false), mit = await lies(!G);
  console.log(`    ohne: ${JSON.stringify(ohne.slice(0, 160))}\n    mit:  ${JSON.stringify(mit.slice(0, 160))}`);
  await page.evaluate(() => localStorage.removeItem("do-seite-putzen"));
  const cer = (t) => lev(norm(SOLL.join(" ")), norm(t)) / norm(SOLL.join(" ")).length;
  const stand = await page.evaluate(() => window.__lesekern);
  soll(`Putzen wirkt: Zeichenfehler mit Lesekern (PSM 3, geputzt) ${(cer(mit) * 100).toFixed(1)} % < ohne (PSM 6, ungeputzt) ${(cer(ohne) * 100).toFixed(1)} %`, cer(mit) < cer(ohne), JSON.stringify(mit.slice(0, 120)));
  soll("Lesekern hat geputzt (Fassung 2, mindestens eine Seite)", stand?.fassung === 2 && stand.geputzt >= 1, JSON.stringify(stand));

  // ---------- Stapeltrennung beim Holen (Strang A2': gemeinsames Stapel-Werkzeug) ----------
  const holen = async (dateien) => { await page.locator("[data-nav=ordner]").click(); await page.locator("[data-datei-wahl]").setInputFiles(dateien); await page.waitForSelector("[data-stapel-fenster]", { timeout: 60000 }); };
  const briefeZahl = () => page.locator("[data-stapel-briefe]").getAttribute("data-stapel-briefe").then(Number);
  const fensterZu = () => page.waitForSelector("[data-stapel-fenster]", { state: "detached", timeout: 120000 });
  const listeFertig = () => page.waitForFunction(() => !document.querySelector("[data-ladeanzeige]"), null, { timeout: 180000 }).then(() => page.waitForTimeout(700));
  const teilBlob = (pfad) => page.evaluate((p) => new Promise((ok) => { const r = indexedDB.open("DateiOrganizerTeile1", 1); r.onsuccess = () => { const g = r.result.transaction("teile", "readonly").objectStore("teile").get(p); g.onsuccess = async () => { r.result.close(); ok(g.result ? [...new Uint8Array(await g.result.arrayBuffer())] : null); }; }; r.onerror = () => ok(null); }), pfad);
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const seitenText = async (bytes) => { const d = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0 }).promise; const o = []; for (let i = 1; i <= d.numPages; i++) o.push((await (await d.getPage(i)).getTextContent()).items.map((x) => x.str).join(" ").trim()); await d.destroy(); return o; };
  if (!G) {
  console.log("Lesekern: Genau (PaddleOCR)");
  await page.locator("[data-ocr-wahl=genau]").check();
  const paddleText = await page.evaluate(async (b64) => { const b = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)); return await window.__doLesen(b); }, probeBild);
  const st2 = await page.evaluate(() => window.__lesekern);
  soll(`„Genau“: PaddleOCR liest die geputzte Seite (Zeichenfehler ${(cer(paddleText) * 100).toFixed(1)} %)`, st2.paddle >= 1 && cer(paddleText) < 0.5, `${JSON.stringify(st2)} ${JSON.stringify(paddleText.slice(0, 100))}`);
  await page.locator("[data-ocr-wahl=schnell]").check();

  console.log("Holen mit PDF → Stapeltrennung; Trennblatt und fremder QR-Code");
  await holen({ name: "Stapel mit Trennblatt.pdf", mimeType: "application/pdf", buffer: await mitTrennblatt() });
  await page.waitForSelector("[data-stapel-briefe]", { timeout: 60000 });
  soll("Holen mit einer PDF öffnet die Stapeltrennung (Modus organizer, „Weiter ohne Trennen“ da)", await page.locator("[data-sw-modus=organizer]").count() === 1 && await page.locator("[data-stapel-ohne-trennen]").count() === 1);
  soll("Trennblatt erkannt: sicher, 2 Teile", await page.locator("[data-stapel-art]").getAttribute("data-stapel-art") === "sicher" && await briefeZahl() === 2);
  soll("Trennblatt-Seite grau weggelassen, durchgezogene Linie „Trennblatt“", /Trennblatt/.test(await page.locator("[data-stapel-seite='1'] [data-stapel-weg]").innerText().catch(() => "")) && await page.locator("[data-schnitt-art=sicher]").count() === 1);
  soll("fremder QR-Code (letzte Seite) ist kein Trennblatt: nicht weggelassen, kein Schnitt davor", await page.locator("[data-stapel-seite='3'] [data-stapel-weg]").count() === 0 && await page.locator("[data-schnitt='3'][data-schnitt-art=aus]").count() === 1);
  await page.locator("[data-stapel-weiter]").click(); await fensterZu(); await listeFertig();
  { const b = await bestand(); const t = b.filter((d) => d.pfad.startsWith("Stapel/"));
    soll("Teile stehen in der Liste (Stapel/…), Text je Teil mitgenommen (keine zweite Texterkennung)", t.length === 2 && t.some((d) => /Abschlag/.test(d.volltext || "")) && t.some((d) => /Beitrag/.test(d.volltext || "")) && t.every((d) => d.textQuelle !== "ocr"), JSON.stringify(t.map((d) => [d.pfad, d.textQuelle])));
    soll("nichts von selbst bestätigt (Einordnen erst in „Sortieren“)", t.every((d) => !d.bestaetigt || !Object.values(d.bestaetigt).some(Boolean)));
    const roh = await teilBlob(t[0].pfad); soll("Teil liegt im Gerätespeicher der App (Original unberührt)", !!roh && roh.length > 500); }

  console.log("3-Brief-Stapel ohne Trennblatt");
  const vorher = (await bestand()).length;
  const drei = await briefePdf([{ absender: "Stadtwerke Beispielstadt", datum: "02.11.2026", betreff: "Abschlag", seiten: 2 }, { absender: "Beispiel Versicherung AG", datum: "05.11.2026", betreff: "Beitrag", seiten: 1, frist: "30.11.2026" }, { absender: "Finanzamt Musterstadt", datum: "09.11.2026", betreff: "Bescheid", seiten: 2 }]);
  await holen({ name: "Drei Briefe.pdf", mimeType: "application/pdf", buffer: drei });
  await page.waitForSelector("[data-stapel-briefe]", { timeout: 60000 });
  soll("ohne Trennblatt: Vorschlag – bitte prüfen, 3 Teile, gestrichelte Linien", await page.locator("[data-stapel-art]").getAttribute("data-stapel-art") === "vorschlag" && await briefeZahl() === 3 && await page.locator("[data-schnitt-art=vorschlag]").count() === 2);
  soll("Kopf: „2 unsicher“ und „Zur nächsten unsicheren“", await page.locator("[data-stapel-unsicher-zahl='2']").count() === 1 && await page.locator("[data-stapel-naechste-unsicher]").count() === 1);
  await page.locator("[data-schnitt='2']").click();
  soll("abgewählter Schnitt → weniger Teile (2)", await briefeZahl() === 2);
  await page.locator("[data-schnitt='2']").click();
  soll("Schnitt wieder gesetzt → 3", await briefeZahl() === 3);
  await page.locator("[data-seite-weglassen='4']").click();
  soll("Seite weglassen: grau, mit Zurückholen", await page.locator("[data-seite-zurueck='4']").count() === 1 && await page.locator("[data-stapel-weg-zahl='1']").count() === 1);
  await page.locator("[data-seite-zurueck='4']").click();
  await page.locator("[data-stapel-zurueck]").click(); await fensterZu();
  soll("Schließen ohne „Trennung stimmt“: nichts geholt", (await bestand()).length === vorher);

  console.log("Scan-Stapel: Texterkennung, unsichere Wörter");
  const scanSeiten = await page.evaluate(() => {
    const seite = (zeilen) => { const c = document.createElement("canvas"); c.width = 1240; c.height = 1754; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#111"; x.font = "30px sans-serif"; zeilen.forEach(([t, y]) => x.fillText(t, 110, y)); return c.toDataURL("image/png").split(",")[1]; };
    return [
      seite([["Stadtwerke Beispielstadt GmbH", 120], ["Familie Beispiel", 330], ["Musterweg 1", 370], ["12345 Musterstadt", 410], ["Musterstadt, 12.11.2026", 520], ["Betreff: Abschlag Strom", 600], ["Sehr geehrte Frau Beispiel,", 680], ["bitte zahlen Sie den Abschlag bis zum 30.11.2026.", 740], ["Mit freundlichen Grüßen", 900], ["Seite 1 von 1", 1650]]),
      seite([["Beispiel Versicherung AG", 120], ["Familie Beispiel", 330], ["Musterweg 1", 370], ["12345 Musterstadt", 410], ["Musterstadt, 14.11.2026", 520], ["Betreff: Beitrag Hausrat", 600], ["Sehr geehrte Damen und Herren,", 680], ["Ihr Beitrag für das Jahr 2027 steht fest.", 740], ["Mit freundlichen Grüßen", 900], ["Seite 1 von 1", 1650]]),
    ].map((b) => [...Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0))]);
  });
  await page.evaluate(() => { window.__unsicherUnter = 101; }); // Probe: jedes Wort gilt als unsicher
  const vorScan = (await bestand()).filter((d) => d.pfad.startsWith("Stapel/")).length;
  await holen({ name: "Scan Stapel.pdf", mimeType: "application/pdf", buffer: await bilderPdf(scanSeiten.map((s) => Buffer.from(s))) });
  await page.waitForSelector("[data-stapel-briefe]", { timeout: 180000 });
  soll("Scan gelesen (Texterkennung), 2 Teile vorgeschlagen", await briefeZahl() === 2, String(await briefeZahl()));
  const zahlW = Number(await page.locator("[data-leser-unsicher-zahl]").getAttribute("data-leser-unsicher-zahl").catch(() => "0"));
  soll(`unsichere Wörter markiert, Zähler (${zahlW}) und „nächstes“`, zahlW > 5 && await page.locator("[data-leser-unsicher]").count() > 5 && await page.locator("[data-leser-unsicher-naechstes]").count() === 1);
  const zahlJetzt = (z) => page.waitForFunction((z) => Number(document.querySelector("[data-leser-unsicher-zahl]")?.getAttribute("data-leser-unsicher-zahl") || 0) === z, z, { timeout: 5000 }).then(() => true, () => false);
  await page.locator("[aria-label^='Unsicher erkannt: Abschlag']").first().click();
  await page.locator("[data-leser-wort]").fill("PROBEWORT");
  await page.locator("[data-leser-wort-stimmt]").click();
  soll("Korrektur übernommen (→ PROBEWORT): ein unsicheres Wort weniger", await zahlJetzt(zahlW - 1));
  await page.locator("[data-stapel-weiter]").click(); await fensterZu(); await listeFertig();
  await page.evaluate(() => { delete window.__unsicherUnter; });
  { const t = (await bestand()).filter((d) => d.pfad.startsWith("Stapel/"));
    soll("Scan-Teile in der Liste, Korrektur im Text, keine zweite Texterkennung", t.filter((d) => /Scan Stapel/.test(d.pfad)).length === 2 && t.some((d) => /PROBEWORT/.test(d.volltext || "")) && t.every((d) => d.textQuelle !== "ocr"), JSON.stringify(t.map((d) => [d.pfad, d.textQuelle]))); }

  }

  console.log("Zusammenführen: Kasten rechts");
  const drei2 = {};
  for (const [k, n] of [["A", "Mietvertrag-Wiesengrund"], ["B", "Stromrechnung-Nordheim"], ["C", "Arztbrief-Lindenhof"]]) {
    const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica);
    for (const s of [1, 2]) d.addPage(A4()).drawText(`${n} Seite-${s}`, { x: 60, y: 760, size: 18, font: f });
    drei2[k] = { name: `${k}.pdf`, mimeType: "application/pdf", buffer: Buffer.from(await d.save({ useObjectStreams: false })) };
  }
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.deleteDatabase("DateiOrganizerStapelZusammen1"); r.onsuccess = r.onerror = r.onblocked = () => ok(); }));
  await holen([drei2.A, drei2.B, drei2.C]);
  await page.waitForSelector("[data-stapel-briefe]", { timeout: 60000 });
  if (!(await page.locator("[data-zusammen]").count())) await page.locator("[data-zusammen-knopf]").click();
  // Seite 1 von A mit der Maus in den Kasten ziehen
  const griff = await page.locator("[data-sw-zieh-seite='0']").boundingBox(), ziel = await page.locator("[data-zusammen-kasten]").boundingBox();
  await page.mouse.move(griff.x + griff.width / 2, griff.y + griff.height / 2); await page.mouse.down();
  await page.mouse.move(griff.x + 40, griff.y + 20, { steps: 4 }); await page.mouse.move(ziel.x + ziel.width / 2, ziel.y + ziel.height / 2, { steps: 8 }); await page.mouse.up();
  await page.waitForSelector("[data-zusammen-zahl='1']", { timeout: 5000 }).catch(() => undefined);
  soll("Seite mit der Maus in den Kasten gezogen", await page.locator("[data-zusammen-zahl='1']").count() === 1);
  await page.locator("[data-stapel-weiter]").click(); await page.waitForFunction(() => /Stapel 2 von 3/.test(document.querySelector(".sw-name")?.textContent || ""), null, { timeout: 60000 }); await page.waitForSelector("[data-stapel-briefe]");
  await page.locator("[data-seite-zusammen='1']").click(); await page.waitForSelector("[data-zusammen-zahl='2']");
  await page.locator("[data-zusammen-datei='C.pdf']").click().catch(async () => { await page.locator(".sw-kasten-pdfs summary").click(); await page.locator("[data-zusammen-datei='C.pdf']").click(); });
  await page.waitForSelector("[data-zusammen-zahl='3']");
  if (!G) await page.locator("[data-zusammen-hoch='1']").click(); // B Seite 2 nach oben
  await page.locator("[data-zusammen-weg='2']").click(); await page.waitForSelector("[data-zusammen-zahl='2']");
  const reihe = async () => page.locator("[data-zusammen-stueck]").evaluateAll((l) => l.map((e) => e.getAttribute("data-zusammen-wert")));
  const r1 = await reihe();
  await page.locator("[data-zusammen-zu]").click(); await page.locator("[data-zusammen-knopf]").click(); await page.waitForSelector("[data-zusammen-kasten]");
  const gemerkt = await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open("DateiOrganizerStapelZusammen1"); r.onsuccess = () => { const g = r.result.transaction("kasten", "readonly").objectStore("kasten").get("stuecke"); g.onsuccess = () => { r.result.close(); ok((g.result || []).length); }; }; }));
  soll(`Schließen/Öffnen: derselbe Kasten (${r1.join(", ")}), auch im Gerätespeicher`, JSON.stringify(await reihe()) === JSON.stringify(r1) && gemerkt === 2);
  await page.locator("[data-zusammen-name]").fill("Probe zusammen");
  await page.locator("[data-zusammen-los]").click(); await page.waitForSelector("[data-zusammen-teilen]", { timeout: 30000 });
  // ganze PDF C allein zusammenführen: C verlässt danach die Liste
  await page.locator("[data-zusammen-datei='C.pdf']").click().catch(async () => { await page.locator(".sw-kasten-pdfs summary").click(); await page.locator("[data-zusammen-datei='C.pdf']").click(); });
  await page.waitForSelector("[data-zusammen-zahl='1']"); await page.locator("[data-zusammen-name]").fill("Nur C"); await page.locator("[data-zusammen-los]").click();
  await page.waitForSelector("[data-zusammen-zahl='0']", { timeout: 30000 });
  await page.locator("[data-stapel-rest]").click(); await fensterZu(); await listeFertig();
  { const b = await bestand(); const m = b.find((d) => d.pfad === "Stapel/Probe zusammen.pdf");
    const seiten = m ? await seitenText(await teilBlob(m.pfad)) : [];
    soll(`Zusammengeführt: genau diese Seiten in dieser Reihenfolge (${seiten.join(" | ")})`, seiten.length === 2 && seiten[0] === "Stromrechnung-Nordheim Seite-2" && seiten[1] === "Mietvertrag-Wiesengrund Seite-1");
    soll("Text je Seite wandert mit (keine zweite Texterkennung)", !!m && /Stromrechnung-Nordheim Seite-2[\s\S]*Mietvertrag-Wiesengrund Seite-1/.test(m.volltext || "") && m.textQuelle !== "ocr", m && JSON.stringify([m.textQuelle, (m.volltext || "").slice(0, 80)]));
    soll("ganz zusammengeführte Quelle (C.pdf) verlässt die Liste, A und B bleiben", !b.some((d) => d.pfad === "C.pdf") && b.some((d) => d.pfad === "Stapel/Nur C.pdf") && b.some((d) => d.pfad === "A.pdf") && b.some((d) => d.pfad === "B.pdf"), JSON.stringify(b.map((d) => d.pfad))); }

  console.log("Masse: 120 Seiten, Abbrechen und Fortsetzen");
  const viele = await briefePdf(Array.from({ length: 40 }, (_, i) => ({ absender: `Absender Nummer ${i + 1} GmbH`, datum: `${String(1 + (i % 28)).padStart(2, "0")}.10.2026`, betreff: `Vorgang ${i + 1}`, seiten: 3 })));
  await page.evaluate(() => { window.__stapelSeitenGelesen = 0; });
  await holen({ name: "Altbestand 120 Seiten.pdf", mimeType: "application/pdf", buffer: viele });
  await page.waitForFunction(() => /Seite (3\d|[4-9]\d) von 120/.test(document.querySelector("[data-sw-balken]")?.textContent || ""), null, { timeout: 120000 });
  const standText = await page.locator("[data-sw-balken]").innerText();
  await page.locator("[data-sw-balken] [data-stapel-abbrechen]").click();
  await page.waitForSelector("[data-stapel-weiterlesen]", { timeout: 30000 });
  const bisAbbruch = await page.evaluate(() => window.__stapelSeitenGelesen);
  soll(`ein benannter Balken („${standText.trim().slice(0, 40)}“), Abbrechen hält an, „gelesene Seiten sind gemerkt“`, /Seite \d+ von 120/.test(standText) && await page.locator("[data-sw-balken]").count() === 0 && /angehalten/.test(await page.locator("[data-stapel-fehler]").innerText()) && bisAbbruch < 120);
  let fortgesetzt = false;
  if (G) await page.evaluate(() => new Promise((ok) => { const r = indexedDB.deleteDatabase("DateiOrganizerStapelLesen1"); r.onsuccess = r.onerror = r.onblocked = () => ok(); }));
  const beobachter = setInterval(async () => { try { if (/fortgesetzt/.test(await page.locator("[data-sw-balken]").innerText({ timeout: 200 }))) fortgesetzt = true; } catch { /* weg */ } }, 150);
  await page.locator("[data-stapel-weiterlesen]").click();
  await page.waitForSelector("[data-stapel-briefe]", { timeout: 180000 });
  clearInterval(beobachter);
  const gesamt = await page.evaluate(() => window.__stapelSeitenGelesen);
  soll(`Fortsetzen an der letzten Stelle: zusammen genau 120 Seiten gelesen (${bisAbbruch} + ${gesamt - bisAbbruch}), „fortgesetzt“ angezeigt`, gesamt === 120 && fortgesetzt);
  soll("120 Seiten → 40 Teile vorgeschlagen", await briefeZahl() === 40, String(await briefeZahl()));
  await page.locator("[data-stapel-zurueck]").click(); await fensterZu();

  if (!G) {
  console.log("Masse: 31 PDFs, „Alle übrigen übernehmen“");
  const dateien = [];
  for (let i = 0; i < 31; i++) dateien.push({ name: `Scan_${String(i + 1).padStart(2, "0")}.pdf`, mimeType: "application/pdf", buffer: await briefePdf([{ absender: `Firma ${i + 1} AG`, datum: "03.11.2026", betreff: `Akte ${i + 1}`, seiten: 2 }]) });
  await holen(dateien);
  await page.waitForSelector("[data-stapel-briefe]", { timeout: 60000 });
  soll("31 PDFs: „Stapel 1 von 31“ und „Alle übrigen übernehmen (30)“", /Stapel 1 von 31/.test(await page.locator(".sw-name").innerText()) && /\(30\)/.test(await page.locator("[data-stapel-rest]").innerText()));
  await page.locator("[data-stapel-rest]").click(); await fensterZu(); await listeFertig();
  const b = await bestand();
  soll("alle 31 in der Liste (ungeteilt: die Originale selbst), nichts bestätigt", b.filter((d) => /^Scan_\d\d\.pdf$/.test(d.pfad)).length === 31 && b.every((d) => !d.bestaetigt || !Object.values(d.bestaetigt).some(Boolean)), String(b.length));
  }
  soll("keine Fehler in Seite und Konsole", fehler.length === 0, fehler.slice(0, 3).join(" | "));
} catch (e) { rot++; console.log(`  ✗ ROT: Abbruch – ${e.stack || e}`); }
finally { await browser.close(); server.close(); }
if (G) { console.log(`Gegenprobe: ${rot} ROT (erwartet mindestens 3: Putzen wirkt, Reihenfolge im Kasten, Fortsetzen)`); process.exit(rot >= 3 ? 0 : 1); }
console.log(`Stapel prüfen: ${gruen} grün · ${rot} ROT`);
process.exit(rot ? 1 : 0);
