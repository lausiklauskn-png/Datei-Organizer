// Teile aus Trennen und Zusammenführen liegen nicht im gewählten Ordner (die Originale bleiben unberührt), sondern im Gerätespeicher
// der App (IndexedDB „DateiOrganizerTeile1“), bis sie übergeben oder entfernt sind. Pfade beginnen mit „Stapel/“.
export const TEIL_ORDNER = "Stapel";
const FACH = "teile";
function db(): Promise<IDBDatabase | null> {
  return new Promise((ok) => { try { const r = indexedDB.open("DateiOrganizerTeile1", 1); r.onupgradeneeded = () => r.result.createObjectStore(FACH); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
}
export async function teilMerken(pfad: string, bytes: Uint8Array) {
  const d = await db(); if (!d) return false;
  try { return await new Promise<boolean>((ok) => { const t = d.transaction(FACH, "readwrite"); t.objectStore(FACH).put(new Blob([bytes as BlobPart], { type: "application/pdf" }), pfad); t.oncomplete = () => ok(true); t.onerror = () => ok(false); }); } finally { d.close(); }
}
export async function teilHolen(pfad: string): Promise<Blob | null> {
  const d = await db(); if (!d) return null;
  try { return await new Promise((ok) => { const r = d.transaction(FACH, "readonly").objectStore(FACH).get(pfad); r.onsuccess = () => ok((r.result as Blob) || null); r.onerror = () => ok(null); }); } finally { d.close(); }
}
export async function teileVergessen(pfade: string[]) {
  const d = await db(); if (!d || !pfade.length) { d?.close(); return; }
  try { await new Promise<void>((ok) => { const t = d.transaction(FACH, "readwrite"); for (const p of pfade) t.objectStore(FACH).delete(p); t.oncomplete = () => ok(); t.onerror = () => ok(); }); } finally { d.close(); }
}
export const istTeil = (pfad: string) => pfad.startsWith(`${TEIL_ORDNER}/`);
