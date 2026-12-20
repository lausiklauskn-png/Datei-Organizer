// 2.28.131 (HS5/Klaus 20.12.2026): Titelmuster – feste und wechselnde Teile aus einem umbenannten Titel, für dieselbe Gruppe aus deren eigenen Angaben.
// Meister im Organizer-Kern; die Familienakte zieht lib/titelmuster.ts byte-gleich nach. Alles erfunden.
//   node scripts/run-titelmuster-tests.mjs                → grün
//   node scripts/run-titelmuster-tests.mjs --wurzel <alt> → Gegenprobe (Stand ohne Titelmuster): muss ROT werden
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const args = process.argv.slice(2);
const wurzel = args.includes("--wurzel") ? resolve(args[args.indexOf("--wurzel") + 1]) : resolve(new URL("..", import.meta.url).pathname);
let T = null; try { T = await import(pathToFileURL(`${wurzel}/lib/titelmuster.ts`).href); } catch { /* alter Stand */ }
let gruen = 0, rot = 0;
const soll = (t, b, mehr = "") => { if (b) { gruen++; console.log(`🟢 ${t}`); } else { rot++; console.log(`🔴 ${t}${mehr ? ` – ${mehr}` : ""}`); } };
const lern = (t, d) => T?.titelMusterLernen?.(t, d) ?? null, aus = (m, d) => (m && T?.titelAusMuster?.(m, d)) ?? null;
const ka = { art: "Kontoauszug", absender: "Klaus Probemann", datum: "2015-03-31" };
{ const m = lern("Kontoauszug · Santander · 03/2015", ka);
  soll("„Kontoauszug · Santander · 03/2015“: Art und Datum wechseln, „Santander“ bleibt fest (Absender war falsch)", aus(m, { ...ka, datum: "2015-04-30" }) === "Kontoauszug · Santander · 04/2015", JSON.stringify(m));
  soll("Datum fehlt → kein Titel (dieser Brief wird nicht umbenannt)", aus(m, { art: "Kontoauszug" }) === null); }
{ const m = lern("Gehalt März 2015 – Probhandel", { art: "Gehaltsabrechnung", absender: "Probhandel KG", datum: "2015-03-31" });
  soll("„Gehalt März 2015 – Probhandel“ → „Gehalt April 2015 – Probhandel“ (Monat ausgeschrieben)", aus(m, { art: "Gehaltsabrechnung", absender: "Probhandel KG", datum: "2015-04-30" }) === "Gehalt April 2015 – Probhandel", JSON.stringify(m)); }
{ const m = lern("Stadtwerke Probestadt · Abschlag 31.03.2015", { art: "Rechnung", absender: "Stadtwerke Probestadt", datum: "2015-03-31" });
  soll("Absender und volles Datum wechseln", aus(m, { art: "Rechnung", absender: "Stadtwerke Probestadt", datum: "2015-06-30" }) === "Stadtwerke Probestadt · Abschlag 30.06.2015", JSON.stringify(m)); }
soll("ohne wechselnden Teil kein Muster (dann kein Angebot)", T && lern("Meine wichtigen Papiere", ka) === null);
soll("nur ganze Zahlen: „20150“ enthält „2015“ nicht als Datum", T && lern("Vorgang 20150 · Bank", { art: "Brief", datum: "2015-03-31" }) === null);
soll("gleicheGruppe: gleiche Art + gleicher Absender bzw. gemeinsame Kennung; andere Art nie",
  !!T?.gleicheGruppe && T.gleicheGruppe({ art: "Kontoauszug", absender: "Probebank eG" }, { art: "Kontoauszug", absender: "Probebank  eG" }) && T.gleicheGruppe({ art: "Kontoauszug", kennungen: ["k1"] }, { art: "Kontoauszug", absender: "x", kennungen: ["k1"] })
  && !T.gleicheGruppe({ art: "Kontoauszug", absender: "Probebank eG" }, { art: "Rechnung", absender: "Probebank eG" }));
console.log(`\nTitelmuster (2.28.131): ${gruen} grün, ${rot} rot`);
process.exit(rot ? 1 : 0);
