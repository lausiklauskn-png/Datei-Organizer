import { ArrowDown, ArrowLeft, ArrowUp, X } from "lucide-react";
import { useEffect, useRef, useState, type ComponentType, type PointerEvent as RPointerEvent } from "react";

/**
 * 0.4.47 (HS5/Klaus 20.12.2026, wie FA #444 `useNahGross`): der Griff war am Tablet (geteilter Bildschirm) und am Handy kaum zu fassen.
 * Kommt Maus oder Stift auf ≈ 40 px heran (`data-nah`) oder berührt ein Finger den Griff (`data-fasst`), wird er sichtbar größer, solange gezogen
 * wird; die unsichtbare Tippfläche (≥ 44 px, nach außen) steht im CSS. Gegenprobe-Schalter `__griffNahAlt` (alter Stand: nie größer, nicht verschiebbar).
 */
export const NAH_PX = 40;
const alt = () => Boolean((globalThis as { __griffNahAlt?: boolean }).__griffNahAlt);
export function useNahGross<T extends HTMLElement>(ref: { current: T | null }) {
  useEffect(() => {
    if (alt()) return;
    const nah = (e: PointerEvent) => {
      const el = ref.current; if (!el || e.pointerType === "touch") return;
      const r = el.getBoundingClientRect();
      const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right), dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
      const jetzt = Math.hypot(dx, dy) <= NAH_PX;
      if (jetzt !== (el.dataset.nah === "ja")) { if (jetzt) el.dataset.nah = "ja"; else delete el.dataset.nah; }
    };
    const fasst = (e: PointerEvent) => { const el = ref.current; if (el && el.contains(e.target as Node)) el.dataset.fasst = "ja"; };
    const los = () => { const el = ref.current; if (el) delete el.dataset.fasst; };
    document.addEventListener("pointermove", nah, { passive: true });
    document.addEventListener("pointerdown", fasst, { capture: true, passive: true });
    document.addEventListener("pointerup", los, true); document.addEventListener("pointercancel", los, true);
    return () => { document.removeEventListener("pointermove", nah); document.removeEventListener("pointerdown", fasst, true); document.removeEventListener("pointerup", los, true); document.removeEventListener("pointercancel", los, true); };
  }, [ref]);
}

/** Griff senkrecht verschiebbar (ab 6 px Weg; ein Tipp ohne Bewegung öffnet wie bisher), Lage je Gerät gemerkt, bleibt ganz im Fenster. */
const LAGE = "do-seitenleiste-lage-v1";
const WEG = 6;
function begrenzt(y: number) { const h = typeof window === "undefined" ? 800 : window.innerHeight; const max = Math.max(0, h / 2 - 64); return Math.round(Math.max(-max, Math.min(max, y))); }
function useSenkrecht() {
  const [y, setY] = useState(() => { try { return begrenzt(Number(localStorage.getItem(LAGE)) || 0); } catch { return 0; } });
  const zug = useRef<{ start: number; y0: number; gezogen: boolean; id: number } | null>(null);
  const warZug = useRef(false);
  useEffect(() => { const neu = () => setY((v) => begrenzt(v)); window.addEventListener("resize", neu); return () => window.removeEventListener("resize", neu); }, []);
  const griff = alt() ? {} : {
    onPointerDown: (e: RPointerEvent<HTMLElement>) => { if (e.button !== 0) return; zug.current = { start: e.clientY, y0: y, gezogen: false, id: e.pointerId }; warZug.current = false; },
    onPointerMove: (e: RPointerEvent<HTMLElement>) => {
      const z = zug.current; if (!z || z.id !== e.pointerId) return;
      const d = e.clientY - z.start;
      if (!z.gezogen && Math.abs(d) < WEG) return;
      if (!z.gezogen) { z.gezogen = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ohne Fangen geht es auch */ } }
      setY(begrenzt(z.y0 + d));
    },
    onPointerUp: (e: RPointerEvent<HTMLElement>) => {
      const z = zug.current; zug.current = null; if (!z?.gezogen) return;
      warZug.current = true;
      const ende = begrenzt(z.y0 + e.clientY - z.start);
      setY(ende); try { localStorage.setItem(LAGE, String(ende)); } catch { /* gilt bis zum Neuladen */ }
    },
    onPointerCancel: () => { zug.current = null; },
  };
  return { y, griff, warTipp: () => { const w = !warZug.current; warZug.current = false; return w; } };
}

/**
 * Seitenleiste in der schmalen Ansicht (Klaus 18.11.2026; Vorbild: Seitenleiste der Familienakte, Maße von dort):
 * ein schmaler Griff am rechten Rand, mittig, fest. Ein Tipp öffnet Knöpfe mit Symbol und Wort – nach oben, nach unten, zurück
 * und die Seiten der App. Nach jedem Tipp klappt sie zu; Tipp daneben oder Esc schließt. Am breiten Monitor nicht zu sehen (CSS).
 */
export function Seitenleiste<S extends string>({ seite, seiten, gehe, zurueck, fassung }: {
  seite: string; seiten: Array<{ id: S; name: string; symbol: ComponentType<{ size?: number }> }>; gehe: (s: S) => void; zurueck?: () => void; fassung: string;
}) {
  const [offen, setOffen] = useState(false);
  const ort = useRef<HTMLElement>(null);
  const griffRef = useRef<HTMLButtonElement>(null);
  useNahGross(griffRef);
  const lage = useSenkrecht();
  useEffect(() => { setOffen(false); }, [seite]);
  useEffect(() => {
    if (!offen) return;
    const weg = (e: Event) => { if (!ort.current?.contains(e.target as Node)) setOffen(false); };
    const taste = (e: KeyboardEvent) => { if (e.key === "Escape") setOffen(false); };
    document.addEventListener("pointerdown", weg); document.addEventListener("keydown", taste);
    return () => { document.removeEventListener("pointerdown", weg); document.removeEventListener("keydown", taste); };
  }, [offen]);
  const tun = (f: () => void) => () => { setOffen(false); f(); };
  return <aside ref={ort} className={`seitenleiste${offen ? " offen" : ""}`} aria-label="Seitenleiste" data-seitenleiste={offen ? "offen" : "zu"}
    style={!offen && lage.y ? { transform: `translateY(calc(-50% + ${lage.y}px))` } : undefined}>
    {offen
      ? <div className="seitenleiste-knoepfe" role="menu">
          <button type="button" className="seitenleiste-zu" onClick={() => setOffen(false)} aria-label="Seitenleiste schließen"><X size={18}/></button>
          <button type="button" role="menuitem" data-leiste="oben" onClick={tun(() => window.scrollTo({ top: 0, behavior: "smooth" }))}><ArrowUp size={20}/><span>Nach oben</span></button>
          <button type="button" role="menuitem" data-leiste="unten" onClick={tun(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" }))}><ArrowDown size={20}/><span>Nach unten</span></button>
          {zurueck && <button type="button" role="menuitem" data-leiste="zurueck" onClick={tun(zurueck)}><ArrowLeft size={20}/><span>Zurück</span></button>}
          <hr/>
          {seiten.map((s) => <button key={s.id} type="button" role="menuitem" data-leiste={s.id} aria-current={seite === s.id ? "page" : undefined} onClick={tun(() => gehe(s.id))}><s.symbol size={20}/><span>{s.name}</span></button>)}
          <span className="seitenleiste-fassung" data-leiste-fassung>V {fassung}</span>
        </div>
      : <button type="button" ref={griffRef} className="seitenleiste-griff" {...lage.griff} onClick={() => { if (lage.warTipp()) setOffen(true); }} aria-label="Seitenleiste öffnen: nach oben, nach unten, zurück, Seiten" title="Seitenleiste" data-leiste-griff><span aria-hidden="true"/></button>}
  </aside>;
}
