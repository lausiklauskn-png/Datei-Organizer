// Gemeinsames Stapel-Werkzeug (stapel-werkzeug/): kein App-Name im Paket, Herkunft gepinnt.
//   node tools/stapel-werkzeug-pruefen.mjs              → grün, wenn kein App-Name vorkommt und jede Datei ihrem Pin entspricht
//   node tools/stapel-werkzeug-pruefen.mjs --pinnen     → Pin neu schreiben (nach einer gewollten Änderung im Paket)
//   node tools/stapel-werkzeug-pruefen.mjs --gegenprobe → legt eine Datei mit App-Name ins Paket – die Prüfung muss ROT werden (exit 0, wenn rot)
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync, unlinkSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAKET = path.join(root, "stapel-werkzeug"), PIN = path.join(PAKET, "HERKUNFT.json");
const NAMEN = /Familienakte|Private Akte|Datei-Organizer|Private Brain/;
const args = process.argv.slice(2);
const alle = (d) => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? alle(p) : [p]; });
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const rel = (p) => path.relative(PAKET, p).split(path.sep).join("/");

function pruefen() {
  const fehler = [];
  for (const p of alle(PAKET)) { if (p === PIN) continue; readFileSync(p, "utf8").split("\n").forEach((z, i) => { if (NAMEN.test(z)) fehler.push(`${rel(p)}:${i + 1}: App-Name im Paket – „${z.trim().slice(0, 80)}“`); }); }
  if (existsSync(PIN)) {
    const pin = JSON.parse(readFileSync(PIN, "utf8"));
    for (const [f, h] of Object.entries(pin.dateien)) { const p = path.join(PAKET, f); if (!existsSync(p)) fehler.push(`${f}: fehlt`); else if (sha(p) !== h) fehler.push(`${f}: Prüfsumme ≠ Pin (gewollt? node tools/stapel-werkzeug-pruefen.mjs --pinnen)`); }
    for (const p of alle(PAKET)) if (p !== PIN && !pin.dateien[rel(p)]) fehler.push(`${rel(p)}: nicht gepinnt`);
  } else fehler.push("HERKUNFT.json fehlt");
  return fehler;
}

if (args.includes("--pinnen")) {
  const alt = existsSync(PIN) ? JSON.parse(readFileSync(PIN, "utf8")) : {};
  const dateien = Object.fromEntries(alle(PAKET).filter((p) => p !== PIN).sort().map((p) => [rel(p), sha(p)]));
  writeFileSync(PIN, JSON.stringify({ ...alt, dateien }, null, 1) + "\n");
  console.log(`Stapel-Werkzeug: ${Object.keys(dateien).length} Dateien gepinnt`);
  process.exit(0);
}
if (args.includes("--gegenprobe")) {
  const falle = path.join(PAKET, "ui", "zz-gegenprobe.ts");
  writeFileSync(falle, "export const NAME = \"Familienakte\";\n");
  let f; try { f = pruefen(); } finally { unlinkSync(falle); }
  if (!f.some((x) => x.includes("App-Name"))) { console.error("✗ Gegenprobe blieb grün – die Namensprüfung greift nicht"); process.exit(1); }
  console.log(`🟢 Gegenprobe wie erwartet ROT (${f.length})`); process.exit(0);
}
const f = pruefen();
if (f.length) { console.error(f.map((x) => `✗ Stapel-Werkzeug: ${x}`).join("\n")); process.exit(1); }
const pin = JSON.parse(readFileSync(PIN, "utf8"));
console.log(`🟢 Stapel-Werkzeug: ${Object.keys(pin.dateien).length} Dateien, kein App-Name, Pin stimmt (Ausgangsstand ${pin.ausgang?.quelle || "?"} @ ${String(pin.ausgang?.commit || "?").slice(0, 7)})`);
