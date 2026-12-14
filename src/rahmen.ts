/**
 * Betrieb im Rahmen einer anderen App (Klaus 17.11.2026: der Datei-Organizer läuft als Klon in der Privaten Akte).
 * Die Hülle setzt VOR dem Start der App `window.DO_RAHMEN` (ihre Brücke ist das erste Skript der Seite). Dann gilt:
 *  - kein eigener Service Worker (der Vorrat gehört der Hülle),
 *  - auf der Seite „Familienakte“ steht zuerst „An die <Name> übergeben“: der sortierte Stapel geht samt Index
 *    (organizer-index.json als Text) und den Originalen als Dateien direkt an die Hülle – ohne Ordnerwahl, ohne Download.
 * Ohne `DO_RAHMEN` (Web-App, Android, Windows) ändert sich nichts.
 */
export type RahmenPaket = { ordner: string; index: string; dateien: Array<{ pfad: string; datei: File }>; fehlen: string[] };
export type RahmenZeile = { text: string; y: number; x: number; w: number; h: number; unsicher?: Array<{ s: number; l: number }> };
/** Antwort der Hülle; `fehler` je Datei (Pfad → Text) steht danach an der Zeile in „Sortieren“. */
export type RahmenAntwort = { ok: boolean; text?: string; fehler?: Array<{ pfad: string; text: string }> };
export type Rahmen = { name: string; uebergeben: (p: RahmenPaket) => Promise<RahmenAntwort>;
  // ---- optionale Haken (A2', 0.4.42); fehlen sie, ändert sich nichts ----
  /** Ziel der Übergabe, wie die Hülle es nennt (wird oben gezeigt und bestätigt), z. B. „Private Akte · Eingang“. */
  ziel?: string;
  /** Fortschritt an die Hülle (ein Vorgang, benannt); null = fertig. */
  fortschritt?: (f: { text: string; wert?: number; max?: number } | null) => void;
  /** Texterkennung der Hülle: dann nutzt der Organizer sie, und seine Karte „Texterkennung“ entfällt. */
  ocr?: (c: HTMLCanvasElement) => Promise<RahmenZeile[]>;
  /** Ordnerwahl der Hülle (0.4.42, Android im Rahmen: dort gibt es im Fenster des Organizers keine echte Ordnerwahl): alle Dateien des
   *  gewählten Ordners samt Unterordnern. null = abgebrochen. Fehlt der Haken, nimmt der Organizer seine eigene Ordnerwahl. */
  ordnerWaehlen?: () => Promise<{ name: string; dateien: File[] } | null>;
};

export function rahmen(): Rahmen | null {
  const r = typeof window !== "undefined" ? (window as Window & { DO_RAHMEN?: Partial<Rahmen> }).DO_RAHMEN : undefined;
  if (!(r && typeof r.name === "string" && r.name && typeof r.uebergeben === "function")) return null;
  // Haken nur, wenn sie die richtige Art haben – sonst so, als gäbe es sie nicht.
  return { name: r.name, uebergeben: r.uebergeben.bind(r), ...(typeof r.ziel === "string" && r.ziel.trim() ? { ziel: r.ziel.trim() } : {}),
    ...(typeof r.fortschritt === "function" ? { fortschritt: r.fortschritt.bind(r) } : {}), ...(typeof r.ocr === "function" ? { ocr: r.ocr.bind(r) } : {}),
    ...(typeof r.ordnerWaehlen === "function" ? { ordnerWaehlen: r.ordnerWaehlen.bind(r) } : {}) };
}

/**
 * Übergabe aus der eigenständigen Web-App (0.4.19, Klaus 18.11.2026: „oben fehlt der Knopf an die Familienakte übergeben“).
 * Die Private Akte liegt unter derselben Adresse (github.io) wie der Organizer. Der Knopf öffnet sie im selben Browser
 * (`/Private-Akte/?empfang=organizer`); sie meldet sich, sobald ihr Tresor offen ist („pa-empfang-bereit“), und bekommt dann
 * dasselbe Paket wie im Rahmen („pa-organizer-uebergabe“) – Nachrichten nur zwischen Fenstern derselben Adresse.
 */
export const AKTE_ADRESSE = "/Private-Akte/?empfang=organizer";
export function aktePartner(w: Window | null): Rahmen {
  return {
    name: "Private Akte",
    uebergeben: (p) => new Promise((fertig) => {
      if (!w) { fertig({ ok: false, text: "Die Private Akte ließ sich nicht öffnen (Pop-ups erlaubt?)." }); return; }
      const id = Math.random().toString(36).slice(2); let gesendet = false;
      const ende = (e: { ok: boolean; text?: string }) => { removeEventListener("message", hoer); clearTimeout(uhr); fertig(e); };
      const hoer = (ev: MessageEvent) => {
        if (ev.origin !== location.origin || ev.source !== w) return;
        const d = (ev.data || {}) as { typ?: string; id?: string; ok?: boolean; text?: string };
        if (d.typ === "pa-empfang-bereit" && !gesendet) { gesendet = true; w.postMessage({ typ: "pa-organizer-uebergabe", id, ordner: p.ordner, index: p.index, dateien: p.dateien, fehlen: p.fehlen }, location.origin); }
        if (d.typ === "pa-organizer-angenommen" && d.id === id) ende({ ok: !!d.ok, text: d.text });
      };
      const uhr = setTimeout(() => ende({ ok: false, text: "Die Private Akte hat nicht geantwortet. Bitte dort einmal öffnen und noch einmal versuchen." }), 120000);
      addEventListener("message", hoer);
    }),
  };
}
