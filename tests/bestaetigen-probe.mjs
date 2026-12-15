// Probe „Bestätigen“ (2.28.121, HS2 Block B): „fertig“ im Organizer heißt genau, was die Familienakte annimmt. Gegen die gebaute App und die
// ECHTE Regel der Familienakte (tests/fa/, byte-gleich mit Pin: node tools/fa-regel-nachziehen.mjs). Nur erfundene Dateien (Testordner).
//   node tests/bestaetigen-probe.mjs                      → grün
//   node tests/bestaetigen-probe.mjs --wurzel <alter Stand> → Gegenprobe (vor Block B): muss ROT werden
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { pruefen as pinPruefen } from "../tools/fa-regel-nachziehen.mjs";
import { organizerRahmenPlan } from "./fa/organizer-rahmen.ts";
import { organizerUebernahme, organizerSchluessel } from "./fa/organizer-uebernahme.ts";
import { KATEGORIEN } from "../lib/kategorien.ts";
const { chromium } = createRequire(import.meta.url)("playwright");
const HIER = fileURLToPath(new URL("..", import.meta.url));
const WURZEL = process.argv.includes("--wurzel") ? process.argv[process.argv.indexOf("--wurzel") + 1] : HIER;
const GEGEN = WURZEL !== HIER;
const TYP = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".pdf": "application/pdf", ".png": "image/png", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".traineddata": "application/octet-stream", ".gz": "application/gzip" };
const server = createServer(async (req, res) => { try { let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, ""); if (p.includes("..")) throw 0; let f = join(WURZEL, p); if ((await stat(f)).isDirectory()) f = join(f, "index.html"); res.writeHead(200, { "content-type": TYP[extname(f)] || "application/octet-stream" }); res.end(await readFile(f)); } catch { res.writeHead(404); res.end(); } });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/app/`;
let gruen = 0, rot = 0; const roteNamen = [];
const soll = (name, bed, mehr = "") => { if (bed) { gruen++; console.log(`  ✓ ${name}`); } else { rot++; roteNamen.push(name); console.log(`  ✗ ROT: ${name}${mehr ? ` – ${mehr}` : ""}`); } };

const FOTOS = process.env.DO_FOTOS;
async function foto(p, name, sel) {
  if (!FOTOS) return;
  for (const b of [360, 1280]) { await p.setViewportSize({ width: b, height: b === 360 ? 740 : 800 }); await p.waitForTimeout(400);
    await p.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {}); await p.screenshot({ path: `${FOTOS}/${name}-${b}.png` }); }
  await p.setViewportSize({ width: 1280, height: 900 });
}
const pin = pinPruefen();
soll("Regel der Familienakte byte-gleich mit Pin (tests/fa/)", pin.length === 0, pin.join(" · "));

// Die Familienakte im Rahmen: prüft jede Übergabe mit ihrer echten Regel und antwortet je Datei wie app/organizer-seite.tsx
const uebergaben = [];
function familienakte(index, dateien) {
  const plan = organizerRahmenPlan(index, dateien);
  const s = plan.index ? organizerUebernahme(plan.index, dateien.map((d) => ({ name: d.name, size: d.size })), KATEGORIEN) : null;
  const fertig = dateien.filter((d) => !plan.mehrdeutig.includes(d.name.toLocaleLowerCase("de")) && !!s?.vorschlaege.get(organizerSchluessel(d))?.fertig);
  uebergaben.push({ gesendet: dateien.length, fertig: fertig.length });
  const je = dateien.map((d) => fertig.includes(d) ? { pfad: d.pfad, name: d.name, stand: "abgelegt" } : { pfad: d.pfad, name: d.name, stand: "unbestaetigt", text: "Noch nicht von dir bestätigt – bleibt im Organizer." });
  return { ok: fertig.length > 0, text: `${fertig.length} von ${dateien.length} angenommen.`, je };
}

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.exposeFunction("__fa", (index, dateien) => familienakte(index, dateien));
  await ctx.addInitScript(() => { window.DO_RAHMEN = { name: "Familienakte", uebergeben: (paket) => window.__fa(paket.index, paket.dateien.map((x) => ({ pfad: x.pfad, name: x.datei.name, size: x.datei.size }))) }; });
  const p = await ctx.newPage(); p.setDefaultTimeout(GEGEN ? 4000 : 10000);
  const fehler = []; p.on("pageerror", (e) => fehler.push(String(e))); p.on("dialog", (d) => void d.accept());
  await p.goto(basis + "#ordner");
  await p.locator("[data-testordner]").click();
  await p.waitForFunction(() => /Dateien im Eingang/.test(document.body.innerText) && !document.querySelector("[data-ladeanzeige]"), null, { timeout: 120000 }).catch(() => {});
  await p.evaluate(() => { location.hash = "sortieren"; }); await p.waitForTimeout(500);
  for (let i = 0; i < 8 && await p.locator("[data-durchsieben]:not([disabled])").count(); i++) { await p.locator("[data-durchsieben]").click(); await p.waitForTimeout(700); }
  await p.locator("[data-sicherliste] button:has-text('zeigen')").click().catch(() => {}); await p.waitForTimeout(400);

  console.log("Kern-sicher ist nicht „fertig“: rot „Bestätigen?“ statt grün ✓");
  const z0 = await p.evaluate(() => ({ fertig: Number(document.querySelector("[data-fertig-zahl]")?.textContent ?? -1), offen: Number((document.querySelector("[data-zu-bestaetigen-zahl]")?.textContent || "").match(/\d+/)?.[0] ?? 0),
    gruen: document.querySelectorAll('[data-sicher][data-fertig="ja"]').length, rot: document.querySelectorAll("[data-bestaetigen-frage]").length, zeilen: document.querySelectorAll("[data-sicher]").length,
    farbe: (() => { const b = document.querySelector("[data-bestaetigen-frage]"); return b ? getComputedStyle(b).backgroundColor : ""; })(), text: document.querySelector("[data-bestaetigen-frage]")?.getAttribute("aria-label") || "" }));
  await foto(p, "b1-bestaetigen-frage", "[data-sicherliste]");
  soll(`Nach dem Sieben: „Fertig“ 0, ${z0.offen} zu bestätigen (${z0.zeilen} Kern-sichere Zeilen)`, z0.fertig === 0 && z0.offen >= 10 && z0.gruen === 0, JSON.stringify(z0));
  soll(`Jede solche Zeile hat einen roten Knopf mit Fragezeichen („${z0.text}“, ${z0.farbe})`, z0.rot === z0.zeilen && /bestätigen\?$/.test(z0.text) && z0.farbe === "rgb(180, 35, 24)");
  // Gegen die echte Regel: alles an die Akte → sie nimmt keine einzige an
  await p.evaluate(() => { location.hash = "akte"; }); await p.waitForTimeout(400);
  await p.locator("[data-uebergeben]").click().catch(() => {}); await p.waitForTimeout(1500);
  const u0 = uebergaben.at(-1);
  soll(`Familienakte (echte Regel) nimmt davon nichts an (${u0?.fertig ?? "?"} von ${u0?.gesendet ?? "?"})`, !!u0 && u0.gesendet >= 10 && u0.fertig === 0);
  await p.evaluate(() => { location.hash = "sortieren"; }); await p.waitForTimeout(500);
  await p.locator("[data-sicherliste] button:has-text('zeigen')").click().catch(() => {}); await p.waitForTimeout(300);
  const fz = await p.locator('[data-sicher] [data-zeile-fehler]').first().innerText().catch(() => "");
  const fzFarbe = await p.locator('[data-sicher] [data-zeile-fehler]').first().evaluate((e) => getComputedStyle(e).color).catch(() => "");
  soll(`Abgelehnte Zeile steht rot mit dem Grund der Akte („${fz.slice(0, 50)}“)`, /Noch nicht von dir bestätigt/.test(fz) && fzFarbe === "rgb(180, 35, 24)");

  console.log("„Alle bestätigen (n)“ für 10 gewählte → 10 grün → die Akte nimmt alle 10");
  const haken = p.locator("[data-sicher-wahl]");
  for (let i = 0; i < 10; i++) await haken.nth(i).check().catch(() => {});
  const knopf = await p.locator("[data-alle-bestaetigen]").innerText().catch(() => "");
  soll(`Sammelknopf „Alle bestätigen (10)“ („${knopf}“)`, knopf === "Alle bestätigen (10)");
  await p.locator("[data-alle-bestaetigen]").click().catch(() => {}); await p.waitForTimeout(800);
  const z1 = await p.evaluate(() => ({ fertig: Number(document.querySelector("[data-fertig-zahl]")?.textContent ?? -1), gruen: document.querySelectorAll('[data-sicher][data-fertig="ja"]').length }));
  await foto(p, "b3-zehn-gruen", "[data-sicherliste]");
  soll(`Danach 10 grün ✓ („Fertig“ ${z1.fertig})`, z1.fertig === 10 && z1.gruen === 10, JSON.stringify(z1));
  soll("Der alte Grund der Akte verschwindet mit dem Bestätigen", await p.locator('[data-sicher][data-fertig="ja"] [data-zeile-fehler]').count() === 0);
  await p.locator("[data-ziel-bestaetigen]").first().click().catch(() => {});
  await p.locator("[data-abschluss-knopf]").click().catch(() => {}); await p.waitForTimeout(1500);
  const u1 = uebergaben.at(-1);
  soll(`Abschluss: genau die 10 gehen hinaus, die Familienakte nimmt alle 10 (${u1?.fertig ?? "?"} von ${u1?.gesendet ?? "?"})`, !!u1 && u1 !== u0 && u1.gesendet === 10 && u1.fertig === 10);

  console.log("Stift: gleicher Wert = „Bestätigen“, springt zum nächsten offenen Feld; Betrag wählbar; Name vorbefüllt");
  const zeile = p.locator('[data-sicher][data-fertig="nein"]').first();
  const pfad = await zeile.getAttribute("data-sicher").catch(() => "");
  await zeile.locator("[data-bestaetigen-frage]").click().catch(() => {});
  const form = p.locator(`[data-feld-aendern="${pfad}"]`);
  await foto(p, "b2-stift-bestaetigen", `[data-feld-aendern="${pfad}"]`);
  const k1 = await form.locator("[data-uebernehmen]").innerText().catch(() => "");
  const aktiv = await form.locator("[data-uebernehmen]").isEnabled().catch(() => false);
  soll(`Gleicher Wert: Knopf heißt „Bestätigen?“ und ist aktiv („${k1}“)`, k1 === "Bestätigen?" && aktiv);
  const optionen = await form.locator("[data-feld-wahl] option").allInnerTexts().catch(() => []);
  soll("„Betrag“ steht in „Was ändern?“", optionen.some((o) => /Betrag/.test(o)));
  const name = await form.locator("[data-name-eingabe]").inputValue().catch(() => "");
  soll(`Namensfeld vorbefüllt mit Vorschlag „<Art> · <Absender> · <Datum>“ („${name}“)`, / · /.test(name));
  soll("Infozeile (Absender, Datum, Betrag) bleibt beim Bearbeiten sichtbar", await form.locator("[data-feld-info]").isVisible().catch(() => false));
  for (let i = 0; i < 8 && await form.count(); i++) { await form.locator("[data-uebernehmen]").click().catch(() => {}); await p.waitForTimeout(400); }
  const nachher = await p.locator(`[data-sicher="${pfad}"]`).getAttribute("data-fertig").catch(() => "");
  soll("Nach dem Bestätigen aller offenen Felder ist die Zeile grün", nachher === "ja");
  soll("Keine Fehler in der Seite", fehler.length === 0, fehler.slice(0, 3).join(" | "));
  await ctx.close();
} finally { await browser.close(); server.close(); }
console.log(`\nBestätigen-Probe: ${gruen} grün · ${rot} rot`);
if (rot) { console.log("ROT: " + roteNamen.join(" · ")); process.exit(1); }
