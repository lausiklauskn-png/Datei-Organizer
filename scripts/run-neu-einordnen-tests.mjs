// 2.28.125 (HS5/Klaus 18.12.): Gehaltsabrechnungen aus dem Nachtlauf behielten nach dem Update die alten Werte (eigener Name als „bekannter Absender“,
// Eintritt als Datum, Verpflegung als Betrag, „Vertragsnummer: Pers“). Erfundene Daten, Aufbau wie Klaus' Abrechnung 2002.
//  1 neuEinordnen: Absender = Arbeitgeber, Datum = Abrechnungsmonat, Betrag = Auszahlung, Nummer nur mit Ziffer – Bestätigtes bleibt
//  2 eigener Name (aus der Akte bzw. Empfänger „Herrn …“) wird nie gelernt, nie „bekannter Absender“, Lernregeln darauf werden verworfen
//   node scripts/run-neu-einordnen-tests.mjs                        → grün
//   node scripts/run-neu-einordnen-tests.mjs --wurzel <alter Stand> → Gegenprobe: muss ROT werden (exit 1)
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const args = process.argv.slice(2);
const wurzel = args.includes("--wurzel") ? resolve(args[args.indexOf("--wurzel") + 1]) : resolve(new URL("..", import.meta.url).pathname);
const S = await import(pathToFileURL(`${wurzel}/lib/siebe.ts`).href);
const L = await import(pathToFileURL(`${wurzel}/lib/lernen.ts`).href);
let gruen = 0, rot = 0;
const soll = (name, bed, mehr = "") => { if (bed) { gruen++; console.log(`🟢 ${name}`); } else { rot++; console.log(`🔴 ${name}${mehr ? ` – ${mehr}` : ""}`); } };
const ABR = `Herrn
Erik Beispiel
Lindenweg 4
12345 Beispielstadt
Abrechnung der Brutto-Netto-Bezüge  November 2002
Pers.-Nr. 0815   Eintritt 19.08.2002   Steuerklasse 1   Betriebsstätte Muster Spedition GmbH Beispielstadt
Vertragsnummer: Pers.-Nr. siehe oben
Lohnart Bezeichnung                Betrag
1000 Gehalt                         2.556,46 EUR
Gesamt-Brutto                       2.556,46 EUR
Lohnsteuer                            412,08 EUR
Krankenversicherung                   185,34 EUR
Rentenversicherung                    243,86 EUR
Aufgelaufene Jahreswerte   Netto-Verdienst                       1.692,54 EUR
Gesamt-Brutto 8.904,12 EUR   Netto-Bezüge / Netto-Abzüge
Auszahlung ** 5.703,73 EUR   Mehraufwendung für Verpflegung        107,31 EUR
Summe Netto Be-/Abzüge                 107,31 EUR
Auszahlung   3.520,21 DM          Auszahlung   1.799,85 EUR
Beispielstadt, 26.11.2002`;
const W = (wert, sicher, grund, quelle = "regel") => ({ wert, sicher, grund, quelle });
// so stand die Datei nach dem Nachtlauf mit dem alten Kern im Speicher (Klaus' Fall, Werte erfunden)
const alt = { pfad: "Scans/_Organizer-Arbeit/scan_0007 – Brief 2 von 5.pdf", name: "scan_0007 – Brief 2 von 5.pdf", art: "pdf", groesse: 1, geaendert: 0, stufe: 5,
  // HS5 08:04: Klaus hatte sie über „Alles übernehmen“/Haken bestätigt – alle Felder „von dir bestätigt“
  kopfText: ABR.slice(0, 1500), volltext: ABR, bestaetigt: { kategorie: true, schriftstueck: true, absender: true, datum: true, betrag: true, betrifft: true },
  felder: { schriftstueck: W("Abrechnung", true, "von dir bestätigt", "du"), kategorie: W("Rente, Arbeit & Sozialversicherung", true, "von dir bestätigt", "du"),
    absender: W("Erik Beispiel", true, "von dir bestätigt", "du"), datum: W("2002-08-19", true, "von dir bestätigt", "du"),
    betrag: W("107,31 €", true, "von dir bestätigt", "du"), betrifft: W("Herr Erik Beispiel", true, "von dir bestätigt", "du"),
    nummern: [{ art: "Vertragsnummer", wert: "Pers" }] } };
const regel = { wenn: { absender: "Erik Beispiel" }, feld: "kategorie", dann: "Rente, Arbeit & Sozialversicherung", anzahl: 3, stimmen: { "Rente, Arbeit & Sozialversicherung": 3 } };
const imText = (t) => ({ name: /Erik\s+Beispiel/.test(t), anschrift: false });

for (const mitIch of [false, true]) {
  S.ichSetzen(mitIch ? { name: "Erik Beispiel", imText } : null);
  const was = mitIch ? "mit „ich“ aus der Akte" : "ohne Akte (nur Empfängerfeld)";
  const n = typeof S.neuEinordnen === "function" ? S.neuEinordnen(alt, [regel]) : alt;
  soll(`1 ${was}: Absender = Arbeitgeber, nie der eigene Name (${n.felder.absender?.wert} · ${n.felder.absender?.grund})`, /Muster Spedition/.test(n.felder.absender?.wert || "") && !/Erik|Beispiel$/.test(n.felder.absender?.wert || ""));
  soll(`1 ${was}: Datum = Abrechnungsmonat (${n.felder.datum?.wert} · ${n.felder.datum?.grund})`, n.felder.datum?.wert === "2002-11-30");
  soll(`1 ${was}: Betrag = Auszahlung (${n.felder.betrag?.wert})`, n.felder.betrag?.wert === "1.799,85 €");
  soll(`1 ${was}: keine Nummer ohne Ziffer (${JSON.stringify(n.felder.nummern)})`, !(n.felder.nummern || []).some((x) => !/\d/.test(x.wert)));
  soll(`1 ${was}: Bestätigtes bleibt (Bereich „von dir“, ${n.felder.kategorie?.quelle})`, n.felder.kategorie?.quelle === "du" && n.bestaetigt?.kategorie === true);
}
{ S.ichSetzen(null);
  const n = S.neuEinordnen(alt, [regel]);
  soll(`1: ersetzte bestätigte Werte stehen in neuEingeordnet (${(n.neuEingeordnet || []).map((x) => x.feld).join(", ")})`, ["absender", "datum", "betrag"].every((f) => (n.neuEingeordnet || []).some((x) => x.feld === f)));
  soll(`1: richtig Bestätigtes bleibt (Art „${n.felder.schriftstueck?.wert}“ von dir)`, n.felder.schriftstueck?.quelle === "du");
  const hand = { ...alt, felder: { ...alt.felder, absender: W("Muster Sonderweg AG", true, "von dir korrigiert (vorher „Erik Beispiel“)", "du") } };
  const h = typeof S.neuEinordnen === "function" ? S.neuEinordnen(hand, [regel]) : hand;
  soll(`1: per Stift geänderter Absender bleibt (${h.felder.absender?.wert})`, h.felder.absender?.wert === "Muster Sonderweg AG" && h.felder.datum?.wert === "2002-11-30"); }
// 2 Lernen und Lernregeln
S.ichSetzen({ name: "Erik Beispiel", imText });
const k = { zeit: "2026-12-18T08:00:00Z", pfad: alt.pfad, feld: "kategorie", von: "Abrechnung", zu: "Rente, Arbeit & Sozialversicherung", bestaetigt: true };
const gelernt = L.lernen([], alt, k);
soll(`2: nach dem eigenen Namen als Absender wird nicht gelernt (${gelernt.length} Regeln)`, gelernt.length === 0);
const d = { ...alt, felder: { ...alt.felder, absender: W("Erik Beispiel", false, "Briefkopf") } };
L.absenderAusGelerntem(d, [regel]);
soll(`2: eigener Name wird kein „bekannter Absender“ (${d.felder.absender.grund})`, !/bekannter Absender/.test(d.felder.absender.grund));
const ohne = typeof L.regelnOhneEigene === "function" ? L.regelnOhneEigene([regel, { ...regel, wenn: { absender: "Muster Spedition GmbH" } }]) : [regel];
soll(`2: Lernregeln auf den eigenen Namen werden verworfen, andere bleiben (${ohne.map((r) => r.wenn.absender).join(", ")})`, ohne.length === 1 && /Muster/.test(ohne[0].wenn.absender));
const fremd = { ...alt, volltext: "Stadtwerke Beispielstadt GmbH\nHerrn\nErik Beispiel\nRechnung Strom", kopfText: "Stadtwerke Beispielstadt GmbH\nHerrn\nErik Beispiel\nRechnung Strom", felder: { ...alt.felder, absender: W("Stadtwerke Beispielstadt GmbH", true, "Briefkopf") } };
S.ichSetzen(null);
const ohneAkte = typeof L.regelnOhneEigene === "function" ? L.regelnOhneEigene([regel, { ...regel, wenn: { absender: "Muster Spedition GmbH" } }], [ABR]) : [regel];
soll(`2 ohne Akte: Lernregel auf den Empfänger eines Briefs der Liste wird verworfen (${ohneAkte.map((r) => r.wenn.absender).join(", ")})`, ohneAkte.length === 1 && /Muster/.test(ohneAkte[0].wenn.absender));
S.ichSetzen({ name: "Erik Beispiel", imText });
soll(`2: ein echter Absender wird weiter gelernt`, L.lernen([], fremd, k).length >= 1);

console.log(`\nNeu einordnen: ${gruen} grün · ${rot} rot`);
process.exit(rot ? 1 : 0);
