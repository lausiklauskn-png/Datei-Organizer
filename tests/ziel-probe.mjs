// Probe Ziel, Abschluss und Rahmen-Haken (Strang A2', 10.12.2026) gegen die gebaute App (app/). Erfundene Dateien (Testordner).
//   node tests/ziel-probe.mjs              → grün
//   node tests/ziel-probe.mjs --gegenprobe → Hülle OHNE die neuen Haken (ziel, fortschritt, ocr, fehler) – die Haken-Prüfungen müssen ROT werden;
//                                            ohne Hülle bleibt alles wie zuvor (diese Prüfungen bleiben grün).
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const G = process.argv.includes("--gegenprobe");
const WURZEL = fileURLToPath(new URL("..", import.meta.url));
const TYP = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".pdf": "application/pdf", ".png": "image/png", ".wasm": "application/wasm", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => { try { let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, ""); if (p.includes("..")) throw 0; let f = join(WURZEL, p); if ((await stat(f)).isDirectory()) f = join(f, "index.html"); res.writeHead(200, { "content-type": TYP[extname(f)] || "application/octet-stream" }); res.end(await readFile(f)); } catch { res.writeHead(404); res.end(); } });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/app/`;
let gruen = 0, rot = 0; const roteNamen = [];
const soll = (name, bed, mehr = "") => { if (bed) { gruen++; console.log(`  ✓ ${name}`); } else { rot++; roteNamen.push(name); console.log(`  ✗ ROT: ${name}${mehr ? ` – ${mehr}` : ""}`); } };
const ohneTrennen = async (p) => { await p.locator("[data-stapel-ohne-trennen]").click({ timeout: 90000 }); await p.waitForSelector("[data-stapel-fenster]", { state: "detached", timeout: 90000 }); };
const laden = async (p) => { await p.locator("[data-testordner]").click(); await ohneTrennen(p); await p.waitForFunction(() => !document.querySelector("[data-ladeanzeige]"), null, { timeout: 120000 }); await p.waitForTimeout(600); };
const bestand = (p) => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open("DateiOrganizer1", 1); r.onsuccess = () => { const t = r.result.transaction("kv", "readonly").objectStore("kv").get("zustand"); t.onsuccess = () => { r.result.close(); ok((t.result?.dateien || []).length); }; t.onerror = () => ok(0); }; r.onerror = () => ok(0); }));
const siebe = async (p) => { await p.evaluate(() => { location.hash = "sortieren"; }); for (let i = 0; i < 4; i++) { const k = p.locator("[data-naechstes]"); if (await k.count() && await k.isEnabled()) { await k.click(); await p.waitForTimeout(300); } } };

const browser = await chromium.launch();
try {
  console.log("Ohne Hülle (eigenständig): unverändert, Ziel und ein Abschluss-Knopf");
  { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); const f = []; p.on("pageerror", (e) => f.push(String(e)));
    await p.goto(basis + "#ordner");
    soll("Ziel-Zeile oben: „Ziel: Private Akte (in diesem Browser)“ mit „Bestätigen“", /Ziel:\s*Private Akte \(in diesem Browser\)/.test(await p.locator("[data-ziel-zeile]").innerText()) && await p.locator("[data-ziel-bestaetigen]").count() === 1);
    await p.locator("[data-ziel-bestaetigen]").click();
    soll("Bestätigt: Haken + „bestätigt“ statt Knopf", await p.locator("[data-ziel-bestaetigt]").count() === 1 && await p.locator("[data-ziel-bestaetigen]").count() === 0);
    await p.locator("[data-einstellungen-knopf]").click();
    soll("Einstellungen: Karte „Texterkennung“ da", await p.locator("[data-einst-texterkennung]").count() === 1);
    await p.goto(basis + "#ordner"); await laden(p); await siebe(p);
    const knopf = await p.locator("[data-abschluss-knopf]").innerText().catch(() => "");
    soll(`Sortieren: EIN Abschluss-Knopf („${knopf.trim()}“)`, await p.locator("[data-abschluss-knopf]").count() === 1 && /An die Private Akte übergeben \(\d+\)/.test(knopf));
    soll("ohne Hülle keine Fehler", f.length === 0, f.join(" | "));
    await ctx.close(); }

  console.log(`Im Rahmen ${G ? "(Gegenprobe: ältere Hülle ohne neue Haken)" : "(mit allen Haken)"}`);
  { const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 } });
    await ctx.addInitScript((alt) => {
      window.__fortschritt = []; window.__ocr = 0; window.__paket = null;
      window.DO_RAHMEN = { name: "Private Akte", uebergeben: async (p) => { window.__paket = { pfade: p.dateien.map((d) => d.pfad), namen: p.dateien.map((d) => d.datei.name), index: JSON.parse(p.index).dateien.map((d) => d.name) }; return alt ? { ok: true } : { ok: true, fehler: [{ pfad: p.dateien[0].pfad, text: "Probe: in der Akte nicht angenommen" }] }; } };
      if (!alt) Object.assign(window.DO_RAHMEN, { ziel: "Private Akte · Eingang", fortschritt: (f) => window.__fortschritt.push(f ? f.text : null), ocr: async () => { window.__ocr++; return [{ text: "Hülle liest", y: 10, x: 5, w: 50, h: 3 }]; } });
    }, G);
    const p = await ctx.newPage(); const f = []; p.on("pageerror", (e) => f.push(String(e)));
    await p.goto(basis + "#ordner");
    soll("Rahmen: Ziel der Hülle wird gezeigt („Private Akte · Eingang“)", /Private Akte · Eingang/.test(await p.locator("[data-ziel-zeile]").innerText()));
    // Texterkennung der Hülle: ein gescanntes PDF (nur Bild) wird mit der Erkennung der Hülle gelesen
    const scan = await p.evaluate(async () => {
      await new Promise((ok, nein) => { const t = document.createElement("script"); t.src = "vendor/pdf-lib/pdf-lib.min.js"; t.onload = ok; t.onerror = nein; document.head.appendChild(t); });
      const c = document.createElement("canvas"); c.width = 600; c.height = 840; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 600, 840); x.fillStyle = "#000"; x.font = "28px sans-serif"; ["Stadtwerke Beispielstadt GmbH", "Familie Beispiel", "Musterweg 1", "Rechnung vom 12.11.2026", "Sehr geehrte Damen und Herren,", "bitte zahlen Sie den Abschlag bis zum 30.11.2026.", "Mit freundlichen Grüßen"].forEach((t, i) => x.fillText(t, 50, 100 + i * 70));
      const png = await (await fetch(c.toDataURL("image/png"))).arrayBuffer();
      const d = await window.PDFLib.PDFDocument.create(); const b = await d.embedPng(png); d.addPage([595, 842]).drawImage(b, { x: 0, y: 0, width: 595, height: 842 });
      return [...await d.save()];
    });
    await p.locator("[data-datei-wahl]").setInputFiles({ name: "Scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(scan) });
    await p.waitForSelector("[data-stapel-briefe]", { timeout: 90000 }).catch(async (e) => { console.log("DBG", await p.locator("[data-stapel-fenster]").innerText().catch(() => "kein Fenster")); throw e; });
    await p.locator("[data-stapel-weiter]").click(); await p.waitForSelector("[data-stapel-fenster]", { state: "detached", timeout: 20000 }).catch(async (e) => { console.log("DBG2", (await p.locator("[data-stapel-fenster]").innerText()).slice(0, 400)); await p.screenshot({ path: "/tmp/claude-0/s/953738281612/scratchpad/bilder/dbg2.png" }); throw e; });
    await p.waitForFunction(() => !document.querySelector("[data-ladeanzeige]"), null, { timeout: 60000 });
    const ocrZahl = await p.evaluate(() => window.__ocr);
    soll(`Rahmen mit Texterkennung der Hülle: die Hülle liest den Scan (${ocrZahl}×)`, ocrZahl >= 1);
    await laden(p);
    const fs = await p.evaluate(() => window.__fortschritt);
    soll(`Rahmen: Fortschritt an die Hülle (${fs.filter(Boolean).slice(-1)[0] || "–"}), am Ende null`, fs.some((t) => /Dateien gelesen|PDFs werden geholt/.test(t || "")) && fs[fs.length - 1] === null);
    await siebe(p);
    // Liste kompakt: ohne Bearbeiten keine Extrazeilen (Klaus 10.12.2026)
    soll("Liste kompakt: „Name ändern“/„Mit KI“ erst im Stift-Bereich, nicht in der Liste", await p.locator("[data-name-aendern], [data-ki-je-zeile]").count() === 0);
    // A3: Name ändern an einer fertigen Zeile → Titel bei der Übergabe
    const ersteSicher = p.locator("[data-sicher]").first(); const altName = await ersteSicher.getAttribute("data-sicher");
    await ersteSicher.locator("[data-stift]").click(); await ersteSicher.locator("[data-name-aendern]").click(); await p.locator("[data-name-eingabe]").fill("Probe-Titel Mietvertrag"); await p.locator("[data-name-ok]").click();
    soll("A3: „Name ändern“ im Stift-Bereich, neuer Name steht an der Zeile", /Probe-Titel Mietvertrag/.test(await p.locator(`[data-sicher="${altName}"] strong`).getAttribute("title")));
    await p.locator("[data-pruef]").first().locator("[data-knopf-aendern], [aria-label='Ändern']").first().click(); await p.locator("[data-pruef]").first().locator("[data-ki-je-zeile]").click();
    soll("A3: „Mit KI einordnen“ an der Zeile wählt genau diese Datei", await p.locator("[data-ki-nur]").count() === 1);
    await p.locator("[data-ki-nur-weg]").click();
    const fertigVorher = Number((await p.locator("[data-abschluss-knopf]").innerText()).match(/\((\d+)\)/)?.[1] || 0);
    await p.waitForTimeout(800); const alle = await bestand(p);
    p.on("dialog", (d) => d.accept());
    await p.locator("[data-abschluss-knopf]").click();
    await p.waitForFunction(() => window.__paket, null, { timeout: 60000 });
    const pk = await p.evaluate(() => window.__paket);
    await p.waitForTimeout(800);
    soll(`Abschluss nur Fertiges: ${pk.pfade.length} von ${alle} übergeben (= ${fertigVorher} fertig)`, pk.pfade.length === fertigVorher && pk.pfade.length > 0 && pk.pfade.length < alle);
    soll("A3: geänderter Name = Titel bei der Übergabe (Dateiname und Index)", pk.namen.some((n) => /^Probe-Titel Mietvertrag\.\w+$/.test(n)) && pk.index.some((n) => /^Probe-Titel Mietvertrag/.test(n)), JSON.stringify(pk.namen.slice(0, 3)));
    const fehlerZeile = await p.locator("[data-zeile-fehler]").count();
    soll("Rahmen: Fehler je Zeile zurück – die Zeile bleibt und zeigt den Fehler", fehlerZeile === 1 && /nicht angenommen/.test(await p.locator("[data-zeile-fehler]").innerText().catch(() => "")));
    await p.waitForTimeout(900); const nachher = await bestand(p);
    soll("Unbestätigtes bleibt im Organizer, Übergebenes ist weg", nachher === alle - pk.pfade.length + (G ? 0 : 1), `vorher ${alle}, übergeben ${pk.pfade.length}, nachher ${nachher}`);
    soll("Rahmen: keine Fehler in der Seite", f.length === 0, f.join(" | "));
    await ctx.close(); }
  if (!G) { console.log("A4: Finden ohne Rücksprung");
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } }); const p = await ctx.newPage();
    await p.goto(basis + "#finden");
    soll("A4: Finden leer – Ablage gleich hier, kein Knopf zurück zu „Ordner“", await p.locator("[data-finden-leer] [data-finden-ablage]").count() === 1 && !/Ordner wählen/.test(await p.locator("main").innerText()));
    const h = await p.locator("[data-finden-ablage]").boundingBox();
    soll(`A4: leerer Ablage-Kasten klein (${Math.round(h.height)} px hoch), nichts über den Rand (360 px)`, h.height <= 90 && await p.evaluate(() => document.documentElement.scrollWidth <= 360));
    await p.locator("[data-finden-datei-wahl]").setInputFiles({ name: "Brief.txt", mimeType: "text/plain", buffer: Buffer.from("Stadtwerke Beispielstadt GmbH\nRechnung 2026\nBetrag 50,00 EUR") });
    await p.waitForFunction(() => !document.querySelector("[data-finden-leer]"), null, { timeout: 30000 }).catch(() => {});
    soll("A4: Datei geholt, man bleibt auf „Finden“", await p.evaluate(() => location.hash) === "#finden" && await p.locator("[data-finden-leer]").count() === 0);
    await ctx.close(); }
} catch (e) { rot++; console.log(`  ✗ ROT: Abbruch – ${e.stack || e}`); }
finally { await browser.close(); server.close(); }
if (G) {
  const haken = ["Rahmen: Ziel der Hülle", "Rahmen mit Texterkennung", "Rahmen: Fortschritt an die Hülle", "Rahmen: Fehler je Zeile"];
  const ok = haken.every((h) => roteNamen.some((n) => n.startsWith(h))) && !roteNamen.some((n) => /^(Ziel-Zeile|Bestätigt|Einstellungen|Sortieren|ohne Hülle)/.test(n));
  console.log(`Gegenprobe: ${rot} ROT – ${ok ? "die Haken-Prüfungen sind rot, ohne Hülle bleibt alles grün (wie erwartet)" : "NICHT wie erwartet"}`);
  process.exit(ok ? 0 : 1);
}
console.log(`Ziel und Rahmen-Haken: ${gruen} grün · ${rot} ROT`);
process.exit(rot ? 1 : 0);
