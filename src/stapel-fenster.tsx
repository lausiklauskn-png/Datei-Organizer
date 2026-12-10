// Stapeltrennung im Datei-Organizer (Strang A2', 10.12.2026): sobald beim Holen eine PDF dabei ist, öffnet sich das gemeinsame
// Stapel-Werkzeug (stapel-werkzeug/, byte-gleich auch in Familienakte und Privater Akte). Fotos, Word, Mails gehen direkt weiter.
// Ergebnis: Teile (Text je Teil, keine zweite Texterkennung) kommen in die Liste des Organizers; getrennte und zusammengeführte Teile
// liegen im Gerätespeicher der App (teile-speicher.ts), die Originale im Ordner bleiben unberührt. Eingeordnet wird danach in „Sortieren“.
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { StapelWerkzeug, Balken, type StapelDatei, type StapelTeil } from "../stapel-werkzeug/ui/stapel-werkzeug.tsx";
import { stapelAnschliessen } from "./stapel-anschluss.ts";
import { teilMerken, TEIL_ORDNER } from "./teile-speicher.ts";
import type { QuellDatei, Quelle } from "./quellen.ts";
import type { AppZustand } from "./app.tsx";
import { rahmen } from "./rahmen.ts";

type Auftrag = { art: "eingang"; q: Quelle; liste: QuellDatei[]; dazu: boolean } | { art: "bestand" };
let auftrag: Auftrag | null = null;
const hoerer = new Set<() => void>();
const melden = () => hoerer.forEach((h) => h());
const istPdfName = (n: string) => /\.pdf$/i.test(n);
/** Sehr große PDFs (über der Text-Grenze, 0.4.3 „Stück für Stück“) gehen ungetrennt durch – sie würden sonst ganz geladen. */
const STAPEL_BIS = 30 * 1024 * 1024; // wie MAX_TEXT_BYTES in lib/einlesen.ts
const fuerStapel = (d: QuellDatei) => istPdfName(d.name) && (d.groesse === undefined || d.groesse <= STAPEL_BIS);
/** Beim Holen: enthält die Auswahl eine PDF, übernimmt das Werkzeug (true); sonst liest der Organizer gleich (false). */
export function stapelBeimHolen(q: Quelle, liste: QuellDatei[], dazu: boolean): boolean {
  if (!liste.some(fuerStapel)) return false;
  auftrag = { art: "eingang", q, liste, dazu }; melden(); return true;
}
/** „Stapel trennen“ für PDFs, die schon in der Liste stehen. */
export function stapelBestandOeffnen() { auftrag = { art: "bestand" }; melden(); }
const zu = () => { auftrag = null; melden(); };

/** Eindeutiger Pfad unter „Stapel/“. */
function teilPfad(name: string, belegt: Set<string>) {
  let p = `${TEIL_ORDNER}/${name}`;
  for (let i = 2; belegt.has(p); i++) p = `${TEIL_ORDNER}/${name.replace(/\.pdf$/i, "")}_${i}.pdf`;
  belegt.add(p); return p;
}
async function alsQuellDatei(t: StapelTeil, belegt: Set<string>): Promise<QuellDatei> {
  const bytes = new Uint8Array(await t.datei.arrayBuffer());
  const pfad = teilPfad(t.datei.name, belegt);
  if (!(await teilMerken(pfad, bytes))) throw new Error(`„${t.datei.name}“ ließ sich nicht im Gerätespeicher ablegen.`);
  return { pfad, name: pfad.split("/").pop()!, geaendert: t.datei.lastModified || Date.now(), groesse: bytes.length, lesen: async () => bytes, text: t.text };
}

export function StapelFenster({ z }: { z: AppZustand }) {
  const a = useSyncExternalStore((h) => { hoerer.add(h); return () => { hoerer.delete(h); }; }, () => auftrag);
  if (!a) return null;
  return <StapelFensterOffen key={a.art === "eingang" ? a.q.name : "bestand"} a={a} z={z}/>;
}

function StapelFensterOffen({ a, z }: { a: Auftrag; z: AppZustand }) {
  stapelAnschliessen();
  const [dateien, setDateien] = useState<StapelDatei[] | null>(null);
  const [holen, setHolen] = useState({ i: 0, n: 0 });
  const [verbraucht] = useState(() => new Set<string>());
  const [zusammen] = useState<QuellDatei[]>([]);
  const belegt = useMemo(() => new Set(z.dateien.map((d) => d.pfad)), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let aus = false;
    void (async () => {
      const out: StapelDatei[] = [];
      if (a.art === "eingang") {
        const pdfs = a.liste.filter(fuerStapel);
        for (const [i, d] of pdfs.entries()) {
          if (aus) return; setHolen({ i: i + 1, n: pdfs.length }); rahmen()?.fortschritt?.({ text: `PDFs werden geholt · ${i + 1} von ${pdfs.length}`, wert: i + 1, max: pdfs.length });
          try { out.push({ key: d.pfad, name: d.name, file: new File([await d.lesen() as BlobPart], d.name, { type: "application/pdf", lastModified: d.geaendert }) }); } catch { /* bleibt im Eingang ungetrennt */ }
        }
      } else {
        const pdfs = z.dateien.filter((d) => d.art === "pdf" && !d.doppeltVon && !d.pfad.includes(" › "));
        for (const [i, d] of pdfs.entries()) {
          if (aus) return; setHolen({ i: i + 1, n: pdfs.length });
          const b = await z.original(d.pfad).catch(() => null);
          if (b) out.push({ key: d.pfad, name: d.name, file: new File([b], d.name, { type: "application/pdf", lastModified: d.geaendert || 0 }) });
        }
      }
      rahmen()?.fortschritt?.(null);
      if (!aus) setDateien(out);
    })();
    return () => { aus = true; };
  }, [a]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Eingang: alles zusammen in die Liste (Fotos/Word/Mails direkt, PDFs als Teile oder ganz). */
  const eingangLesen = async (teile: StapelTeil[], q: Quelle, liste: QuellDatei[], dazu: boolean) => {
    const nachPfad = new Map(liste.map((d) => [d.pfad, d]));
    const neu: QuellDatei[] = liste.filter((d) => !fuerStapel(d));
    for (const t of teile) {
      if (verbraucht.has(t.quelle)) continue;
      const qd = nachPfad.get(t.quelle);
      if (t.ganz && qd) neu.push(t.text.trim() ? { ...qd, text: t.text } : qd);
      else neu.push(await alsQuellDatei(t, belegt));
    }
    // PDFs, die nicht ins Werkzeug kamen (nicht lesbar), gehen unverändert weiter
    for (const d of liste) if (fuerStapel(d) && !teile.some((t) => t.quelle === d.pfad) && !verbraucht.has(d.pfad)) neu.push(d);
    neu.push(...zusammen);
    zu();
    await z.einlesenAus({ ...q, dateien: async () => neu }, dazu, { direkt: true });
  };
  const onFertig = async (teile: StapelTeil[]) => {
    if (a.art === "eingang") { await eingangLesen(teile, a.q, a.liste, a.dazu); return; }
    // Bestand: getrennte Teile kommen dazu, ihr Stapel verlässt die Liste (das Original bleibt, wo es war).
    const neu: QuellDatei[] = []; const weg = new Set<string>();
    for (const t of teile) if (!t.ganz) { neu.push(await alsQuellDatei(t, belegt)); weg.add(t.quelle); }
    zu();
    if (neu.length) { await z.einlesenAus({ art: "auswahl", name: TEIL_ORDNER, dateien: async () => neu }, true, { direkt: true }); z.entfernen([...weg], "getrennt"); }
  };
  const onZusammen = async (teil: StapelTeil, quellen: string[]) => {
    const qd = await alsQuellDatei(teil, belegt);
    if (a.art === "eingang") { zusammen.push(qd); quellen.forEach((k) => verbraucht.add(k)); return; }
    await z.einlesenAus({ art: "auswahl", name: TEIL_ORDNER, dateien: async () => [qd] }, true, { direkt: true });
    if (quellen.length) z.entfernen(quellen, "zusammengeführt");
  };
  const abbrechen = () => {
    zu();
    // Schon Zusammengeführtes geht nicht verloren (Zwischenstand), auch wenn der Rest nicht geholt wird.
    if (zusammen.length) void z.einlesenAus({ art: "auswahl", name: TEIL_ORDNER, dateien: async () => [...zusammen] }, true, { direkt: true });
  };

  return <div className="modal-backdrop stapel-fenster" role="presentation">
    <div className="modal stapel-fenster-innen" role="dialog" aria-modal="true" aria-label="Stapel trennen" data-stapel-fenster={a.art}>
      {!dateien ? <Balken text={`PDFs werden geholt · ${holen.i} von ${holen.n}`} wert={holen.i} max={holen.n}/>
        : <StapelWerkzeug dateien={dateien} modus="organizer" titel={a.art === "eingang" ? "Stapel trennen" : "Stapel trennen oder zusammenführen"} onFertig={onFertig} onZusammen={onZusammen} onAbbrechen={abbrechen}/>}
    </div>
  </div>;
}
