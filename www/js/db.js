/* db.js — tiny IndexedDB wrapper for the recent files library.
   v2: file bytes live in their own store so listing the library only reads
   small metadata records instead of loading every PDF into memory. */
const DB = 'pdfmaster';
const VER = 2;
let dbp;

function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('data')) d.createObjectStore('data', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbp = null; rej(r.error); };
  });
  return dbp;
}
async function stores(mode) {
  const d = await db();
  const t = d.transaction(['files', 'data'], mode);
  return { files: t.objectStore('files'), data: t.objectStore('data'), done: new Promise((res, rej) => {
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Storage write failed (device full?)'));
  }) };
}
function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

/* Records saved by older versions kept `bytes` inside the metadata record. */
function meta(rec) {
  if (!rec) return rec;
  const { bytes, ...rest } = rec;
  return rest;
}

export async function putFile(rec) {
  const { bytes, ...rest } = rec;
  const s = await stores('readwrite');
  s.files.put(rest);
  if (bytes) s.data.put({ id: rec.id, bytes });
  await s.done;
  return rec.id;
}
export async function allFiles() {
  const s = await stores('readonly');
  const list = await req(s.files.getAll());
  return list.map(meta).sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0));
}
/* Full record including bytes. */
export async function getFile(id) {
  const s = await stores('readonly');
  const rec = await req(s.files.get(id));
  if (!rec) return rec;
  if (rec.bytes) return rec;                 // legacy record
  const d = await req(s.data.get(id));
  return { ...rec, bytes: d ? d.bytes : null };
}
export async function delFile(id) {
  const s = await stores('readwrite');
  s.files.delete(id);
  s.data.delete(id);
  await s.done;
}
export async function clearFiles() {
  const s = await stores('readwrite');
  s.files.clear();
  s.data.clear();
  await s.done;
}
/* Patch metadata only — never rewrites the PDF bytes. */
export async function updateFile(id, patch) {
  const s = await stores('readwrite');
  const rec = await req(s.files.get(id));
  if (!rec) return;
  Object.assign(rec, patch);
  s.files.put(rec);
  await s.done;
}
