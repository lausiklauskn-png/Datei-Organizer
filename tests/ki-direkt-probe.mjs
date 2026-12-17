// Probe „Direkt mit Claude – nie still“ (2.28.124, HS5/Klaus 17.12.2026 am Tablet: „Direkt mit Claude (alle 27)“, Zeile „Claude sortiert … Teil 1 von 1“
// lief kurz, danach stand alles am Anfang – keine Meldung, kein Ergebnis). Gestellte Hülle (DO_RAHMEN.kiDirekt), nur erfundene Notizen.
//  T  27 Briefe gehen in Teilen zu höchstens 12 (3 Teile), nicht in einem
//  A  abgeschnittene Antwort → einmal nachgefordert; bleibt etwas ohne Plan, steht es in der Schlusszeile
//  L  Leck-Wächter der Akte hält einen ganzen Teil zurück → Grund in der Schlusszeile (wurde vorher von „… gesendet“ überschrieben)
//  F  Fehler 429/500 der Hülle → bleibende Zeile mit Grund und nächstem Schritt
//  E  leere bzw. ungültige Antwort → „Keine Vorschläge von Claude …“
//  N  Neuladen mitten im Lauf (Antwort kommt nie) → nach dem Laden „wurde unterbrochen … noch einmal tippen“
//   node tests/ki-direkt-probe.mjs                         → grün
//   node tests/ki-direkt-probe.mjs --wurzel <alter Stand>  → Gegenprobe: muss ROT werden
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const WURZEL = process.argv.includes("--wurzel") ? process.argv[process.argv.indexOf("--wurzel") + 1] : fileURLToPath(new URL("..", import.meta.url));
const GEGEN = process.argv.includes("--wurzel");
const TYP = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".wasm": "application/wasm", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => { try { let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, ""); if (p.includes("..")) throw 0; let f = join(WURZEL, p); if ((await stat(f)).isDirectory()) f = join(f, "index.html");
  res.writeHead(200, { "content-type": TYP[extname(f)] || "application/octet-stream" }); res.end(await readFile(f)); } catch { res.writeHead(404); res.end(); } });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/app/`;
let gruen = 0, rot = 0;
const soll = (name, bed, mehr = "") => { if (bed) { gruen++; console.log(`  ✓ ${name}`); } else { rot++; console.log(`  ✗ ROT: ${name}${mehr ? ` – ${mehr}` : ""}`); } };
const FOTOS = process.env.DO_FOTOS;
async function foto(p, name, sel) { if (!FOTOS) return; for (const b of [360, 1280]) { await p.setViewportSize({ width: b, height: b === 360 ? 740 : 800 }); await p.waitForTimeout(250);
  await p.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {}); await p.screenshot({ path: `${FOTOS}/${name}-${b}.png` }); } await p.setViewportSize({ width: 1280, height: 900 }); }

const NOTIZEN = Array.from({ length: 27 }, (_, i) => ({ name: `Notiz_${String(i + 1).padStart(3, "0")}.txt`, mimeType: "text/plain",
  buffer: Buffer.from(`Notiz ${i + 1} zum Verein\nWir treffen uns am Dienstag im Vereinsheim, bitte Kuchen mitbringen. Thema ${i + 1}: Sommerfest und Kasse.\nGezeichnet der Vorstand`) }));

// Die Hülle: window.__fall steuert die Antwort. Jede Frage wird mitgezählt (Kennungen je Frage).
const HUELLE = () => {
  window.__fragen = []; window.__fall = window.__fall || "gut";
  const planAus = (text, nur) => { const id = text.match(/"auftrag"\s*:\s*"(S[^"]+)"/)?.[1]; const k = nur || [...text.matchAll(/^=== (D\d+) ===$/gm)].map((m) => m[1]);
    return "```json\n" + JSON.stringify({ auftrag: id, plan: k.map((x) => ({ kennung: x, fach: "Reisen & Freizeit", sicher: "hoch", begruendung: "Vereinsnotiz." })) }) + "\n```"; };
  window.DO_RAHMEN = { name: "Familienakte", uebergeben: async () => ({ ok: true }),
    leckPruefen: (text) => (window.__fall === "leck" ? { leck: true, grund: "Name „Erika Beispiel“ aus der Akte steht noch im Text" } : null),
    kiDirekt: async () => ({ fragen: async (text) => {
      const nach = text.match(/WICHTIG: Schicke den Plan nur für diese \d+ Kennungen: ([^–]+)–/)?.[1]?.split(/,\s*/).map((x) => x.trim());
      const ks = nach || [...text.matchAll(/^=== (D\d+) ===$/gm)].map((m) => m[1]); window.__fragen.push(ks.length);
      const f = window.__fall;
      if (f === "429") throw new Error("Claude: 429 – Tagesgrenze der Akte erreicht, morgen wieder");
      if (f === "500") throw new Error("Claude: 500 – Dienst nicht erreichbar");
      if (f === "leer") return "";
      if (f === "kaputt") return "Entschuldigung, dabei kann ich nicht helfen.";
      if (f === "haengt") return new Promise(() => {});
      if (f === "abgeschnitten") { const s = planAus(text, nach); return nach ? planAus(text, nach.slice(0, Math.max(0, nach.length - 2))) : s.slice(0, Math.floor(s.length * 0.55)); }
      return planAus(text, nach);
    } }) };
};
const browser = await chromium.launch();
async function seite(fall) {
  const k = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await k.addInitScript((f) => { window.__fall = sessionStorage.getItem("probe-fall") || f; try { localStorage.setItem("do-ki-rueckfragen", "aus"); } catch { /* */ } }, fall);
  await k.addInitScript(HUELLE);
  const p = await k.newPage(); p.setDefaultTimeout(GEGEN ? 5000 : 15000); const fehler = []; p.on("pageerror", (e) => fehler.push(String(e))); p.on("dialog", (d) => void d.accept());
  await p.goto(basis + "#ordner"); await p.waitForTimeout(500);
  await p.locator("[data-dateien-eingabe]").setInputFiles(NOTIZEN);
  await p.waitForFunction(() => !document.querySelector("[data-ladeanzeige]") && /27 Dateien|27 im Eingang/.test(document.body.innerText), null, { timeout: 120000 }).catch(() => {});
  await p.evaluate(() => { location.hash = "sortieren"; }); await p.waitForTimeout(600);
  return { k, p, fehler };
}
const info = (p) => p.locator("[data-ki-info]").innerText().catch(() => "");
async function direkt(p, warte = /Vorschläge|unterbrochen|Keine Vorschläge|Nicht gesendet/) {
  await p.locator("[data-ki-direkt]").first().click().catch(() => {});
  await p.waitForFunction((re) => !document.querySelector("[data-ki-direkt-lauf]") && new RegExp(re).test(document.querySelector("[data-ki-info]")?.textContent || ""), warte.source, { timeout: GEGEN ? 8000 : 60000 }).catch(() => {});
  await p.waitForTimeout(400);
  return info(p);
}
try {
  console.log("T/A: 27 Briefe – Teile zu höchstens 12, abgeschnittene Antwort");
  { const { k, p, fehler } = await seite("abgeschnitten");
    const t = await direkt(p);
    const fr = await p.evaluate(() => window.__fragen);
    const erste = fr.filter((n, i) => i === 0 || fr[i - 1] !== undefined).slice(0); // alle Fragen
    soll(`T: höchstens 12 Briefe je Anfrage (${fr.join(", ")})`, fr.length > 0 && Math.max(...fr) <= 12);
    soll(`A: abgeschnittene Antwort einmal je Teil nachgefordert, Rest ohne Plan steht in der Schlusszeile („${t.trim().slice(0, 120)}“)`, fr.length >= 6 && /ohne Plan/.test(t));
    await foto(p, "ki-direkt-abgeschnitten", "[data-ki-info]");
    soll("Keine Fehler in der Seite", fehler.length === 0, fehler.slice(0, 2).join(" | ")); void erste;
    await k.close(); }
  console.log("L: Leck-Wächter der Akte hält zurück");
  { const { k, p } = await seite("leck");
    const t = await direkt(p);
    soll(`L: Grund des Leck-Wächters steht in der bleibenden Schlusszeile („${t.trim().slice(0, 120)}“)`, /Erika Beispiel/.test(t) && /Keine Vorschläge|nicht gesendet|Nicht gesendet/.test(t));
    await k.close(); }
  for (const f of ["429", "500"]) {
    console.log(`F: Fehler ${f} der Hülle`);
    const { k, p } = await seite(f);
    const t = await direkt(p);
    soll(`F ${f}: bleibende Zeile mit Grund und nächstem Schritt („${t.trim().slice(0, 110)}“)`, new RegExp(f).test(t) && /noch einmal|erneut/i.test(t));
    await p.waitForTimeout(1500);
    soll(`F ${f}: Zeile steht nach 1,5 s noch`, new RegExp(f).test(await info(p)));
    if (f === "429") await foto(p, "ki-direkt-fehler", "[data-ki-info]");
    await k.close();
  }
  for (const f of ["leer", "kaputt"]) {
    console.log(`E: Antwort ${f}`);
    const { k, p } = await seite(f);
    const t = await direkt(p);
    soll(`E ${f}: „Keine Vorschläge von Claude …“ mit Grund („${t.trim().slice(0, 110)}“)`, /Keine Vorschläge von Claude/.test(t) && /(nichts geantwortet|kein lesbarer Plan)/.test(t));
    await k.close();
  }
  console.log("N: Neuladen mitten im Lauf");
  { const { k, p } = await seite("haengt");
    await p.locator("[data-ki-direkt]").first().click().catch(() => {});
    await p.waitForSelector("[data-ki-direkt-lauf]", { timeout: GEGEN ? 8000 : 30000 }).catch(() => {});
    await p.evaluate(() => sessionStorage.setItem("probe-fall", "gut"));
    await p.reload(); await p.waitForTimeout(1500);
    await p.evaluate(() => { location.hash = "sortieren"; }); await p.waitForTimeout(800);
    const t = await info(p);
    soll(`N: nach dem Neuladen „wurde unterbrochen … noch einmal“ („${t.trim().slice(0, 120)}“)`, /unterbrochen/.test(t) && /noch einmal/.test(t));
    await foto(p, "ki-direkt-unterbrochen", "[data-ki-info]");
    await k.close(); }
  console.log("Gut: alles kommt an");
  { const { k, p } = await seite("gut");
    const t = await direkt(p);
    const zeilen = await p.locator("[data-ki-zeile]").count();
    soll(`Gut: 27 Vorschläge aus 3 Aufträgen („${t.trim().slice(0, 90)}“)`, zeilen === 27 && /27 Vorschläge aus 3 Aufträgen/.test(t));
    await k.close(); }
} finally { await browser.close(); server.close(); }
console.log(`\nDirekt mit Claude – nie still: ${gruen} grün · ${rot} rot`);
process.exit(rot > 0 ? 1 : 0);
