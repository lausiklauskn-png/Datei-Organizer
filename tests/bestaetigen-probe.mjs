// Probe „Bestätigen“ (2.28.121, HS2 Block B, Klaus 15.12.: Haken-Liste): „fertig“ im Organizer heißt genau, was die Familienakte annimmt. Gegen die gebaute App und die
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
  if (process.env.DO_DEBUG) { const idx = JSON.parse(index); for (const d of dateien) if (!fertig.includes(d)) { const e = idx.dateien.find((x) => x.pfad === d.pfad); if (e?.sicherheit?.kategorie === "von dir") console.log("abgelehnt trotz von dir:", d.name, d.pfad, d.size, JSON.stringify(e.sicherheit), e.kategorie, e.pruefstand, e.doppeltVon, plan.mehrdeutig.includes(d.name.toLocaleLowerCase("de")), JSON.stringify(s?.vorschlaege.get(organizerSchluessel(d))?.vorschlag)); } }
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

  const rotes = () => p.evaluate(() => [...document.querySelectorAll("[data-sicherliste] *")].filter((e) => { const c = getComputedStyle(e); return e.offsetParent && /rgb\(1[6-9]\d, 3\d, 2\d\)|rgb\(180, 35, 24\)/.test(`${c.color} ${c.backgroundColor}`); }).length);
  const stand = () => p.evaluate(() => ({ fertig: document.querySelectorAll('[data-sicher][data-fertig="ja"]').length, zahlen: document.querySelectorAll("[data-fertig-zahl]").length, an: document.querySelectorAll('[data-sicher-haken]:checked').length,
    zeilen: document.querySelectorAll("[data-sicher]").length, fragen: document.querySelectorAll("[data-sicherliste] [data-bestaetigen-frage]").length,
    oben: document.querySelector("[data-bestaetigen-leiste] .alle-zahl")?.textContent || "", text: document.querySelectorAll("[data-sicher] .grund").length,
    hoch: [...document.querySelectorAll("[data-sicher]")].map((e) => Math.round(e.getBoundingClientRect().height)).reduce((m, x) => Math.max(m, x), 0) }));

  console.log("Klaus 15.12.: oben ein Haken „Bestätigen (n)“, darunter nur Haken – nichts Rotes, kein „?“");
  const z0 = await stand();
  await foto(p, "b1-haken-vorher", "[data-bestaetigen-leiste]");
  soll(`Nach dem Sieben: „Fertig“ 0, kein Haken gesetzt (${z0.zeilen} Kern-sichere Zeilen)`, z0.fertig === 0 && z0.an === 0 && z0.zeilen >= 10, JSON.stringify(z0));
  soll(`Oben EIN Haken „Bestätigen (n)“ („${z0.oben}“)`, /^Bestätigen \(\d+\)$/.test(z0.oben) && await p.locator("[data-bestaetigen-alle]").count() === 1);
  soll("Keine roten Knöpfe, kein „?“, keine Unterzeile in den Zeilen", z0.fragen === 0 && z0.zahlen === 0 && z0.text === 0 && z0.hoch <= 40 && await rotes() === 0, JSON.stringify(z0));
  // Gegen die echte Regel: alles an die Akte → sie nimmt keine einzige an (nichts bestätigt)
  await p.evaluate(() => { location.hash = "akte"; }); await p.waitForTimeout(400);
  await p.locator("[data-uebergeben]").click().catch(() => {}); await p.waitForTimeout(1500);
  const u0 = uebergaben.at(-1);
  soll(`Ohne Haken nimmt die Familienakte (echte Regel) nichts an (${u0?.fertig ?? "?"} von ${u0?.gesendet ?? "?"})`, !!u0 && u0.gesendet >= 10 && u0.fertig === 0);
  await p.evaluate(() => { location.hash = "sortieren"; }); await p.waitForTimeout(500);
  await p.locator("[data-sicherliste] button:has-text('zeigen')").click().catch(() => {}); await p.waitForTimeout(300);
  soll("Auch nach der Ablehnung durch die Akte: nichts Rotes in der Liste", await rotes() === 0);

  console.log("10 Haken → 10 bestätigt → die Akte nimmt genau diese 10");
  const haken = p.locator("[data-sicher-haken]");
  for (let i = 0; i < 10; i++) await haken.nth(i).check().catch(() => {});
  const z1 = await stand();
  soll(`10 Haken gesetzt → „Fertig“ 10, oben ein Strich (teils) („${z1.oben}“)`, z1.fertig === 10 && z1.an === 10 && await p.locator("[data-bestaetigen-alle]").evaluate((e) => e.indeterminate).catch(() => false), JSON.stringify(z1));
  await p.locator("[data-ziel-bestaetigen]").first().click().catch(() => {});
  await p.locator("[data-abschluss-knopf]").click().catch(() => {}); await p.waitForTimeout(1500);
  const u1 = uebergaben.at(-1);
  soll(`Abschluss: genau die 10 gehen hinaus, die Familienakte nimmt alle 10 (${u1?.fertig ?? "?"} von ${u1?.gesendet ?? "?"})`, !!u1 && u1 !== u0 && u1.gesendet === 10 && u1.fertig === 10);

  console.log("Oben-Haken: Tipp = alle bestätigt, noch ein Tipp = alle zurück");
  await p.waitForTimeout(500); await p.locator("[data-sicherliste] button:has-text('zeigen')").click().catch(() => {}); await p.waitForTimeout(300);
  await p.locator("[data-bestaetigen-alle]").click().catch(() => {}); await p.waitForTimeout(400);
  const z2 = await stand();
  await foto(p, "b2-haken-alle", "[data-bestaetigen-leiste]");
  soll(`Ein Tipp oben: alle bestätigt (${z2.an} von ${z2.zeilen})`, z2.zeilen > 0 && z2.an === z2.zeilen && z2.fertig === z2.zeilen, JSON.stringify(z2));
  await p.locator("[data-bestaetigen-alle]").click().catch(() => {}); await p.waitForTimeout(400);
  const z3 = await stand();
  soll(`Noch ein Tipp: alle zurück (${z3.an} gesetzt)`, z3.an === 0 && z3.fertig === 0, JSON.stringify(z3));
  await p.locator("[data-bestaetigen-alle]").click().catch(() => {}); await p.waitForTimeout(400);
  const z4 = await stand();
  await p.evaluate(() => { location.hash = "akte"; }); await p.waitForTimeout(400);
  await p.locator("[data-uebergeben]").click().catch(() => {}); await p.waitForTimeout(1500);
  const u2 = uebergaben.at(-1);
  soll(`Alle per Haken bestätigt → die Familienakte nimmt jede mit Haken (${u2?.fertig ?? "?"} von ${z4.fertig} mit Haken; ${u2?.gesendet ?? "?"} gesendet samt „Bitte prüfen“)`, !!u2 && u2 !== u1 && z4.fertig > 0 && z4.an === z4.fertig && u2.fertig === z4.fertig);
  await p.evaluate(() => { location.hash = "sortieren"; }); await p.waitForTimeout(500);

  console.log("Stift: gleicher Wert = „Bestätigen“ (aktiv, ohne „?“); Betrag wählbar; Name vorbefüllt");
  const zeile = p.locator("[data-sicher]").first();
  const pfad = await zeile.getAttribute("data-sicher").catch(() => "");
  await zeile.locator("[data-stift]").click().catch(() => {});
  const form = p.locator(`[data-feld-aendern="${pfad}"]`);
  const k1 = await form.locator("[data-uebernehmen]").innerText().catch(() => "");
  soll(`Gleicher Wert: Knopf heißt „Bestätigen“ und ist aktiv („${k1}“)`, k1 === "Bestätigen" && await form.locator("[data-uebernehmen]").isEnabled().catch(() => false));
  const optionen = await form.locator("[data-feld-wahl] option").allInnerTexts().catch(() => []);
  soll("„Betrag“ steht in „Was ändern?“, kein „?“ vor den Feldern", optionen.some((o) => /Betrag/.test(o)) && !optionen.some((o) => /^\?/.test(o)));
  const name = await form.locator("[data-name-eingabe]").inputValue().catch(() => "");
  soll(`Namensfeld vorbefüllt mit Vorschlag „<Art> · <Absender> · <Datum>“ („${name}“)`, / · /.test(name));
  soll("Infozeile (Absender, Datum, Betrag) bleibt beim Bearbeiten sichtbar", await form.locator("[data-feld-info]").isVisible().catch(() => false));
  soll("Keine Fehler in der Seite", fehler.length === 0, fehler.slice(0, 3).join(" | "));
  await ctx.close();
} finally { await browser.close(); server.close(); }
console.log(`\nBestätigen-Probe: ${gruen} grün · ${rot} rot`);
if (rot) { console.log("ROT: " + roteNamen.join(" · ")); process.exit(1); }
