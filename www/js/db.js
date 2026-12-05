/* db.js — tiny IndexedDB wrapper for the recent files library */
const DB = 'pdfmaster';
const VER = 1;
let dbp;

function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode) {
  const d = await db();
  return d.transaction('files', mode).objectStore('files');
}
function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

export async function putFile(rec) {
  const st = await tx('readwrite');
  return req(st.put(rec));
}
export async function allFiles() {
  const st = await tx('readonly');
  const list = await req(st.getAll());
  return list.sort((a, b) => b.openedAt - a.openedAt);
}
export async function getFile(id) {
  const st = await tx('readonly');
  return req(st.get(id));
}
export async function delFile(id) {
  const st = await tx('readwrite');
  return req(st.delete(id));
}
export async function clearFiles() {
  const st = await tx('readwrite');
  return req(st.clear());
}
export async function updateFile(id, patch) {
  const rec = await getFile(id);
  if (!rec) return;
  Object.assign(rec, patch);
  return putFile(rec);
}
