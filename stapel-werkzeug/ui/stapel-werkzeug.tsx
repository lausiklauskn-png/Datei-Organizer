/**
 * Gemeinsames Stapel-Werkzeug: Trennen (Schnitte, Weglassen, Drehen, unsichere Wörter) und Zusammenführen – für jede App gleich
 * (Ausgangsstand und Pin: ../HERKUNFT.json). Kein App-Name, kein Speicher, kein Ablegen: das kommt aus dem Anschluss (../anschluss.ts)
 * und aus den Rückgaben.
 *
 *   <StapelWerkzeug dateien={[{ key, name, file }]} modus="organizer" onFertig={(teile) => …} onZusammen={(teil, quellen) => …} onAbbrechen={…}/>
 *
 * Eingabe: Dateien. Rückgabe: fertige Dateien und Text je Teil (`onFertig`), zusammengeführte PDF mit ihren Quellen (`onZusammen`).
 * Modus „organizer“: nur PDFs, Knopf „Weiter ohne Trennen“ (alle Dateien unverändert weiter).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Printer, Scissors, Trash2, Undo2 } from "lucide-react";
import { PdfLeser, type LeserSteuerung } from "./pdf-leser.tsx";
import { Zusammenfuehren, zusammenDazu, zieh } from "./zusammen.tsx";
import { anschluss, anschlussDa } from "../anschluss.ts";
import { teileAusSchnitten, teilName, teilText } from "../kern/stapel.ts";
import { leserSeiten as leserSeitenVon, stapelAbbrechen, stapelAlleRichtig, stapelAlleRichtigZurueck, stapelKorrigieren, stapelLesen, stapelSeiteZeichnen, stapelTeilen, stapelText, stapelVergessen, type Stand, type StapelAnalyse } from "../lesen.ts";
import "./stapel-werkzeug.css";

export type StapelDatei = { key: string; name: string; file: File };
export type StapelTeil = {
  datei: File; /** Text des Teils aus dem Lesen (Textebene oder Texterkennung); leer = nicht gelesen */ text: string;
  /** Schlüssel der Quelle, Seiten der Quelle (0-basiert) */ quelle: string; seiten: number[];
  /** mit Trennblatt getrennt (sicher) */ sicher: boolean; /** unverändert weitergereicht (nicht getrennt) */ ganz: boolean;
};
export type StapelModus = "organizer" | "akte";

const istPdf = (f: Pick<File, "name" | "type">) => /\.pdf$/i.test(f.name) || f.type === "application/pdf";
type Plan = { d: StapelDatei; analyse: StapelAnalyse; teile: number[][]; drehung: Record<number, number> };

/** Ein Balken je Vorgang, benannt („Stapel 1 von 2 · Seite 37 von 120“); ohne Zahlen läuft er als Streifen, aber immer mit Text. */
export function Balken({ text, wert, max, onAbbrechen }: { text: string; wert?: number; max?: number; onAbbrechen?: () => void }) {
  const p = max ? Math.max(0, Math.min(100, Math.round((wert || 0) / max * 100))) : null;
  useEffect(() => { const h = anschlussDa() ? anschluss().fortschritt : undefined; h?.({ text, wert, max }); }, [text, wert, max]);
  useEffect(() => () => { const h = anschlussDa() ? anschluss().fortschritt : undefined; h?.(null); }, []);
  return <div className="sw-balken" role="status" data-sw-balken>
    <div className="sw-balken-zeile"><span className="sw-balken-text">{text}</span>{onAbbrechen && <button type="button" className="text-link" onClick={onAbbrechen} data-stapel-abbrechen>Abbrechen</button>}</div>
    <div className="sw-balken-spur" aria-hidden="true"><div className={p === null ? "sw-balken-lauf" : "sw-balken-fuell"} style={p === null ? undefined : { width: `${p}%` }}/></div>
  </div>;
}

export function StapelWerkzeug({ dateien, modus = "akte", onFertig, onZusammen, onAbbrechen, kopf, titel = "Stapel trennen" }: {
  dateien: StapelDatei[]; modus?: StapelModus;
  onFertig: (teile: StapelTeil[]) => void | Promise<void>;
  /** Zusammengeführte PDF (mit Text je Seite) und die Schlüssel der Quellen, aus denen ganze Dateien hineingezogen wurden. */
  onZusammen?: (teil: StapelTeil, quellen: string[]) => void | Promise<void>;
  onAbbrechen: () => void;
  /** Kopf je Brief („Absender · Datum“) aus seinem Text; optional. */
  kopf?: (text: string) => Promise<string>;
  titel?: string;
}) {
  const liste = useMemo(() => dateien.filter((d) => istPdf(d.file)), [dateien]);
  const [k, setK] = useState(0);
  const aktuell = liste[k];
  const [gelesen, setGelesen] = useState<{ key: string; a: StapelAnalyse } | null>(null);
  const [stand, setStand] = useState<{ text: string; st?: Stand }>({ text: "" });
  const [fehler, setFehler] = useState("");
  const [angehalten, setAngehalten] = useState(false);
  const [versuch, setVersuch] = useState(0);
  const [hinweis, setHinweis] = useState("");
  const [schnitte, setSchnitte] = useState<Map<number, "sicher" | "vorschlag" | "hand">>(new Map());
  const [wegWahl, setWegWahl] = useState<Map<number, string>>(new Map());
  const [drehung, setDrehung] = useState<Record<number, number>>({});
  const [plaene, setPlaene] = useState<Plan[]>([]);
  const [arbeit, setArbeit] = useState<{ text: string; wert?: number; max?: number } | null>(null);
  const laufend = useRef<File | null>(null);
  const [korr, setKorr] = useState(0);
  const leser = useRef<LeserSteuerung | null>(null);
  const [seiteJetzt, setSeiteJetzt] = useState(0);
  const [zAuf, setZAuf] = useState(() => typeof window === "undefined" || window.innerWidth > 900);
  const [zZahl, setZZahl] = useState(0);

  useEffect(() => {
    if (!aktuell) return;
    let aus = false; setFehler(""); setAngehalten(false); setStand({ text: `${liste.length > 1 ? `Stapel ${k + 1} von ${liste.length} · ` : ""}Stapel wird geöffnet …` });
    void (async () => {
      try {
        const a = await stapelLesen(aktuell.file, (t, st) => { if (!aus) setStand({ text: `${liste.length > 1 ? `Stapel ${k + 1} von ${liste.length} · ` : ""}${t}`, st }); });
        if (aus) return;
        setSchnitte(new Map(a.vorschlag.schnitte)); setWegWahl(new Map(Object.entries(a.wegGrund || {}).map(([i, g]) => [Number(i), g])));
        setDrehung({}); setGelesen({ key: aktuell.key, a });
      } catch (e) {
        if (aus) return;
        if ((e as Error)?.name === "StapelAbgebrochen") { setAngehalten(true); setFehler(`„${aktuell.name}“ angehalten – gelesene Seiten sind gemerkt. „Weiterlesen“ macht dort weiter.`); return; }
        setFehler(e instanceof Error ? e.message : "Der Stapel ließ sich nicht lesen.");
      }
    })();
    return () => { aus = true; };
  }, [k, aktuell?.key, versuch]); // eslint-disable-line react-hooks/exhaustive-deps

  const analyse = gelesen && gelesen.key === aktuell?.key ? gelesen.a : null;
  const n = analyse?.seiten.length || 0;
  const weg = useMemo(() => new Set(wegWahl.keys()), [wegWahl]);
  const weglassen = (i: number) => setWegWahl((alt) => { const m = new Map(alt); if (m.has(i)) m.delete(i); else m.set(i, "von dir"); return m; });
  const teile = useMemo(() => analyse ? teileAusSchnitten(n, schnitte.keys(), weg) : [], [analyse, n, schnitte, weg]);
  const teilVon = useMemo(() => { const m = new Map<number, number>(); teile.forEach((t, i) => t.forEach((s) => m.set(s, i))); return m; }, [teile]);
  const sicher = !!analyse?.vorschlag.mitTrennblatt;
  const umschalten = (i: number) => setSchnitte((alt) => { const m = new Map(alt); if (m.has(i)) m.delete(i); else m.set(i, "hand"); return m; });
  const leserSeiten = useMemo(() => analyse ? leserSeitenVon(analyse) : [], [analyse, korr]); // eslint-disable-line react-hooks/exhaustive-deps
  const onWort = useCallback((w: { seite: number; zeile: number; s: number; l: number }, neu: string | null) => { if (!analyse || !aktuell) return; void stapelKorrigieren(aktuell.file, analyse, w.seite, w.zeile, w.s, w.l, neu); setKorr((x) => x + 1); }, [analyse, aktuell]);
  const [alleRichtigVorher, setAlleRichtigVorher] = useState<{ key: string; vorher: Awaited<ReturnType<typeof stapelAlleRichtig>> } | null>(null);
  const onAlleRichtig = useCallback(() => { if (!analyse || !aktuell) return; const key = aktuell.key; void stapelAlleRichtig(aktuell.file, analyse).then((vorher) => { setKorr((x) => x + 1); setAlleRichtigVorher(vorher.size ? { key, vorher } : null); }); setKorr((x) => x + 1); }, [analyse, aktuell]);
  const alleRichtigZurueck = () => { if (!analyse || !aktuell || !alleRichtigVorher) return; const v = alleRichtigVorher.vorher; setAlleRichtigVorher(null); void stapelAlleRichtigZurueck(aktuell.file, analyse, v).then(() => setKorr((x) => x + 1)); };
  const zeichne = useCallback((i: number, c: HTMLCanvasElement, breite: number, grad: number) => aktuell ? stapelSeiteZeichnen(aktuell.file, i, c, breite, grad) : Promise.resolve(), [aktuell]);
  const unsichere = useMemo(() => [...schnitte.entries()].filter(([, a]) => a === "vorschlag").map(([i]) => i).sort((a, b) => a - b), [schnitte]);
  const briefJetzt = (() => { for (let j = seiteJetzt; j >= 0; j--) { const t = teilVon.get(j); if (t !== undefined) return t; } return 0; })();
  const naechsteUnsichere = () => { const z = unsichere.find((i) => i > seiteJetzt) ?? unsichere[0]; if (z !== undefined) leser.current?.zuSeite(z, -60); };
  const [kopfInfo, setKopfInfo] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!analyse || !kopf) return; let aus = false;
    void (async () => { for (const t of teile) { const text = teilText(analyse, t); const key = `${t[0]}|${text.length}`; if (aus) return; if (kopfInfo[key] !== undefined) continue;
      const v = await kopf(text).catch(() => ""); if (aus) return; setKopfInfo((alt) => ({ ...alt, [key]: v })); } })();
    return () => { aus = true; };
  }, [analyse, teile]); // eslint-disable-line react-hooks/exhaustive-deps
  const briefKopf = (t: number) => { const seiten = teile[t]; if (!analyse || !seiten) return ""; return kopfInfo[`${seiten[0]}|${teilText(analyse, seiten).length}`] || ""; };

  /** Seite i des aktuellen Stapels in den Zusammenführen-Kasten. */
  const seiteHinein = (i: number) => {
    if (!analyse || !aktuell) return;
    const s = analyse.seiten[i];
    void zusammenDazu([{ art: "seite", quelle: aktuell.key, name: aktuell.name, seite: i, bild: s.bild, text: (s.zeilen || []).map((z) => z.text).join("\n"), drehung: drehung[i] || 0 }], aktuell.file).then(() => { setZAuf(true); setHinweis(`Seite ${i + 1} liegt im Kasten „Zusammenführen“.`); });
  };

  const fertigMachen = async (neu: Plan[]) => {
    const alle: StapelTeil[] = [];
    try {
      for (const [j, p] of neu.entries()) {
        setArbeit({ text: `Teile werden angelegt · Stapel ${j + 1} von ${neu.length}`, wert: j, max: neu.length });
        const ganz = p.teile.length === 1 && p.teile[0].length === p.analyse.seiten.length && !Object.values(p.drehung).some((d) => d % 360);
        if (ganz) { alle.push({ datei: p.d.file, text: teilText(p.analyse, p.teile[0]), quelle: p.d.key, seiten: p.teile[0], sicher: false, ganz: true }); continue; }
        const files = await stapelTeilen(p.d.file, p.analyse, p.teile, (nr, anz) => teilName(p.d.name, nr, anz), p.drehung);
        files.forEach((f, i) => alle.push({ datei: f, text: teilText(p.analyse, p.teile[i]), quelle: p.d.key, seiten: p.teile[i], sicher: !!p.analyse.vorschlag.mitTrennblatt, ganz: false }));
      }
      setArbeit({ text: "Teile werden übergeben …", wert: neu.length, max: neu.length });
      await onFertig(alle);
      for (const p of neu) void stapelVergessen(p.d.file);
    } catch (e) { setFehler(e instanceof Error ? e.message : "Die Teile ließen sich nicht anlegen."); }
    finally { setArbeit(null); }
  };
  const weiterTrennen = async () => {
    if (!analyse || !aktuell || !teile.length) return;
    const neu = [...plaene.slice(0, k), { d: aktuell, analyse, teile, drehung }];
    setPlaene(neu);
    if (k + 1 < liste.length) { setK(k + 1); return; }
    await fertigMachen(neu);
  };
  /** Diesen Stapel wie gezeigt, alle übrigen mit dem Vorschlag – Seite für Seite, Abbrechen hält an. */
  const restUebernehmen = async () => {
    if (!analyse || !aktuell || !teile.length) return;
    const neu: Plan[] = [...plaene.slice(0, k), { d: aktuell, analyse, teile, drehung }];
    try {
      for (let j = k + 1; j < liste.length; j++) {
        const d = liste[j]; laufend.current = d.file;
        setArbeit({ text: `Stapel ${j + 1} von ${liste.length} · ${d.name}`, wert: j, max: liste.length });
        const a = await stapelLesen(d.file, (t, st) => setArbeit({ text: `Stapel ${j + 1} von ${liste.length} · ${t}`, wert: st?.seite, max: st?.n }));
        neu.push({ d, analyse: a, teile: a.teile.length ? a.teile : [a.seiten.map((_, i) => i)], drehung: {} });
      }
      laufend.current = null; setPlaene(neu);
      await fertigMachen(neu);
    } catch (e) {
      laufend.current = null; setArbeit(null); setPlaene(neu);
      setFehler((e as Error)?.name === "StapelAbgebrochen" ? `Angehalten nach ${neu.length} von ${liste.length} Stapeln. Gelesene Seiten sind gemerkt.` : e instanceof Error ? e.message : "Der Stapel ließ sich nicht lesen.");
    }
  };
  /** Organizer: alle Dateien unverändert weiter (Text, soweit schon gelesen). */
  const ohneTrennen = async () => {
    if (aktuell) stapelAbbrechen(aktuell.file);
    setArbeit({ text: "Dateien werden weitergegeben …" });
    try {
      const alle: StapelTeil[] = [];
      for (const d of dateien) alle.push({ datei: d.file, text: (istPdf(d.file) ? await stapelText(d.file).catch(() => null) : null) || "", quelle: d.key, seiten: [], sicher: false, ganz: true });
      await onFertig(alle);
    } finally { setArbeit(null); }
  };
  const trennblattDrucken = async () => {
    const a = anschluss();
    const b = await fetch(new URL(a.trennblatt.adresse, document.baseURI)).then((r) => r.blob());
    const f = new File([b], a.trennblatt.dateiname, { type: "application/pdf" });
    if (a.drucken) a.drucken(f); else window.open(URL.createObjectURL(f), "_blank", "noopener");
  };

  if (!liste.length) return <section className="sw" data-stapel-werkzeug data-sw-leer>
    <p className="sw-unterzeile">Keine PDF dabei – nichts zu trennen.</p>
    <div className="sw-knoepfe">{modus === "organizer" && <button type="button" className="button primary" onClick={() => void ohneTrennen()} data-stapel-ohne-trennen>Weiter</button>}
      <button type="button" className="button secondary" onClick={onAbbrechen}>Schließen</button></div>
  </section>;

  const balken = arbeit ? <Balken text={arbeit.text} wert={arbeit.wert} max={arbeit.max} onAbbrechen={laufend.current ? () => laufend.current && stapelAbbrechen(laufend.current) : undefined}/>
    : !analyse && !fehler ? <Balken text={stand.text} wert={stand.st?.seite} max={stand.st?.n} onAbbrechen={() => aktuell && stapelAbbrechen(aktuell.file)}/> : null;

  return <section className={`sw${zAuf ? " mit-kasten" : ""}`} data-stapel-werkzeug data-stapel-pruefen="Trennen" data-sw-modus={modus}>
    <div className="sw-kopf">
      <h2 className="sw-titel">{titel}</h2>
      <span className="sw-name" title={aktuell?.name}>{liste.length > 1 ? `Stapel ${k + 1} von ${liste.length}: ` : ""}{aktuell?.name}</span>
      <button type="button" className="text-link" onClick={() => void trennblattDrucken()} data-trennblatt-drucken><Printer size={15} aria-hidden="true"/>Trennblatt drucken</button>
      <button type="button" className="text-link sw-kasten-knopf" aria-expanded={zAuf} onClick={() => setZAuf(!zAuf)} data-zusammen-knopf>{zAuf ? "Zusammenführen ausblenden" : `Zusammenführen${zZahl ? ` (${zZahl})` : ""} zeigen`}</button>
    </div>
    {balken}
    {fehler && <p className="form-error" data-stapel-fehler>{fehler}{angehalten && <> <button type="button" className="button secondary klein" onClick={() => setVersuch((v) => v + 1)} data-stapel-weiterlesen>Weiterlesen</button></>}</p>}
    {hinweis && <p className="sw-unterzeile" role="status" data-stapel-hinweis>{hinweis}</p>}
    {analyse && <p className={`stapel-art ${sicher ? "sicher" : "vorschlag"}`} data-stapel-art={sicher ? "sicher" : "vorschlag"} data-stapel-briefe={teile.length}>{n} {n === 1 ? "Seite" : "Seiten"} · {teile.length} {teile.length === 1 ? "Teil" : "Teile"} · {!teile.length ? "alle Seiten weggelassen – eine zurückholen, um weiterzumachen" : sicher ? "Trennblatt erkannt" : teile.length > 1 ? "Vorschlag – bitte prüfen" : "kein Briefanfang erkannt"}</p>}
    <div className="sw-flaeche">
      <div className="sw-leser">
        {analyse && <PdfLeser seiten={leserSeiten} zeichne={zeichne} onWort={onWort} onAlleRichtig={onAlleRichtig} drehung={drehung} onDrehen={(i, g) => setDrehung((alt) => ({ ...alt, [i]: g }))} onSeite={setSeiteJetzt} steuerung={leser}
          sprungmarken={teile.map((t, j) => ({ text: `Teil ${j + 1}${briefKopf(j) ? ` · ${briefKopf(j)}` : ""}`, seite: t[0] }))}
          kopfZusatz={<span className="stapel-leser-kopf" data-stapel-leser-kopf><b>Teil {Math.min(briefJetzt + 1, teile.length)} von {teile.length}</b>
            {unsichere.length > 0 && <> · <span data-stapel-unsicher-zahl={unsichere.length}>{unsichere.length} unsicher</span> <button type="button" className="text-link" onClick={naechsteUnsichere} data-stapel-naechste-unsicher>Zur nächsten unsicheren</button></>}
            {weg.size > 0 && <> · <span data-stapel-weg-zahl={weg.size}>{weg.size} {weg.size === 1 ? "Seite" : "Seiten"} weggelassen</span></>}
            {alleRichtigVorher && alleRichtigVorher.key === aktuell?.key && <> · <button type="button" className="text-link" onClick={alleRichtigZurueck} data-stapel-alle-richtig-zurueck><Undo2 size={13} aria-hidden="true"/>Alle als richtig zurücknehmen</button></>}</span>}
          seitenKlasse={(i) => `${weg.has(i) ? "weg" : ""}${teilVon.get(i) !== undefined ? ` teil-${teilVon.get(i)! % 2}` : ""}`}
          vorSeite={(i) => {
            const art = schnitte.get(i); const t = teilVon.get(i); const anfang = t !== undefined && teile[t][0] === i;
            const kp = anfang ? <span className="stapel-briefkopf"><b data-stapel-brief={t! + 1}>Teil {t! + 1}</b>{briefKopf(t!) ? ` · ${briefKopf(t!)}` : ""}</span> : null;
            if (i === 0) return kp ? <div className="stapel-spalt erster">{kp}</div> : null;
            return <div className={`stapel-spalt${art ? ` an ${art}` : ""}`}>
              <button type="button" className="stapel-schnitt" disabled={weg.has(i) && !art} onClick={() => umschalten(i)} data-schnitt={i} data-schnitt-art={art || "aus"}
                aria-label={art ? `Schnitt vor Seite ${i + 1} entfernen` : `Vor Seite ${i + 1} trennen`} title={art ? `Schnitt entfernen${art === "vorschlag" ? ` – vorgeschlagen, weil: ${(analyse.vorschlag.gruende.get(i) || ["Briefanfang erkannt"]).join(", ")}` : ""}` : "Hier trennen"}>
                <Scissors size={14} aria-hidden="true"/>{art ? (kp || <span className="stapel-briefkopf">Schnitt</span>) : <span className="stapel-spalt-text">Hier trennen</span>}</button>
              {art === "sicher" && <span className="stapel-spalt-art">Trennblatt</span>}
              {!art && kp}
            </div>;
          }}
          seitenZusatz={(i) => <span className="stapel-seite-knoepfe" data-stapel-seite={i}>
            {weg.has(i) ? <><span className="stapel-weg" data-stapel-weg>{wegWahl.get(i) === "von dir" ? "weggelassen" : `weggelassen · ${wegWahl.get(i)}`}</span>
              <button type="button" className="button secondary klein" onClick={() => weglassen(i)} data-seite-zurueck={i}><Undo2 size={14} aria-hidden="true"/>Zurückholen</button></>
              : <>{analyse.beilage?.includes(i) && <span className="stapel-beilage" data-stapel-beilage>Beilage/Werbung?</span>}
                <span className="sw-griff" draggable={false} data-sw-zieh-seite={i} {...zieh({ art: "seite", quelle: aktuell.key, name: aktuell.name, seite: i, bild: analyse.seiten[i].bild, text: (analyse.seiten[i].zeilen || []).map((z) => z.text).join("\n"), drehung: drehung[i] || 0 }, aktuell.file, () => { setZAuf(true); })}
                  title="Ziehen: in den Kasten „Zusammenführen“" aria-hidden="true">⠿</span>
                <button type="button" className="button secondary klein" onClick={() => seiteHinein(i)} data-seite-zusammen={i} title="In den Kasten „Zusammenführen“ legen">Zum Zusammenführen</button>
                <button type="button" className="icon-button" onClick={() => weglassen(i)} aria-label={`Seite ${i + 1} weglassen`} title="Seite weglassen" data-seite-weglassen={i}><Trash2 size={16}/></button></>}
          </span>}/>}
      </div>
      {zAuf && <Zusammenfuehren dateien={dateien.filter((d) => istPdf(d.file))} onZahl={setZZahl} onSchliessen={() => setZAuf(false)}
        onFertig={onZusammen ? async (teil, quellen) => { await onZusammen(teil, quellen); setHinweis(`„${teil.datei.name}“ ist fertig zusammengeführt.`); } : undefined}/>}
    </div>
    <div className="sw-knoepfe">
      <button type="button" className="button secondary" disabled={!!arbeit} onClick={() => k > 0 ? setK(k - 1) : onAbbrechen()} data-stapel-zurueck><ChevronLeft size={16} aria-hidden="true"/>{k > 0 ? "Voriger Stapel" : "Schließen"}</button>
      {modus === "organizer" && <button type="button" className="button secondary" disabled={!!arbeit} onClick={() => void ohneTrennen()} data-stapel-ohne-trennen>Weiter ohne Trennen</button>}
      {liste.length - k > 1 && <button type="button" className="button secondary" disabled={!analyse || !!arbeit || !teile.length} onClick={() => void restUebernehmen()} data-stapel-rest>Alle übrigen übernehmen ({liste.length - k - 1})</button>}
      <button type="button" className="button primary" disabled={!analyse || !!arbeit || !teile.length} title={analyse && !teile.length ? "Alle Seiten sind weggelassen – erst eine zurückholen" : undefined} onClick={() => void weiterTrennen()} data-stapel-weiter>{k + 1 < liste.length ? "Trennung stimmt – nächster Stapel" : "Trennung stimmt – weiter"} <ChevronRight size={16} aria-hidden="true"/></button>
    </div>
  </section>;
}
