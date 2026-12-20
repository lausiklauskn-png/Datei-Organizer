// 0.4.47 (HS5/Klaus 20.12.2026, wie FA #444 useNahGross): der Griff der Seitenleiste war am Tablet (geteilter Bildschirm) und am Handy kaum zu fassen.
// Jetzt: unsichtbare Tippfläche ≥ 44 px nach außen, nah (Maus/Stift ≈ 40 px) bzw. gefasst (Finger) sichtbar größer, senkrecht verschiebbar (ab 6 px,
// ein Tipp öffnet wie bisher), Lage gemerkt, bleibt ganz im Fenster, ohne Nähe so schmal wie bisher.
//   node tests/griff-probe.mjs                         → grün
//   node tests/griff-probe.mjs --wurzel <alter Stand>  → Gegenprobe: muss ROT werden
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const WURZEL = process.argv.includes("--wurzel") ? process.argv[process.argv.indexOf("--wurzel") + 1] : fileURLToPath(new URL("..", import.meta.url));
const TYP = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".wasm": "application/wasm" };
const server = createServer(async (req, res) => { try { let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, ""); if (p.includes("..")) throw 0; let f = join(WURZEL, p); if ((await stat(f)).isDirectory()) f = join(f, "index.html"); res.writeHead(200, { "content-type": TYP[extname(f)] || "application/octet-stream" }); res.end(await readFile(f)); } catch { res.writeHead(404); res.end(); } });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/app/`;
let gruen = 0, rot = 0;
const soll = (name, bed, mehr = "") => { if (bed) { gruen++; console.log(`  ✓ ${name}`); } else { rot++; console.log(`  ✗ ROT: ${name}${mehr ? ` – ${mehr}` : ""}`); } };
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 740 } });
  const p = await ctx.newPage();
  await p.goto(basis); await p.waitForSelector("[data-leiste-griff]");
  const griff = p.locator("[data-leiste-griff]");
  const r0 = await griff.boundingBox();
  await p.mouse.move(20, 20);
  soll("ohne Nähe so schmal wie bisher (18 × 76)", Math.round(r0.width) === 18 && Math.round(r0.height) === 76, JSON.stringify(r0));
  // unsichtbare Tippfläche: 20 px links vom sichtbaren Griff trifft noch den Griff
  const tx = r0.x - 20, ty = r0.y + r0.height / 2;
  const trifft = await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest("[data-leiste-griff]"), [tx, ty]);
  soll("unsichtbare Tippfläche ≥ 44 px nach außen", trifft);
  await p.mouse.move(r0.x - 30, ty); await p.waitForTimeout(200);
  const r1 = await griff.boundingBox();
  soll("Maus auf 30 px heran → sichtbar größer (data-nah)", await griff.getAttribute("data-nah") === "ja" && r1.width >= 26 && r1.height >= 110, JSON.stringify(r1));
  await p.mouse.move(20, 20); await p.waitForTimeout(200);
  soll("Maus weg → wieder schmal", await griff.getAttribute("data-nah") === null && Math.round((await griff.boundingBox()).width) === 18);
  // Finger fasst zu (ohne Hover) → data-fasst
  const fasst = await p.evaluate(() => { const g = document.querySelector("[data-leiste-griff]"); g.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch", pointerId: 7, button: 0, clientX: 380, clientY: 370 })); const an = g.dataset.fasst === "ja"; document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "touch", pointerId: 7 })); return an && g.dataset.fasst === undefined; });
  soll("Finger fasst zu → größer, losgelassen → wieder klein (data-fasst)", fasst);
  // Ziehen nach unten: verschiebt, öffnet nicht, gemerkt
  const m = { x: r0.x + 9, y: r0.y + 38 };
  await p.mouse.move(m.x, m.y); await p.mouse.down(); await p.mouse.move(m.x, m.y + 60, { steps: 6 }); await p.mouse.move(m.x, m.y + 120, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(150);
  const zu = await p.locator("[data-seitenleiste=zu]").count();
  const r2 = await griff.boundingBox();
  soll("senkrecht gezogen (120 px) → verschoben, nicht geöffnet", zu === 1 && Math.abs((r2.y + r2.height / 2) - (r0.y + r0.height / 2) - 120) <= 6, JSON.stringify(r2));
  soll("Lage gemerkt", Math.abs(Number(await p.evaluate(() => localStorage.getItem("do-seitenleiste-lage-v1"))) - 120) <= 6);
  await p.mouse.move(20, 20);
  await p.reload(); await p.waitForSelector("[data-leiste-griff]");
  const r3 = await griff.boundingBox();
  soll("nach Neuladen an derselben Stelle", Math.abs((r3.y + r3.height / 2) - (r2.y + r2.height / 2)) <= 6, JSON.stringify(r3));
  // weit nach unten → bleibt ganz im Fenster
  await p.mouse.move(r3.x + 9, r3.y + 38); await p.mouse.down(); await p.mouse.move(r3.x + 9, 2000, { steps: 10 }); await p.mouse.up();
  await p.mouse.move(20, 20); await p.waitForTimeout(150);
  const r4 = await griff.boundingBox();
  soll("bleibt ganz im Fenster", r4.y >= 0 && r4.y + r4.height <= 740, JSON.stringify(r4));
  // Tipp ohne Bewegung öffnet wie bisher
  await griff.click(); await p.waitForTimeout(100);
  soll("Tipp ohne Bewegung öffnet die Seitenleiste", await p.locator("[data-seitenleiste=offen]").count() === 1);
} finally { await browser.close(); server.close(); }
console.log(`\nGriff-Probe: ${gruen} grün, ${rot} rot`);
process.exit(rot ? 1 : 0);
