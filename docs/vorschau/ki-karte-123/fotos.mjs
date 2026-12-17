// Fotos der KI-Karte für Klaus (HS4 17.12.): nur erfundene Dateien, keine Codeänderung. Aufruf: node ki-fotos.mjs <repo> <zielordner>
import { createServer } from "node:http";
import { readFile, stat, mkdir } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { createRequire } from "node:module";
const WURZEL = process.argv[2], ZIEL = process.argv[3];
const { chromium } = createRequire(join(WURZEL, "package.json"))("playwright");
await mkdir(ZIEL, { recursive: true });
const TYP = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (req, res) => { try { let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, ""); if (p.includes("..")) throw 0; let f = join(WURZEL, p); if ((await stat(f)).isDirectory()) f = join(f, "index.html");
  res.writeHead(200, { "content-type": TYP[extname(f)] || "application/octet-stream" }); res.end(await readFile(f)); } catch { res.writeHead(404); res.end(); } });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/app/`;
const txt = (name, s) => ({ name, mimeType: "text/plain", buffer: Buffer.from(s) });
const abr = (monat, firma) => `${firma ? `${firma}\nPersonalabteilung\n` : ""}Gehaltsabrechnung ${monat} 2024\nBrutto 3.100,00 EUR\nLohnsteuer 412,00 EUR\nAuszahlung 2.050,00 EUR`;
const A = "Beispielwerk Nord GmbH", B = "Mustertechnik Süd GmbH";
const DATEIEN = [
  txt("Gehalt_Januar_2024.txt", `${abr("Januar", A)}\nDatum: 31.01.2024`),
  txt("Gehalt_Maerz_2024.txt", `${abr("März", A)}\nDatum: 31.03.2024`),
  txt("Gehalt_Mai_2024.txt", `${abr("Mai", "")}\nDatum: 31.05.2024`),
  txt("Kuendigung_Beispielwerk.txt", `${A}\nPersonalabteilung\nKündigung des Arbeitsverhältnisses\nwir bestätigen Ihre Kündigung zum 31.10.2024.\nDatum: 15.08.2024`),
  txt("Arbeitsvertrag_Mustertechnik.txt", `${B}\nArbeitsvertrag\nBeginn des Arbeitsverhältnisses: 01.11.2024\nDatum: 20.09.2024`),
  txt("Gehalt_November_2024.txt", `${abr("November", B)}\nDatum: 30.11.2024`),
  txt("Stadtwerke_Abschlag.txt", "Stadtwerke Beispielstadt GmbH\nAbschlagsplan Strom 2025\nMonatlicher Abschlag 84,00 EUR ab 01.01.2025\nDatum: 05.12.2024"),
  txt("Arztbrief_Hausarzt.txt", "Praxis Dr. med. Enno Distelkamp\nArztbrief\nDiagnose: Bluthochdruck, Therapie mit Ramipril.\nDatum: 12.09.2024"),
];
const browser = await chromium.launch();
const shots = [];
for (const [b, h] of [[1280, 800], [360, 740]]) {
  for (const direkt of [true, false]) {
    const k = await browser.newContext({ viewport: { width: b, height: h }, deviceScaleFactor: 2 });
    await k.addInitScript((dr) => { window.__kopiert = []; window.open = () => null;
      try { Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__kopiert.push(t); } }, configurable: true }); } catch { /* */ }
      try { localStorage.setItem("do-ki-weg", dr ? "direkt" : "kopieren"); localStorage.setItem("do-ki-rueckfragen", "aus"); localStorage.setItem("do-liste-offen-v1", JSON.stringify({ ordner: true, pruefen: true, fertig: true, arbeit: true })); } catch { /* */ }
      if (dr) window.DO_RAHMEN = { name: "Familienakte", uebergeben: async () => ({ ok: true }), kiDirekt: async () => ({ fragen: async () => "" }) };
    }, direkt);
    const p = await k.newPage(); p.on("dialog", (d) => void d.accept());
    await p.goto(basis + "#ordner"); await p.waitForTimeout(500);
    await p.locator("[data-dateien-eingabe]").setInputFiles(DATEIEN);
    await p.waitForFunction(() => !document.querySelector("[data-ladeanzeige]"), null, { timeout: 60000 }).catch(() => {});
    await p.evaluate(() => { location.hash = "sortieren"; }); await p.waitForTimeout(400);
    for (let i = 0; i < 8 && await p.locator("[data-durchsieben]:not([disabled])").count(); i++) { await p.locator("[data-durchsieben]").click(); await p.waitForTimeout(500); }
    // Auswahl wie Klaus: auf „Ordner“ alle wählen, dann „Mit KI bearbeiten“ → die Karte zeigt „n gewählt → m gehen an die KI (…)“
    await p.evaluate(() => { location.hash = "ordner"; }); await p.waitForTimeout(500);
    await p.locator("[data-ordner-alle]").first().click().catch(() => {}); await p.waitForTimeout(300);
    await p.locator('button[title^="Die gewählten Dateien pseudonymisiert"]').first().click().catch(() => {}); await p.waitForTimeout(1200);
    // nur fürs Foto: klebende Leisten (Kopf, Seitenleiste) nicht über die Karte legen
    await p.evaluate(() => { for (const e of document.querySelectorAll("*")) { const pos = getComputedStyle(e).position; if (pos === "sticky" || pos === "fixed") e.style.setProperty("position", "static", "important"); } });
    const karte = p.locator("[data-ki-sortieren]");
    const name = (s) => join(ZIEL, `ki-${s}-${b}.png`);
    if (direkt) { await karte.scrollIntoViewIfNeeded(); await karte.screenshot({ path: name("a1-direkt") }); shots.push(name("a1-direkt")); await k.close(); continue; }
    await karte.scrollIntoViewIfNeeded(); await karte.screenshot({ path: name("a2-kopieren") }); shots.push(name("a2-kopieren"));
    // (b) Kennungen und (c) Plan mit „Ausschluss:“
    await p.locator("[data-ki-erstellen]").click().catch(() => {}); await p.waitForSelector("[data-ki-wege]", { timeout: 60000 }).catch(() => {});
    await p.locator("[data-ki-ziel=Claude]").click().catch(() => {}); await p.waitForTimeout(400);
    await p.locator("[data-ki-kennungen] summary").click().catch(() => {}); await p.waitForTimeout(300);
    await p.locator("[data-ki-kennungen]").scrollIntoViewIfNeeded(); await p.locator("[data-ki-kennungen]").screenshot({ path: name("b-kennungen") }); shots.push(name("b-kennungen"));
    const auftrag = (await p.evaluate(() => window.__kopiert.at(-1))) || "";
    const id = auftrag.match(/⟦AUFTRAG (S[^⟧]+)⟧/)?.[1] || "";
    const teile = [...auftrag.matchAll(/=== (D\d+) ===\n([^=]*)/g)];
    const kMai = teile.find((m) => /Gehaltsabrechnung Mai/.test(m[2]))?.[1];
    const plan = { auftrag: id, plan: teile.map(([, kk, t]) => ({ kennung: kk, bereich: /Abschlag/.test(t) ? "Energie & Versorgung" : "Rente, Arbeit & Sozialversicherung", fristen: [], art: /Kündigung/.test(t) ? "Kündigung" : /Arbeitsvertrag/.test(t) ? "Vertrag" : /Abschlag/.test(t) ? "Abrechnung" : "Abrechnung",
      begruendung: kk === kMai ? "Ausschluss: Mai 2024 – nur Beispielwerk Nord GmbH (Januar–Oktober, Kündigung zum 31.10.)" : "Lohnabrechnung", sicher: kk === kMai ? "mittel" : "hoch" })) };
    const feld = p.locator("label.feld:has-text('Antwort der KI') textarea"); if (await feld.count()) await feld.fill("```json\n" + JSON.stringify(plan) + "\n```");
    await p.locator("[data-ki-lesen]").click().catch(() => {}); await p.waitForTimeout(600);
    await p.evaluate(() => { for (const e of document.querySelectorAll("*")) { const pos = getComputedStyle(e).position; if (pos === "sticky" || pos === "fixed") e.style.setProperty("position", "static", "important"); } });
    await p.locator("[data-ki-kennungen] summary").click().catch(() => {}); await p.waitForTimeout(200); // Kennungen wieder zu, damit der Plan oben steht
    await karte.screenshot({ path: name("c-plan") }); shots.push(name("c-plan"));
    if (kMai) { const z = p.locator(`[data-ki-zeile="${kMai}"]`); await z.scrollIntoViewIfNeeded(); await z.screenshot({ path: name("c-plan-zeile") }); shots.push(name("c-plan-zeile")); }
    await k.close();
  }
}
await browser.close(); server.close();
console.log(shots.join("\n"));
