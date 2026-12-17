// Funde der unabhängigen Prüfung (17.12.2026), Maske – nur erfundene Beispiele.
//  Punkt 1: Meldebescheinigung (Feld⏎Wert) und „BLZ 123 456 78 Kto 1234567“ → nichts im Klartext außer evtl. Straße
//  Punkt 2: Fachwort neben einem Namen („Arbeitnehmer Tore Sandmoor“, „Tore Sandmoor Steuerklasse“) → Name verdeckt, Fachwort lesbar
//  Punkt 10: Begriffe bleiben lesbar („Fristlose Kündigung“, „Ärztliches Attest“, „Jobcenter Beispielstadt“)
//   node scripts/run-maske-funde-tests.mjs                        → grün
//   node scripts/run-maske-funde-tests.mjs --wurzel <alter Stand> → Gegenprobe (lib/ + Maske eines alten Stands): muss ROT werden (exit 1)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const wurzel = args.includes("--wurzel") ? resolve(args[args.indexOf("--wurzel") + 1]) : resolve(new URL("..", import.meta.url).pathname);
const G = args.includes("--wurzel");
const { auftragMaskierenBreit } = await import(pathToFileURL(`${wurzel}/lib/maske-breit.ts`).href);
const welt = {};
new Function("window", "self", "globalThis", readFileSync(`${wurzel}/src/public/vendor/maske/25_pseudonym.js`, "utf8"))(welt, welt, welt);
const p = welt.SbkimPseudonym || globalThis.SbkimPseudonym;
let gruen = 0, rot = 0;
const soll = (name, bed, mehr = "") => { if (bed) { gruen++; console.log(`🟢 ${name}`); } else { rot++; console.log(`🔴 ${name}${mehr ? ` – ${mehr}` : ""}`); } };
const wort = (t, w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(t);
const mask = (text) => auftragMaskierenBreit(p, [{ kennung: "D01", pfad: "a", art: "text", text, fassung: "", funde: 0, unsicher: [], leck: null, schon: false }], { verdecken: [], bleibt: [] }, {}).stuecke[0].fassung || "";

// Punkt 1
const melde = mask("Meldebescheinigung zur Sozialversicherung\nName, Vorname\nSandmoor, Tore\nGeburtsname\nWiekhoff\nStraße, Hausnummer\nLindenallee 14\nPostleitzahl, Wohnort\n54321 Probehausen\nGeburtsort\nBeispielhausen\nGeburtsdatum\n08.11.68\nVersicherungsnummer\n12 081168 S 123\nBankverbindung BLZ 123 456 78 Kto 1234567");
const durch1 = ["Sandmoor", "Tore", "Wiekhoff", "Beispielhausen", "08.11.68", "081168", "123 456 78", "1234567"].filter((g) => wort(melde, g));
soll("Punkt 1: Meldebescheinigung Feld⏎Wert und BLZ/Kto – nichts im Klartext (außer evtl. Straße)", durch1.length === 0, `durch: ${durch1.join(", ")} | ${melde.replace(/\n/g, " ⏎ ").slice(0, 300)}`);
soll("Punkt 1: Feldnamen bleiben lesbar (Geburtsname, Geburtsort, Versicherungsnummer)", ["Geburtsname", "Geburtsort", "Versicherungsnummer"].every((w) => wort(melde, w)));

// Punkt 2
const a = mask("Lohnabrechnung März\nArbeitnehmer Tore Sandmoor\nPersonalnummer 4711\nTore Sandmoor Steuerklasse III\nAuszahlung 2.100,00");
soll("Punkt 2: „Arbeitnehmer Tore Sandmoor“ / „Tore Sandmoor Steuerklasse“ – Name verdeckt", !wort(a, "Sandmoor") && !wort(a, "Tore"), a.replace(/\n/g, " ⏎ "));
soll("Punkt 2: Fachwörter daneben bleiben lesbar (Arbeitnehmer, Steuerklasse)", wort(a, "Arbeitnehmer") && wort(a, "Steuerklasse"), a.replace(/\n/g, " ⏎ "));

// Punkt 10
const b = mask("Fristlose Kündigung des Mietverhältnisses\nÄrztliches Attest liegt bei\nJobcenter Beispielstadt\nIhr Zeichen 12/34");
const weg = ["Fristlose Kündigung", "Ärztliches Attest", "Jobcenter Beispielstadt"].filter((w) => !wort(b, w));
soll("Punkt 10: Begriffe bleiben lesbar (Fristlose Kündigung, Ärztliches Attest, Jobcenter Beispielstadt)", weg.length === 0, `verdeckt: ${weg.join(", ")} | ${b.replace(/\n/g, " ⏎ ")}`);

console.log(`Maske (Funde 1/2/10)${G ? " Gegenprobe" : ""}: ${gruen} grün, ${rot} rot`);
if (G) { console.log(`Gegenprobe: ${rot} ROT (erwartet ≥ 1)`); process.exit(rot >= 1 ? 1 : 0); }
process.exit(rot ? 1 : 0);
