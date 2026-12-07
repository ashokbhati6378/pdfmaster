/* core.js — shared helpers: DOM, toast, busy, files, pdf-lib wrappers */
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};

const { PDFDocument, StandardFonts, rgb, degrees } = window.PDFLib;
export { PDFDocument, StandardFonts, rgb, degrees };

export const pdfjs = window.pdfjsLib;
pdfjs.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';

/* ---------- feedback ---------- */
let toastT;
export function toast(msg, ms = 2400) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms);
}

export function busy(on, label = 'Working…') {
  const b = document.getElementById('busy');
  document.getElementById('busyLabel').textContent = label;
  b.classList.toggle('hidden', !on);
}

/* ---------- modal ---------- */
export function modal({ title, body, actions = [], onClose }) {
  const ov = document.getElementById('overlay');
  document.getElementById('modalTitle').textContent = title;
  const bodyEl = document.getElementById('modalBody');
  bodyEl.innerHTML = '';
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body) bodyEl.appendChild(body);
  const foot = document.getElementById('modalFoot');
  foot.innerHTML = '';
  actions.forEach(a => {
    const b = el('button', a.primary ? 'primary' : '', a.label);
    b.onclick = async () => {
      if (b.disabled) return;
      b.disabled = true;
      let keep = false;
      try { keep = a.onClick ? await a.onClick(bodyEl, b) : false; }
      catch (err) { console.error(err); toast(err && err.message ? err.message : 'Something went wrong'); }
      b.disabled = false;
      if (keep !== true) close();
    };
    foot.appendChild(b);
  });
  const api = { bodyEl, close: null, onClose };
  function close() {
    ov.classList.remove('open');
    api.onClose && api.onClose();
  }
  api.close = close;
  document.getElementById('modalClose').onclick = close;
  ov.onclick = e => { if (e.target === ov) close(); };
  ov.classList.add('open');
  return api;
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const ov = document.getElementById('overlay');
  if (ov && ov.classList.contains('open')) document.getElementById('modalClose').click();
});

export function sheet(title, node) {
  const s = document.getElementById('readerSheet');
  document.getElementById('sheetTitle').textContent = title;
  const b = document.getElementById('sheetBody');
  b.innerHTML = '';
  if (typeof node === 'string') b.innerHTML = node; else b.appendChild(node);
  s.classList.add('open');
  return { close: () => s.classList.remove('open'), body: b };
}
document.getElementById('sheetClose').onclick = () => document.getElementById('readerSheet').classList.remove('open');

/* ---------- files ---------- */
export async function fileBytes(file) {
  return new Uint8Array(await file.arrayBuffer());
}
export function bytesToBlob(bytes, type = 'application/pdf') {
  return new Blob([bytes], { type });
}
function webDownload(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Saved: ' + name);
}

/* On Android (Capacitor) a blob download does nothing, so save straight to the
   phone's Downloads/PDF Master folder through the native bridge, fall back to
   the Filesystem plugin (Documents) and finally to the system share sheet. */
async function nativeDeliver(blob, name) {
  const Cap = window.Capacitor;
  if (!Cap || !Cap.isNativePlatform || !Cap.isNativePlatform()) return false;
  const Fs = Cap.Plugins && Cap.Plugins.Filesystem;
  const Sh = Cap.Plugins && Cap.Plugins.Share;
  const Host = window.PdfMasterHost;
  if (!Fs && !Host) return false;
  try {
    const b64 = await new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result).split(',')[1]);
      fr.onerror = rej;
      fr.readAsDataURL(blob);
    });
    const safe = name.replace(/[\\/:*?"<>|]+/g, '-');
    let savedTo = '';
    if (Host && Host.saveFile) {
      try {
        if (Host.saveFile(b64, safe, blob.type || 'application/pdf')) savedTo = 'Downloads/PDF Master/' + safe;
      } catch (_) { /* ignore */ }
    }
    if (!savedTo && Fs) {
      try {
        await Fs.writeFile({ path: 'PDF Master/' + safe, data: b64, directory: 'DOCUMENTS', recursive: true });
        savedTo = 'Documents/PDF Master/' + safe;
      } catch (_) { /* scoped storage — fall back to the share sheet */ }
    }
    if (savedTo) toast('Saved to ' + savedTo);
    if (!savedTo && Sh && Fs) {
      try {
        const w = await Fs.writeFile({ path: safe, data: b64, directory: 'CACHE', recursive: true });
        await Sh.share({ title: safe, url: w.uri, dialogTitle: 'Save or share ' + safe });
      } catch (_) { /* user dismissed the sheet */ }
    }
    return true;
  } catch (e) {
    return false;
  }
}

export function saveBytes(bytes, name, type = 'application/pdf') {
  return saveBlob(bytesToBlob(bytes, type), name);
}
export function saveBlob(blob, name) {
  nativeDeliver(blob, name).then(ok => { if (!ok) webDownload(blob, name); });
  return blob;
}

export async function shareBlob(blob, name) {
  const Cap = window.Capacitor;
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  // Android WebView has no navigator.share for files — use the Capacitor plugins.
  if (Cap && Cap.isNativePlatform && Cap.isNativePlatform()) {
    const Fs = Cap.Plugins && Cap.Plugins.Filesystem;
    const Sh = Cap.Plugins && Cap.Plugins.Share;
    if (Fs && Sh) {
      try {
        const b64 = await new Promise(res => {
          const fr = new FileReader();
          fr.onload = () => res(String(fr.result).split(',')[1]);
          fr.readAsDataURL(blob);
        });
        const safe = name.replace(/[\\/:*?"<>|]+/g, '-');
        const w = await Fs.writeFile({ path: safe, data: b64, directory: 'CACHE', recursive: true });
        await Sh.share({ title: safe, url: w.uri, dialogTitle: 'Share ' + safe });
        return true;
      } catch (_) { /* fall through */ }
    }
  }
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; } catch (_) { return true; }
  }
  if (navigator.share) {
    try { await navigator.share({ title: name, text: name }); return true; } catch (_) { return true; }
  }
  return false;
}
/* ---- device file access ----
   On Android the Capacitor FilePicker plugin opens the system file browser (SAF),
   so the user can pick from Downloads, Drive, SD card, WhatsApp folders, etc. */
function nativePicker() {
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return null;
  return (C.Plugins && C.Plugins.FilePicker) || null;
}
export const canBrowseDevice = () => !!nativePicker();

function pickedToFile(f) {
  const bytes = b64ToBytes(f.data || '');
  return {
    name: f.name || 'document.pdf',
    size: f.size || bytes.byteLength,
    type: f.mimeType || 'application/pdf',
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    text: async () => new TextDecoder('utf-8').decode(bytes),
    slice: (a, b, t) => new Blob([bytes]).slice(a, b, t),
    _bytes: bytes,
  };
}

const EXT_MIME = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};
function nativeTypes(accept) {
  const out = new Set();
  String(accept).split(',').map(s => s.trim()).filter(Boolean).forEach(t => {
    const m = t.startsWith('.') ? EXT_MIME[t.toLowerCase()] : t;
    if (m) out.add(m);
  });
  return out.size ? [...out] : ['*/*'];
}

export async function pickFile(accept = 'application/pdf', multiple = false) {
  const FP = nativePicker();
  if (FP) {
    try {
      const types = nativeTypes(accept);
      const res = await FP.pickFiles({ types, multiple, readData: true });
      const files = (res && res.files ? res.files : []).filter(f => f && (f.data || f.path));
      if (!files.length) return multiple ? [] : null;
      const mapped = files.map(pickedToFile);
      return multiple ? mapped : mapped[0];
    } catch (e) {
      if (/cancel/i.test(String(e && e.message))) return multiple ? [] : null;
      console.warn('native picker unavailable, falling back', e);
    }
  }
  return new Promise(res => {
    const inp = document.getElementById('hiddenFile');
    inp.value = '';
    inp.accept = accept;
    inp.multiple = multiple;
    inp.onchange = () => res(multiple ? [...inp.files] : (inp.files[0] || null));
    inp.oncancel = () => res(multiple ? [] : null);
    inp.click();
  });
}
export const kb = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
export const baseName = n => (n || 'document').replace(/\.[^.]+$/, '');
export const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- pdf helpers ---------- */
export async function openPdf(file, password) {
  const bytes = file instanceof Uint8Array ? file : await fileBytes(file);
  const doc = await pdfjs.getDocument({ data: bytes.slice(0), password }).promise;
  return { bytes, doc };
}
export async function loadPdfLib(bytes) {
  return PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
}

/* Cheap check for an /Encrypt entry in the trailer or xref stream. */
export function isEncrypted(bytes) {
  const len = bytes.length;
  const slice = len > 40 * 1048576 ? bytes.subarray(len - 65536) : bytes;
  let str = '';
  const CH = 1 << 20;
  for (let i = 0; i < slice.length; i += CH) str += String.fromCharCode.apply(null, slice.subarray(i, i + CH));
  return /\/Encrypt\s*\d+\s+\d+\s+R|\/Encrypt\s*<</.test(str);
}
/* Load a PDF for editing with pdf-lib. Encrypted files cannot be edited safely
   (pdf-lib would write the still-encrypted streams back out as garbage). */
export async function loadEditable(bytes) {
  if (isEncrypted(bytes)) {
    const e = new Error('This PDF is password protected. Use Tools → Unlock PDF first.');
    e.name = 'EncryptedPdf';
    throw e;
  }
  return PDFDocument.load(bytes, { ignoreEncryption: true });
}

/* Decode any image (JPG/PNG/WebP/HEIC where supported), apply EXIF rotation and
   return JPEG bytes ready for pdf-lib. Large photos are downscaled. */
export async function imageToJpeg(file, { maxSide = 3000, quality = 0.9 } = {}) {
  const blob = file instanceof Blob ? file : new Blob([await file.arrayBuffer()], { type: file.type || 'image/jpeg' });
  let bmp;
  try { bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
  catch (_) {
    bmp = await new Promise((res, rej) => {
      const url = URL.createObjectURL(blob);
      const im = new Image();
      im.onload = () => { res(im); setTimeout(() => URL.revokeObjectURL(url), 2000); };
      im.onerror = () => rej(new Error('Image could not be read: ' + (file.name || 'unknown')));
      im.src = url;
    });
  }
  const w0 = bmp.width || bmp.naturalWidth, h0 = bmp.height || bmp.naturalHeight;
  const sc = Math.min(1, maxSide / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * sc)); c.height = Math.max(1, Math.round(h0 * sc));
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // flatten transparency
  g.drawImage(bmp, 0, 0, c.width, c.height);
  if (bmp.close) bmp.close();
  const out = b64ToBytes(c.toDataURL('image/jpeg', quality).split(',')[1]);
  freeCanvas(c);
  return out;
}

/* Standard PDF fonts only cover WinAnsi. Replace anything else so pdf-lib
   does not throw, and report whether characters were lost. */
export function toWinAnsi(str) {
  let lost = false;
  const text = String(str ?? '')
    .replace(/\t/g, '    ')
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF\u2022\u20AC]/g, ch => { if (/[\r\n]/.test(ch)) return ch; lost = true; return '?'; });
  return { text, lost };
}
export const needsUnicode = str => /[^\x09\x0A\x0D\x20-\x7E\xA1-\xFF\u2018\u2019\u201C\u201D\u2013\u2014\u2026\u2022\u20AC]/.test(String(str ?? ''));
export async function renderPageCanvas(doc, num, scale = 1.4) {
  const page = await doc.getPage(num);
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.ceil(vp.width);
  c.height = Math.ceil(vp.height);
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp, background: '#fff' }).promise;
  return c;
}
export function freeCanvas(c) { if (c) { c.width = 0; c.height = 0; } }
export function canvasToJpeg(c, quality = 0.72) {
  return c.toDataURL('image/jpeg', quality).split(',')[1];
}
export function canvasToPng(c) {
  return c.toDataURL('image/png').split(',')[1];
}
export function b64ToBytes(b64) {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/* page range parser: "1-3,5,8-" */
export function parseRange(str, max) {
  const set = new Set();
  (str || '').split(',').forEach(part => {
    part = part.trim(); if (!part) return;
    const m = part.match(/^(\d+)?\s*-\s*(\d+)?$/);
    if (m) {
      const a = m[1] ? +m[1] : 1, b = m[2] ? +m[2] : max;
      for (let i = Math.max(1, a); i <= Math.min(max, b); i++) set.add(i);
    } else if (/^\d+$/.test(part)) set.add(+part);
  });
  return [...set].sort((a, b) => a - b);
}
