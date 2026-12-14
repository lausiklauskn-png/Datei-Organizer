// Ordnerwahl mit Unterordnern (0.4.42). Klaus' Test am Android-Tablet: „Ordner wählen …“ und „Ordner hochladen“ ließen nur einzelne
// Dateien zu – die Ordnerwahl des Browsers (<input webkitdirectory>) gibt es in der Android-WebView nicht. Reihenfolge:
//  1. Ordnerwahl der Hülle (DO_RAHMEN.ordnerWaehlen), wenn der Organizer in einer anderen App läuft,
//  2. die App selbst (Android/Windows: FamilyFolders.ordnerWaehlen, SAF-Baum mit Unterordnern),
//  3. der Browser (showDirectoryPicker),
//  4. sonst sagt `null` in `weg`: die App nimmt ihr <input webkitdirectory>.
import { nativerOrdner, nativWaehlen, nativWieder, nativGemerkt, type Quelle } from "./quellen.ts";
import { rahmen } from "./rahmen.ts";

export type OrdnerInhalt = { name: string; dateien: File[] };
type Handle = { kind: "file" | "directory"; name: string; values?: () => AsyncIterable<Handle>; getFile?: () => Promise<File> };
const picker = () => (window as unknown as { showDirectoryPicker?: (o?: unknown) => Promise<Handle> }).showDirectoryPicker;
const UEBERSPRINGEN = (n: string) => n.startsWith(".") || n === "Thumbs.db" || n === "desktop.ini";

/** Welcher Weg gilt hier? null = nur die Ordner-Eingabe des Browsers. */
export function ordnerWeg(): "rahmen" | "app" | "browser" | null {
  if (rahmen()?.ordnerWaehlen) return "rahmen";
  if (nativerOrdner()) return "app";
  if (typeof picker() === "function") return "browser";
  return null;
}
/** Datei mit ihrem Weg im Ordner (Unterordner bleiben im Namen des Wegs erhalten – gleiche Dateinamen in zwei Unterordnern stoßen nicht zusammen). */
const mitWeg = (f: File, weg: string): File => { try { Object.defineProperty(f, "ordnerWeg", { value: weg, configurable: true }); } catch { /* ohne Weg: nur der Name */ } return f; };
export const wegVon = (f: File): string => (f as File & { ordnerWeg?: string; webkitRelativePath?: string }).ordnerWeg || (f as File & { webkitRelativePath?: string }).webkitRelativePath?.split("/").slice(1).join("/") || f.name;

async function ausQuelle(q: Quelle): Promise<OrdnerInhalt> {
  const dateien: File[] = [];
  for (const d of await q.dateien()) dateien.push(mitWeg(new File([await d.lesen() as BlobPart], d.name, { lastModified: d.geaendert }), d.pfad));
  return { name: q.name, dateien };
}
async function ausHandle(h: Handle): Promise<OrdnerInhalt> {
  const dateien: File[] = [];
  const lauf = async (d: Handle, weg: string, tiefe: number) => {
    if (tiefe > 12 || !d.values) return;
    for await (const e of d.values()) {
      if (UEBERSPRINGEN(e.name)) continue;
      const p = weg ? `${weg}/${e.name}` : e.name;
      if (e.kind === "directory") await lauf(e, p, tiefe + 1); else if (e.getFile) dateien.push(mitWeg(await e.getFile(), p));
    }
  };
  await lauf(h, "", 0);
  return { name: h.name, dateien };
}
let merkId = "";
/** Ordner wählen und alle Dateien darin (mit Unterordnern) holen. null = abgebrochen. Wirft, wenn es hier keinen Weg gibt. */
export async function ordnerInhaltWaehlen(): Promise<OrdnerInhalt | null> {
  const weg = ordnerWeg();
  if (weg === "rahmen") { const r = await rahmen()!.ordnerWaehlen!(); return r && Array.isArray(r.dateien) ? { name: String(r.name || "Ordner"), dateien: r.dateien.filter((f) => f instanceof File) } : null; }
  if (weg === "app") { const q = await nativWaehlen(); if (!q) return null; merkId = (await nativGemerkt().catch(() => [])).find((g) => g.name === q.name)?.id || ""; return ausQuelle(q); }
  if (weg === "browser") { try { return await ausHandle(await picker()!({ mode: "read", id: "datei-organizer-stapel" })); } catch (e) { if ((e as Error).name === "AbortError") return null; throw e; } }
  throw new Error("Hier gibt es keine Ordnerwahl.");
}
/** Zuletzt gewählter Ordner der App (nur Android/Windows: dauerhafte Freigabe). */
export const ordnerGemerkt = (): { name: string } | null => null;
export async function ordnerWieder(): Promise<OrdnerInhalt | null> { if (!merkId) return null; return ausQuelle(await nativWieder(merkId)); }
