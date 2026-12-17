// Gesundheitsriegel (HS4 17.12.2026, Entscheidung 123): Unterlagen OHNE Arzt, aber mit Krankheit/Behinderung, bleiben zurück;
// „Befund“ allein nicht (Kfz-, Bau-, Baumgutachten gehen mit), Röntgen in der Tier-/Pferdepraxis nicht. Nur erfundene Beispiele.
//   node scripts/run-gesund-tests.mjs                         → grün (src/gesundheit.ts)
//   node scripts/run-gesund-tests.mjs --wurzel <alter Stand>  → Gegenprobe: muss ROT werden (exit 1); ältere Stände ohne
//                                                               src/gesundheit.ts: die Regel wird aus src/ki-sortieren.tsx gelesen
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const G = args.includes("--wurzel");
const wurzel = G ? resolve(args[args.indexOf("--wurzel") + 1]) : resolve(new URL("..", import.meta.url).pathname);
let datei = join(wurzel, "src/gesundheit.ts"), tmp = "";
if (!existsSync(datei)) {
  const s = readFileSync(join(wurzel, "src/ki-sortieren.tsx"), "utf8");
  const a = s.indexOf("const GESUND_ART"), e = s.indexOf("|| au; };", a);
  if (a < 0 || e < 0) throw new Error("Regel im alten Stand nicht gefunden");
  tmp = mkdtempSync(join(tmpdir(), "gesund-alt-"));
  datei = join(tmp, "gesundheit.ts");
  writeFileSync(datei, s.slice(a, e + "|| au; };".length));
}
const { istGesundheit } = await import(pathToFileURL(datei).href);
if (tmp) rmSync(tmp, { recursive: true, force: true });

const d = (text, art = "Brief", bereich = "Unklar") => ({ volltext: text, kopfText: text.slice(0, 800), felder: { schriftstueck: { wert: art }, kategorie: { wert: bereich, quelle: "regel" } } });
let gruen = 0, rot = 0;
const soll = (name, bed) => { if (bed) { gruen++; console.log(`🟢 ${name}`); } else { rot++; console.log(`🔴 ${name}`); } };

console.log("Positiv (6): ohne Arzt, mit Krankheit/Behinderung → bleibt zurück");
soll("Versorgungsamt: Grad der Behinderung 50", istGesundheit(d("Landesamt für Soziales\nBescheid nach dem SGB IX\nDer Grad der Behinderung (GdB) beträgt ab 01.03.2026 50.", "Bescheid")));
soll("Schule: Nachteilsausgleich wegen ADHS", istGesundheit(d("Gesamtschule Beispielstadt\nAntrag auf Nachteilsausgleich\nFür Ihren Sohn wird wegen ADHS eine Zeitverlängerung von 25 % gewährt.")));
soll("Rentenversicherung: Rente wegen voller Erwerbsminderung", istGesundheit(d("Deutsche Rentenversicherung Beispiel\nRente wegen voller Erwerbsminderung\nIhr Antrag vom 02.02.2026 wird bewilligt.", "Bescheid")));
soll("Jugendamt: Schulbegleitung bei Autismus", istGesundheit(d("Stadt Beispielstadt – Jugendamt\nEingliederungshilfe\nDie Kosten der Schulbegleitung wegen Autismus-Spektrum-Störung werden übernommen.", "Bescheid")));
soll("Arbeitgeber: Betriebliches Eingliederungsmanagement nach Depression", istGesundheit(d("Beispiel Logistik GmbH\nEinladung zum Betrieblichen Eingliederungsmanagement\nNach Ihrer längeren Abwesenheit wegen einer Depression möchten wir mit Ihnen sprechen.")));
soll("Sanitätshaus: Inkontinenzmaterial", istGesundheit(d("Sanitätshaus Beispiel GmbH\nLieferschein\nInkontinenzvorlagen, 4 Packungen\nZuzahlung 10,00 EUR", "Rechnung")));

console.log("Negativ (4): „Befund“ allein, Gutachten, Röntgen beim Pferd → geht mit");
soll("Kfz-Gutachten mit „Befund“ (Art Befund)", !istGesundheit(d("Kfz-Sachverständigenbüro Beispiel\nGutachten zum Unfallschaden\nBefund: Stoßfänger vorn eingedrückt, Scheinwerfer gebrochen.\nUntersuchung des Fahrzeugs am 04.11.2026", "Befund")));
soll("Baugutachten: Befund Feuchtigkeit", !istGesundheit(d("Ingenieurbüro Beispiel\nBaugutachten Kellerwand\nBefund: Feuchtigkeit bis 80 cm, Behandlung mit Horizontalsperre empfohlen.", "Befund")));
soll("Baumgutachten: Diagnose Pilzbefall", !istGesundheit(d("Baumpflege Beispiel\nBaumgutachten Linde\nDiagnose: Pilzbefall am Stammfuß, Befund nach Untersuchung mit Resistograph.\nBehandlung: Kronenschnitt.")));
soll("Pferdepraxis: Röntgen", !istGesundheit(d("Pferdepraxis am Deich\nRechnung Nr. 4711\nRöntgen Vorderbein, Befund ohne Besonderheiten\n120,00 EUR", "Rechnung")));

console.log(`\nGesundheitsriegel: ${gruen} grün, ${rot} rot`);
if (G) { console.log(rot >= 3 ? "Gegenprobe: ROT wie erwartet" : "Gegenprobe NICHT rot"); process.exit(rot >= 3 ? 1 : 0); }
process.exit(rot ? 1 : 0);
