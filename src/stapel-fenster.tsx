// Stapeltrennung im Datei-Organizer als Schritt ③ (A2', 0.4.42): sobald beim Holen eine PDF dabei ist, öffnet sich das Stapel-Werkzeug
// (stapel-werkzeug/, byte-gleich aus der Familienakte) im Modus „organizer“. Fotos, Word und Mails gehen direkt weiter.
//  - „Weiter ohne Trennen“ oder Schließen: jede PDF kommt ganz in die Liste – was geholt wurde, geht nie verloren.
//  - Trennen/Zusammenführen: die Teile kommen in die Liste (Text je Teil, keine zweite Texterkennung); sie liegen als Kopie im
//    Gerätespeicher der App (datei-speicher.ts), die Originale im Ordner bleiben unberührt.
//  - „Im Hintergrund vorbereiten“: Lesen und Trennen laufen ohne Fenster; die Teile landen in der Liste des Organizers (nicht in der
//    Akte), die Meldung „Im Organizer ansehen“ führt hin.
//  - „Später weitermachen“: der Stand liegt im Gerätespeicher; „Stapel prüfen“ (Link unter der Ablage) macht dort weiter.
// Eingeordnet wird danach unter „Sortieren“ (kein Einordnen im Werkzeug).
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { StapelWerkzeug } from "../stapel-werkzeug/stapel-pruefen.tsx";
import "./stapel-app.css";
import "../stapel-werkzeug/stapel-pruefen.css";
import "../stapel-werkzeug/pdf-leser.css";
import "../stapel-werkzeug/zusammen.css";
import type { StapelHintergrund, StapelQuelle, StapelTeil, VorhandenesPdf } from "../stapel-werkzeug/anschluss";
import { STAND_FASSUNG, type StapelStand } from "../stapel-werkzeug/kern/stand.ts";
import { teilName } from "../stapel-werkzeug/kern/erkennung.ts";
import { teilText } from "../stapel-werkzeug/kern/index.ts";
import { stapelAnschluss, stapelDiensteDo, standHolen } from "./stapel-anschluss.tsx";
import { kopieHolen, kopienMerken, kopienSchutz } from "./datei-speicher.ts";
import { arbeitAblegen, arbeitLesen } from "./arbeit-ablage.ts";
import { TEIL_ORDNER } from "./stapel-namen.ts";
import type { QuellDatei, Quelle } from "./quellen.ts";
import type { AppZustand, SeitenId } from "./app.tsx";
import { rahmenVorgang } from "./rahmen.ts";

type Auftrag = { art: "eingang"; q: Quelle; liste: QuellDatei[]; dazu: boolean } | { art: "bestand" };
let auftrag: Auftrag | null = null;
const hoerer = new Set<() => void>();
const melden = () => hoerer.forEach((h) => h());
const abo = (h: () => void) => { hoerer.add(h); return () => { hoerer.delete(h); }; };
const istPdfName = (n: string) => /\.pdf$/i.test(n);
/** Sehr große PDFs (über der Text-Grenze, 0.4.3 „Stück für Stück“) gehen ungetrennt durch – sie würden sonst ganz geladen. */
const STAPEL_BIS = 30 * 1024 * 1024; // wie MAX_TEXT_BYTES in lib/einlesen.ts
const fuerStapel = (d: QuellDatei) => istPdfName(d.name) && !d.pfad.startsWith(`${TEIL_ORDNER}/`) && (d.groesse === undefined || d.groesse <= STAPEL_BIS);
/** Beim Holen: enthält die Auswahl eine PDF, übernimmt das Werkzeug (true); sonst liest der Organizer gleich (false). */
export function stapelBeimHolen(q: Quelle, liste: QuellDatei[], dazu: boolean): boolean {
  if (!liste.some(fuerStapel)) return false;
  auftrag = { art: "eingang", q, liste, dazu }; melden(); return true;
}
/** „Stapel prüfen“ (Link unter der Ablage): PDFs wählen oder solche, die schon in der Liste stehen; ein gemerkter Stand geht weiter. */
export function stapelPruefenOeffnen() { auftrag = { art: "bestand" }; melden(); }
const zu = () => { auftrag = null; melden(); };

// ---------- Was zuletzt aus dem Stapel in die Liste kam (Zeile „Weiter: Sortieren ›“, Marke an den Zeilen) ----------
type Bereit = { zahl: number; hintergrund: boolean; stapel?: { nr: number; briefe: number; rest: number } };
let bereit: Bereit | null = null;
const neuePfade = new Set<string>();
/** Pfade, die zuletzt aus dem Stapel kamen – „Sortieren“ hebt sie hervor. */
export const stapelNeu = (pfad: string) => neuePfade.has(pfad);
const bereitMelden = (pfade: string[], hintergrund: boolean) => { for (const p of pfade) neuePfade.add(p); bereit = { zahl: (bereit?.zahl || 0) + pfade.length, hintergrund: hintergrund || !!bereit?.hintergrund }; melden(); };

// ---------- Hintergrund-Lauf (ein Lauf zur Zeit) ----------
type Job = { laeuft: boolean; text: string; briefe: number; fehler?: string };
let job: Job | null = null;
const jobHoerer = new Set<(j: Job | null) => void>();
const jobMelden = () => { jobHoerer.forEach((h) => h(job)); melden(); };
/** PDFs, die auf den Hintergrund-Lauf warten (noch nicht in der Liste): gemerkt, damit sie einen Neustart überstehen. */
const WARTET = "do-stapel-wartet-v1";
type Wartend = { pfad: string; name: string; geaendert: number };
const wartetLesen = (): Wartend[] => { try { const l = JSON.parse(localStorage.getItem(WARTET) || "[]"); return Array.isArray(l) ? l : []; } catch { return []; } };
const wartetSchreiben = (l: Wartend[]) => { try { if (l.length) localStorage.setItem(WARTET, JSON.stringify(l)); else localStorage.removeItem(WARTET); } catch { /* nur diese Sitzung */ } };
/** Für das Aufräumen des Speichers (2.28.121): diese Kopien gehören zu Stapeln, die noch auf den Hintergrund warten. */
export const stapelWartetPfade = (): string[] => wartetLesen().map((w) => w.pfad);
export const stapelWartetLeeren = () => { wartetSchreiben([]); kopienSchutz.clear(); };
const wartetWeg = (pfad: string) => { kopienSchutz.delete(pfad); wartetSchreiben(wartetLesen().filter((w) => w.pfad !== pfad)); };

let zJetzt: AppZustand | null = null;
const tick = () => new Promise<void>((ok) => setTimeout(ok, 90)); // der Liste Zeit geben, den neuen Stand zu zeichnen
/** Eindeutiger Pfad (im Unterordner „Stapel“ für Teile). */
function freierPfad(name: string, belegt: Set<string>, ordner = TEIL_ORDNER) {
  const basis = ordner ? `${ordner}/` : ""; let p = `${basis}${name}`;
  for (let i = 2; belegt.has(p); i++) p = `${basis}${name.replace(/\.pdf$/i, "")}_${i}.pdf`;
  belegt.add(p); return p;
}
/** Ein Teil als Quelldatei, Text aus dem Werkzeug. 2.28.121 (HS2 A2): in den Arbeitsordner neben der Quelle („_Organizer-Arbeit“), gelesen wird
 *  von dort, wenn nötig (nichts bleibt im Arbeitsspeicher); nur wo der Ordner nicht beschreibbar ist, als Kopie im Gerätespeicher. */
export async function alsQuellDatei(t: StapelTeil, belegt: Set<string>, ordner = TEIL_ORDNER, ziel: Quelle | null | undefined = zJetzt?.quelle): Promise<QuellDatei> {
  const bytes = new Uint8Array(await t.datei.arrayBuffer());
  const pfad = freierPfad(t.datei.name, belegt, ordner);
  const geaendert = t.datei.lastModified || Date.now(), name = pfad.split("/").pop()!;
  const imOrdner = await arbeitAblegen(ziel, pfad, bytes);
  if (imOrdner && ziel) { const q = ziel; return { pfad, name, geaendert, groesse: bytes.length, lesen: async () => (await arbeitLesen(q, pfad)) || new Uint8Array(), text: t.text, gemerkt: true }; }
  const r = await kopienMerken([{ pfad, bytes }]);
  return { pfad, name, geaendert, groesse: bytes.length, lesen: async () => bytes, text: t.text, gemerkt: r.gemerkt === 1 };
}
const belegtJetzt = () => new Set((zJetzt?.dateien || []).map((d) => d.pfad));
/** Aktueller Zustand der App (für den Nachtlauf, der außerhalb des Fensters läuft). */
export const zAktuell = () => zJetzt;
export { fuerStapel, STAPEL_BIS };

/** Einen PDF-Stapel lesen, nach dem Vorschlag trennen und als Quelldateien liefern (Nachtlauf). Ganz = das Original mit seinem Text. */
export async function stapelZuBriefen(file: File, name: string, pfad: string, belegt: Set<string>, melde?: (t: string, st?: { seite: number; n: number }) => void, signal?: AbortSignal): Promise<{ neu: QuellDatei[]; ganz: boolean }> {
  const d = stapelDiensteDo;
  const analyse = await d.stapelLesen(file, (t, st) => melde?.(t, st), { signal });
  melde?.("", { seite: analyse.seiten.length, n: analyse.seiten.length }); // auch wenn die Seiten schon gelesen waren
  const teile = analyse.teile, ganz = teile.length === 1 && teile[0].length === analyse.seiten.length;
  const seitenJe = ganz ? [analyse.seiten.map((_, x) => x)] : teile;
  const neu: QuellDatei[] = [];
  if (ganz) { const text = teilText(analyse, seitenJe[0]); neu.push({ pfad, name, geaendert: file.lastModified || Date.now(), groesse: file.size, lesen: async () => new Uint8Array(await file.arrayBuffer()), ...(text.trim() ? { text } : {}) }); }
  else {
    const dateien = await d.stapelTeilen(file, analyse, teile, (nr, anz) => teilName(name, nr, anz));
    for (const [x, datei] of dateien.entries()) neu.push(await alsQuellDatei({ datei, text: teilText(analyse, seitenJe[x] || []), seiten: seitenJe[x] || [] }, belegt));
  }
  void d.stapelVergessen(file);
  return { neu, ganz };
}

/** Teile sofort in die Liste (Fenster über „Stapel prüfen“, fortgesetzter Stand, Hintergrund): der getrennte Stapel verlässt die Liste. */
async function sofortInDieListe(pfad: string, neu: QuellDatei[], ersetzt: boolean, dazu = true, q?: Quelle): Promise<void> {
  const z = zJetzt; if (!z || !neu.length) return;
  await z.einlesenAus(q ? { ...q, dateien: async () => neu } : { art: "auswahl", name: TEIL_ORDNER, dateien: async () => neu }, dazu, { direkt: true });
  await tick();
  if (ersetzt && zJetzt?.dateien.some((d) => d.pfad === pfad)) { zJetzt.entfernen([pfad], "Der getrennte Stapel wurde"); await tick(); }
}

/** Beim Start: PDFs, die beim letzten Mal noch auf den Hintergrund-Lauf warteten, kommen ungetrennt in die Liste. */
export async function stapelOffenNachholen(z: AppZustand): Promise<void> {
  zJetzt = z;
  const offen = wartetLesen(); if (!offen.length || job?.laeuft) return;
  wartetSchreiben([]);
  const neu: QuellDatei[] = [];
  for (const w of offen) { const b = (await kopieHolen(w.pfad)) || (await z.original(w.pfad).catch(() => null)); if (!b || z.dateien.some((d) => d.pfad === w.pfad)) continue; const bytes = new Uint8Array(await b.arrayBuffer()); neu.push({ pfad: w.pfad, name: w.name, geaendert: w.geaendert, groesse: bytes.length, lesen: async () => bytes, gemerkt: true }); }
  // Art des gewählten Ordners behalten (sonst ließe er sich nach dem nächsten Neustart nicht mehr still öffnen).
  const art = (["nativ", "ordner", "test"].includes(z.quelleArt) ? z.quelleArt : "auswahl") as Quelle["art"];
  if (neu.length) await z.einlesenAus({ art, name: z.ordnerName || TEIL_ORDNER, dateien: async () => neu }, z.dateien.length > 0, { direkt: true });
}

export function StapelFenster({ z }: { z: AppZustand }) {
  zJetzt = z;
  const a = useSyncExternalStore(abo, () => auftrag);
  if (!a) return null;
  return <StapelFensterOffen key={a.art === "eingang" ? `e|${a.q.name}|${a.liste.length}` : "bestand"} a={a}/>;
}

function StapelFensterOffen({ a }: { a: Auftrag }) {
  // undefined = wird geholt; null = kein Stand
  const [start, setStart] = useState<StapelStand<File> | null | undefined>(undefined);
  const [holen, setHolen] = useState({ i: 0, n: 0 });
  /** Eingang: was das Werkzeug übergeben hat, je Stapel (Pfad) – beim Schließen kommt alles zusammen in die Liste. */
  const [ergebnis] = useState(() => new Map<string, QuellDatei[]>());
  const [imHintergrund] = useState(() => new Set<string>());
  const [belegt] = useState(() => { const s = belegtJetzt(); if (a.art === "eingang") for (const d of a.liste) s.add(d.pfad); return s; });
  const nachPfad = useMemo(() => new Map(a.art === "eingang" ? a.liste.map((d) => [d.pfad, d]) : []), [a]);

  useEffect(() => {
    let aus = false;
    void (async () => {
      if (a.art === "bestand") { const s = await standHolen().catch(() => null); if (!aus) setStart(s); return; }
      const pdfs = a.liste.filter(fuerStapel), quellen: StapelStand<File>["quellen"] = [];
      for (const [i, d] of pdfs.entries()) {
        if (aus) return; setHolen({ i: i + 1, n: pdfs.length }); rahmenVorgang("do-stapel-holen", { text: `PDFs werden geholt · ${i + 1} von ${pdfs.length}`, wert: i + 1, max: pdfs.length });
        try { quellen.push({ key: d.pfad, name: d.name, datei: new File([await d.lesen() as BlobPart], d.name, { type: "application/pdf", lastModified: d.geaendert }), source: "Datei" }); } catch { /* geht ungetrennt weiter */ }
      }
      rahmenVorgang("do-stapel-holen", null);
      const jetzt = new Date().toISOString();
      if (!aus) setStart({ fassung: STAND_FASSUNG, id: globalThis.crypto?.randomUUID?.() ?? `stand-${Date.now()}`, angelegt: jetzt, geaendert: jetzt, schritt: 0, quellen, k: 0, plaene: [], trennen: null, briefe: [], herkunft: {} });
    })();
    return () => { aus = true; };
  }, [a]);

  /** Arbeitsordner der Briefe: der Ordner, aus dem geholt wird (Eingang), sonst der zuletzt gewählte. */
  const zielQ = a.art === "eingang" ? a.q : zJetzt?.quelle;
  /** Teile eines Stapels: ganz = das Original (mit Text), sonst neue Dateien unter „Stapel/“. */
  const teileAls = async (q: StapelQuelle, teile: StapelTeil[], aufgeteilt: boolean): Promise<{ neu: QuellDatei[]; pfad: string; ersetzt: boolean; schonDa: boolean }> => {
    const pfad = q.itemId || q.key, qd = nachPfad.get(pfad), inListe = !!zJetzt?.dateien.some((d) => d.pfad === pfad);
    if (!aufgeteilt && teile.length === 1) {
      if (qd) return { neu: [teile[0].text.trim() ? { ...qd, text: teile[0].text } : qd], pfad, ersetzt: false, schonDa: false };
      if (inListe) return { neu: [], pfad, ersetzt: false, schonDa: true };
      return { neu: [await alsQuellDatei(teile[0], belegt, "", zielQ)], pfad, ersetzt: false, schonDa: false }; // im Fenster gewählte PDF
    }
    const neu: QuellDatei[] = []; for (const t of teile) neu.push(await alsQuellDatei(t, belegt, TEIL_ORDNER, zielQ));
    return { neu, pfad, ersetzt: true, schonDa: false };
  };
  const uebergeben = async (q: StapelQuelle, teile: StapelTeil[], aufgeteilt: boolean): Promise<string[]> => {
    const r = await teileAls(q, teile, aufgeteilt);
    if (r.schonDa) return [r.pfad];
    if (a.art === "eingang" && nachPfad.has(r.pfad)) {
      // Sofort in die Liste (Klaus 14.12.: „wusste nicht, wo meine Briefe gelandet sind“) – mit Zeile „Stapel n: k Briefe im Organizer · m weitere in Arbeit“.
      const dazu = a.dazu || ergebnis.size > 0 || wurdeGeliefert;
      await sofortInDieListe(r.pfad, r.neu, false, dazu, dazu ? undefined : a.q);
      ergebnis.set(r.pfad, []); wurdeGeliefert = true;
      const stapelZahl = a.liste.filter(fuerStapel).length;
      bereit = { ...(bereit || { zahl: 0, hintergrund: false }), stapel: { nr: ergebnis.size, briefe: r.neu.length, rest: Math.max(0, stapelZahl - ergebnis.size) } };
      bereitMelden(r.neu.map((d) => d.pfad), false);
      return r.neu.map((d) => d.pfad);
    }
    await sofortInDieListe(r.pfad, r.neu, r.ersetzt);
    bereitMelden(r.neu.map((d) => d.pfad), false);
    return r.neu.map((d) => d.pfad);
  };

  const hintergrund: StapelHintergrund = useMemo(() => ({
    fenster: () => undefined,
    hoeren: (f) => { jobHoerer.add(f); return () => { jobHoerer.delete(f); }; },
    stand: () => job,
    uebernehmen: () => null, // die Teile kommen von selbst in die Liste des Organizers
    starten: (quellen) => {
      if (job?.laeuft) return false;
      const mitDatei = quellen.filter((q) => q.file);
      job = { laeuft: true, text: "wird gelesen …", briefe: 0 };
      // Eingang: diese PDFs kommen erst mit ihren Teilen in die Liste – bis dahin als Kopie gemerkt (übersteht einen Neustart)
      let ersteDazu: boolean | null = a.art === "eingang" ? a.dazu : null; const eingangQ = a.art === "eingang" ? a.q : undefined;
      const warten: Wartend[] = [];
      // 2.28.121 (HS2 A1): aus einem Ordner, den die App wieder öffnen kann, nie die Originale kopieren – nach einem Neustart liest sie dort.
      const wiederOeffenbar = !!eingangQ && (eingangQ.art === "nativ" || eingangQ.art === "ordner" || eingangQ.art === "test");
      for (const q of mitDatei) { const pfad = q.itemId || q.key; if (nachPfad.has(pfad)) { imHintergrund.add(pfad); if (!wiederOeffenbar) kopienSchutz.add(pfad); warten.push({ pfad, name: q.name, geaendert: q.file!.lastModified || Date.now() }); } }
      void (async () => {
        if (warten.length && wiederOeffenbar) wartetSchreiben([...wartetLesen(), ...warten]);
        else if (warten.length) { await kopienMerken(mitDatei.filter((q) => kopienSchutz.has(q.itemId || q.key)).map((q) => ({ pfad: q.itemId || q.key, bytes: q.file! }))); wartetSchreiben([...wartetLesen(), ...warten]); }
        jobMelden();
        const d = stapelDiensteDo, fehler: string[] = []; let briefe = 0; const alleNeu: string[] = [];
        for (const [i, q] of mitDatei.entries()) {
          const file = q.file!, pfad = q.itemId || q.key, vor = mitDatei.length > 1 ? `Stapel ${i + 1} von ${mitDatei.length} · ` : "";
          try {
            const analyse = await d.stapelLesen(file, (t, st) => { if (!job) return; job = { ...job, text: vor + t, briefe }; jobMelden(); rahmenVorgang("do-stapel", { text: `Stapel wird vorbereitet · ${vor}${t}`, ...(st ? { wert: st.seite, max: st.n } : {}) }); });
            const teile = analyse.teile, ganz = teile.length === 1 && teile[0].length === analyse.seiten.length;
            const seitenJe = ganz ? [analyse.seiten.map((_, x) => x)] : teile;
            const dateien = ganz ? [file] : await d.stapelTeilen(file, analyse, teile, (nr, anz) => teilName(q.name, nr, anz));
            const fertig: StapelTeil[] = dateien.map((datei, x) => ({ datei, text: teilText(analyse, seitenJe[x] || []), seiten: seitenJe[x] || [] }));
            const r = await teileAls(q, fertig, !ganz);
            if (!r.schonDa) {
              // Erste Lieferung eines Eingangs, der die Liste ersetzen sollte und sonst nichts brachte: ersetzt; danach kommt alles dazu.
              const dazu = ersteDazu === null ? true : ersteDazu || !!zJetzt?.dateien.length && wurdeGeliefert; ersteDazu = null;
              await sofortInDieListe(r.pfad, r.neu, r.ersetzt, dazu, dazu ? undefined : eingangQ);
              wurdeGeliefert = true; alleNeu.push(...r.neu.map((x) => x.pfad)); briefe += r.neu.length;
              job = { ...job!, text: `Stapel ${i + 1}: ${r.neu.length} ${r.neu.length === 1 ? "Brief" : "Briefe"} im Organizer · ${mitDatei.length - i - 1} weitere in Arbeit`, briefe }; jobMelden();
            }
            void d.stapelVergessen(file);
          } catch (e) {
            fehler.push(`„${q.name}“: ${e instanceof Error ? e.message : "nicht lesbar"}`);
            // Nicht lesbar: die PDF kommt ungetrennt in die Liste (nichts geht verloren)
            const qd = nachPfad.get(pfad); if (qd && !zJetzt?.dateien.some((x) => x.pfad === pfad)) { await sofortInDieListe(pfad, [qd], false, wurdeGeliefert || !!zJetzt?.dateien.length); wurdeGeliefert = true; }
          }
          wartetWeg(pfad);
        }
        rahmenVorgang("do-stapel-holen", null);
        job = fehler.length ? { laeuft: false, text: "", briefe: 0, fehler: fehler.join(" · ") } : null; jobMelden();
        if (fehler.length) zJetzt?.setMeldung({ text: `Stapel im Hintergrund: ${fehler.join(" · ")} – ungetrennt in der Liste.`, art: "halt" });
        job = null; if (alleNeu.length) bereitMelden(alleNeu, true); else melden();
      })();
      return true;
    },
  }), [a]); // eslint-disable-line react-hooks/exhaustive-deps

  const an = useMemo(() => stapelAnschluss({
    dateiVon: async (id) => { const d = zJetzt?.dateien.find((x) => x.pfad === id); const b = await zJetzt?.original(id).catch(() => null); if (!b) throw new Error(`„${d?.name || id}“ ist nicht erreichbar.`); return new File([b], d?.name || id.split("/").pop() || id, { type: "application/pdf", lastModified: d?.geaendert || 0 }); },
    textVon: async (id) => zJetzt?.dateien.find((x) => x.pfad === id)?.volltext || "",
    uebergeben, hintergrund,
  }), [a]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Schließen (Fertig, ×, Später, Im Hintergrund): beim Eingang kommt jetzt alles in die Liste, was nicht auf den Hintergrund wartet. */
  const schliessen = () => {
    const z = zJetzt; zu();
    if (a.art !== "eingang" || !z) return;
    const neu: QuellDatei[] = []; const teile: string[] = [];
    for (const d of a.liste) {
      if (!fuerStapel(d)) { neu.push(d); continue; }
      if (imHintergrund.has(d.pfad)) continue;
      const e = ergebnis.get(d.pfad);
      if (e) { neu.push(...e); if (e.length !== 1 || e[0].pfad !== d.pfad) teile.push(...e.map((x) => x.pfad)); } else neu.push(d);
    }
    if (neu.length) { const dazu = a.dazu || ergebnis.size > 0; wurdeGeliefert = true; void z.einlesenAus({ ...a.q, dateien: async () => neu }, dazu, { direkt: true }).then(() => { if (teile.length) bereitMelden(teile, false); }); }
  };

  const vorhanden: VorhandenesPdf[] = useMemo(() => a.art === "bestand" ? (zJetzt?.dateien || []).filter((d) => d.art === "pdf" && !d.doppeltVon && !d.auffaellig && !d.pfad.includes(" › ") && !d.pfad.startsWith(`${TEIL_ORDNER}/`)).map((d) => ({ id: d.pfad, name: d.name, source: "Organizer" })) : [], [a]);
  if (start === undefined) return <div className="modal-backdrop" role="presentation"><div className="modal stapel-pruefen" role="dialog" aria-modal="true" aria-label="Stapel prüfen" data-stapel-holen>
    <p className="status-zeile" role="status">PDFs werden geholt{holen.n ? ` · ${holen.i} von ${holen.n}` : " …"}</p>{holen.n > 0 && <progress value={holen.i} max={holen.n} aria-label="PDFs werden geholt"/>}</div></div>;
  return <StapelWerkzeug a={an} vorhanden={vorhanden} bereit fortsetzen={start} onClose={schliessen}/>;
}
/** Ob in dieser Sitzung schon etwas aus einem Eingang in die Liste kam (für die erste Lieferung des Hintergrund-Laufs). */
let wurdeGeliefert = false;

/** Schmale Zeile über der Seite: Hintergrund-Lauf mit Fortschritt, danach „Im Organizer ansehen“ bzw. „Weiter: Sortieren ›“. */
export function StapelMeldung({ z, gehe }: { z: AppZustand; gehe: (s: SeitenId) => void }) {
  void z;
  const stand = useSyncExternalStore(abo, () => `${job?.laeuft ? `l|${job.text}` : ""}#${bereit ? `${bereit.zahl}|${bereit.hintergrund}|${bereit.stapel?.nr ?? ""}` : ""}`);
  if (!stand || stand === "#") return null;
  if (job?.laeuft) return <p className="status-zeile" role="status" data-stapel-laeuft>{/^Stapel \d+:/.test(job.text) ? job.text : `Stapel wird im Hintergrund vorbereitet · ${job.text}`}</p>;
  if (!bereit) return null;
  const n = bereit.zahl;
  const st = bereit.stapel;
  return <p className="status-zeile" role="status" data-stapel-bereit={n}>{st ? `✓ Stapel ${st.nr}: ${st.briefe} ${st.briefe === 1 ? "Brief" : "Briefe"} im Organizer${st.rest ? ` · ${st.rest} weitere in Arbeit` : ""} ·` : `✓ ${n} ${n === 1 ? "Teil" : "Teile"} aus dem Stapel in der Liste ·`}{" "}
    <button type="button" className="text-link" onClick={() => { bereit = null; melden(); gehe("sortieren"); }} data-stapel-ansehen>{bereit.hintergrund ? "Im Organizer ansehen ›" : "Weiter: Sortieren ›"}</button>
    <button type="button" className="text-link status-weg" aria-label="Meldung schließen" title="Meldung schließen" onClick={() => { bereit = null; melden(); }}>×</button></p>;
}
