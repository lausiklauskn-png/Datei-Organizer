// Probe gemeinsames Knopfmaß (HS2/Klaus 10.12.2026): bei 360×740 Knöpfe ≤ 34 px, bei 1280×800 ≤ 38 px, Text in einer Zeile, nichts über den
// Rand, Knöpfe + Leisten ≤ 25 % der Fensterhöhe (360×740, erster Bildschirm); CSS-Variablen --knopf-* wie in der Familienakte;
// Einstellungen und Hilfe: jede Karte ≤ 40 % der Handyhöhe (HS2 14.12.2026).
// Aufruf: node tests/knopfmass-probe.mjs [--wurzel <Ordner mit app/ und testdaten/>] [--gegenprobe]  (Gegenprobe: alter Stand → ROT)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2), G = args.includes("--gegenprobe");
const WURZEL = args.includes("--wurzel") ? resolve(args[args.indexOf("--wurzel") + 1]) : fileURLToPath(new URL("..", import.meta.url));
const TYP = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".pdf": "application/pdf", ".png": "image/png", ".wasm": "application/wasm", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => { try { let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, ""); if (p.includes("..")) throw 0; let f = join(WURZEL, p); if ((await stat(f)).isDirectory()) f = join(f, "index.html"); res.writeHead(200, { "content-type": TYP[extname(f)] || "application/octet-stream" }); res.end(await readFile(f)); } catch { res.writeHead(404); res.end(); } });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/app/`;
let gruen = 0, rot = 0;
const soll = (name, bed, mehr = "") => { if (bed) { gruen++; console.log(`  ✓ ${name}`); } else { rot++; console.log(`  ✗ ROT: ${name}${mehr ? ` – ${mehr}` : ""}`); } };
const messen = (p) => p.evaluate(() => {
  const sichtbar = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  return [...document.querySelectorAll(".button")].filter(sichtbar).map((e) => { const r = e.getBoundingClientRect(); const zeilen = Math.round((e.scrollHeight - 2) / (parseFloat(getComputedStyle(e).lineHeight) || 17));
    return { t: (e.innerText || e.getAttribute("aria-label") || "").trim().slice(0, 40), h: r.height, ueber: e.scrollWidth > e.clientWidth + 1, rechts: r.right > innerWidth + 1, zeilen }; });
});
const SEITEN = ["ordner", "sortieren", "finden", "verlauf", "akte", "einstellungen"];
const browser = await chromium.launch();
try {
  for (const [w, h, grenze] of [[360, 740, 34], [1280, 800, 38]]) {
    const p = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage();
    await p.goto(basis + "#ordner"); await p.waitForTimeout(500);
    const v = await p.evaluate(() => ["--knopf-hoehe", "--knopf-pad", "--knopf-schrift", "--knopf-luecke", "--knopf-schritt-hoehe"].map((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()));
    soll(`${w}: CSS-Variablen --knopf-* gesetzt (${v.join(" · ")})`, v.every(Boolean) && v[0] === (w <= 600 ? "32px" : "36px"));
    if (w === 360) {
      const anteil = await p.evaluate(() => { const r = new Set(); for (const e of document.querySelectorAll(".button, header, .main-navigation, [data-einrichten]")) { const b = e.getBoundingClientRect(); if (b.height <= 0 || b.bottom <= 0 || b.top >= innerHeight) continue; for (let y = Math.max(0, Math.floor(b.top)); y < Math.min(innerHeight, Math.ceil(b.bottom)); y++) r.add(y); } return r.size / innerHeight; });
      soll(`360×740: Knöpfe + Leisten ${Math.round(anteil * 100)} % der Fensterhöhe (≤ 25 %)`, anteil <= 0.25);
    }
    await p.locator("[data-testordner]").click();
    await p.locator("[data-stapel-ohne-trennen]").click({ timeout: 5000 }).catch(() => {});
    await p.waitForFunction(() => !document.querySelector("[data-ladeanzeige]"), null, { timeout: 120000 }); await p.waitForTimeout(500);
    const alle = [];
    for (const s of SEITEN) { await p.evaluate((s) => { location.hash = s; }, s); await p.waitForTimeout(400); alle.push(...(await messen(p)).map((k) => ({ ...k, s }))); }
    const zuHoch = alle.filter((k) => k.h > grenze), ueber = alle.filter((k) => k.ueber || k.rechts), mehrzeilig = alle.filter((k) => k.zeilen > 1 && k.h > grenze);
    soll(`${w}: ${alle.length} Knöpfe auf ${SEITEN.length} Seiten höchstens ${grenze} px hoch`, alle.length > 20 && zuHoch.length === 0, zuHoch.slice(0, 4).map((k) => `${k.s}: „${k.t}“ ${Math.round(k.h)} px`).join(" | "));
    soll(`${w}: Text in einer Zeile, nichts abgeschnitten oder über den Rand`, ueber.length === 0 && mehrzeilig.length === 0, ueber.slice(0, 4).map((k) => `${k.s}: „${k.t}“`).join(" | "));
    soll(`${w}: Seite ohne Querscrollen`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (w === 360) { // HS2 14.12.: Einstellungen und Hilfe – jede Karte höchstens 40 % der Handyhöhe
      for (const s of ["einstellungen", "hilfe"]) {
        await p.evaluate((s) => { location.hash = s; }, s); await p.waitForTimeout(500);
        const k = await p.evaluate(() => [...document.querySelectorAll("main section.card")].map((e) => ({ h: e.getBoundingClientRect().height, t: (e.querySelector("h2,h3,h4")?.textContent || "").trim().slice(0, 30) })).filter((x) => x.h > 0));
        const hoch = k.filter((x) => x.h > 0.4 * h);
        soll(`360×740: ${s} – ${k.length} Karten, jede ≤ 40 % (${Math.round(0.4 * h)} px)`, k.length >= 2 && hoch.length === 0, hoch.map((x) => `„${x.t}“ ${Math.round(x.h)} px`).join(" | "));
      }
      // HS2 14.12.: im Stapel-Fenster kleben die Knöpfe unten, auch bei langer Liste (das Paket rollt nur die Liste)
      await p.evaluate(() => { location.hash = "ordner"; }); await p.waitForTimeout(400);
      const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
      await p.locator("[data-dateien-eingabe]").setInputFiles(Array.from({ length: 60 }, (_, i) => ({ name: `Brief_${i + 1}.pdf`, mimeType: "application/pdf", buffer: pdf })));
      await p.waitForSelector("[data-stapel-ohne-trennen]", { timeout: 20000 }); await p.getByText("alle zeigen").click().catch(() => {}); await p.waitForTimeout(400);
      const lage = await p.evaluate(() => { const el = [...document.querySelectorAll("[data-stapel-pruefen] *")].find((e) => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)); if (el) el.scrollTop = el.scrollHeight / 2;
        const a = document.querySelector("[data-stapel-pruefen] .modal-actions").getBoundingClientRect(); return { rollt: !!el, oben: a.top, unten: a.bottom, h: innerHeight }; });
      await p.waitForTimeout(200);
      const lage2 = await p.evaluate(() => { const a = document.querySelector("[data-stapel-pruefen] .modal-actions").getBoundingClientRect(); return { oben: a.top, unten: a.bottom }; });
      soll(`360×740: Stapel-Fenster mit 60 Dateien – Knöpfe bleiben unten sichtbar (${Math.round(lage2.oben)}–${Math.round(lage2.unten)} px)`, lage.rollt && lage2.oben >= 0 && lage2.unten <= lage.h && lage2.oben > lage.h * 0.6);
    }
  }
} catch (e) { rot++; console.log(`  ✗ ROT: Abbruch – ${e.stack || e}`); }
finally { await browser.close(); server.close(); }
if (G) { console.log(`Gegenprobe: ${rot} ROT`); process.exit(rot >= 3 ? 0 : 1); }
console.log(`Knopfmaß: ${gruen} grün · ${rot} ROT`);
process.exit(rot ? 1 : 0);
