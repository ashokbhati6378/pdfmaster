/* ================= DOCUMENT SCANNER =================
   Adobe-Scan style, fully offline: page detection → corner crop → filters →
   brightness/contrast → multi-page PDF. Pure canvas/JS, no OpenCV. */
import { el, toast, busy, pickFile, canvasToJpeg, canvasToPng, b64ToBytes, PDFDocument } from './core.js';

const A4 = [595.28, 841.89];
const MAX_SIDE = 1900;   // longest side of each PDF page
const JPEG_Q = 0.8;
const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));

/* ---------- image loading ---------- */
async function loadBitmap(src) {
  if (!src) throw new Error('No image');
  // Already a drawable canvas/image/bitmap
  if (src instanceof HTMLCanvasElement || src instanceof HTMLImageElement) return src;
  if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) return src;
  if (src && (src instanceof Blob)) {
    try { return await createImageBitmap(src); } catch (_) { /* fall through */ }
  }
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  try {
    return await new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('Image could not be read'));
      im.src = url;
    });
  } finally {
    if (typeof src !== 'string') setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

const nw = o => o.naturalWidth || o.width;
const nh = o => o.naturalHeight || o.height;

function scaledCanvas(src, maxSide) {
  const s = Math.min(1, maxSide / Math.max(nw(src), nh(src)));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(nw(src) * s));
  c.height = Math.max(1, Math.round(nh(src) * s));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/* ---------- corner detection ---------- */
function otsuFrom(values) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < values.length; i++) hist[values[i]]++;
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = -1, thr = 127;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; thr = i; }
  }
  return thr;
}

function boxBlurGray(g, w, h, r) {
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += g[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = sum / (r * 2 + 1);
      sum += g[y * w + Math.min(w - 1, x + r + 1)] - g[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / (r * 2 + 1);
      sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

function morph(mask, w, h, dilate) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let hit = dilate ? 0 : 1;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          const v = nx < 0 || ny < 0 || nx >= w || ny >= h ? 0 : mask[ny * w + nx];
          if (dilate && v) { hit = 1; dy = 2; break; }
          if (!dilate && !v) { hit = 0; dy = 2; break; }
        }
      }
      out[y * w + x] = hit;
    }
  }
  return out;
}

/**
 * Guess the document quad. Returns 4 normalized points (tl,tr,br,bl).
 * Works on a 360px copy: biggest paper-like component, diagonal extremes.
 */
export function detectCorners(bmp) {
  const small = scaledCanvas(bmp, 360);
  const w = small.width, h = small.height, n = w * h;
  const d = small.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const gray = new Uint8Array(n);
  let border = 0, bn = 0, centre = 0, cn = 0;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const p = i * 4;
      const v = (d[p] * 0.299 + d[p + 1] * 0.587 + d[p + 2] * 0.114) | 0;
      gray[i] = v;
      if (x < w * 0.08 || x > w * 0.92 || y < h * 0.08 || y > h * 0.92) { border += v; bn++; }
      else { centre += v; cn++; }
    }
  }
  const paperBright = centre / Math.max(1, cn) >= border / Math.max(1, bn);
  const smooth = boxBlurGray(gray, w, h, 2);
  const thr = otsuFrom(smooth);
  let mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = (paperBright ? smooth[i] >= thr : smooth[i] <= thr) ? 1 : 0;
  mask = morph(morph(mask, w, h, true), w, h, false);

  const fallback = inset => [
    { x: inset, y: inset }, { x: 1 - inset, y: inset },
    { x: 1 - inset, y: 1 - inset }, { x: inset, y: 1 - inset },
  ];

  const seen = new Uint8Array(n);
  const stack = new Int32Array(n);
  let best = null;
  for (let s = 0; s < n; s++) {
    if (!mask[s] || seen[s]) continue;
    let sp = 0, area = 0, sx = 0, sy = 0, edges = 0;
    stack[sp++] = s; seen[s] = 1;
    const pts = [];
    while (sp) {
      const i = stack[--sp];
      const x = i % w, y = (i / w) | 0;
      area++; sx += x; sy += y; pts.push(i);
      if (x <= 1) edges |= 1;
      if (x >= w - 2) edges |= 2;
      if (y <= 1) edges |= 4;
      if (y >= h - 2) edges |= 8;
      if (x > 0 && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack[sp++] = i - 1; }
      if (x < w - 1 && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack[sp++] = i + 1; }
      if (y > 0 && mask[i - w] && !seen[i - w]) { seen[i - w] = 1; stack[sp++] = i - w; }
      if (y < h - 1 && mask[i + w] && !seen[i + w]) { seen[i + w] = 1; stack[sp++] = i + w; }
    }
    if (area < n * 0.04) continue;
    const cent = 1 - Math.hypot(sx / area - w / 2, sy / area - h / 2) / Math.hypot(w / 2, h / 2);
    let edgeCount = 0;
    for (let b = 0; b < 4; b++) if (edges & (1 << b)) edgeCount++;
    if (edgeCount >= 3 && area < n * 0.5) continue;
    const score = area * (0.35 + cent);
    if (!best || score > best.score) best = { score, pts, w };
  }
  if (!best) return fallback(0.04);

  let tl = null, tr = null, br = null, bl = null, a = 1e9, b2 = -1e9, c = -1e9, d2 = 1e9;
  for (const i of best.pts) {
    const x = i % w, y = (i / w) | 0;
    const sum = x + y, dif = x - y;
    if (sum < a) { a = sum; tl = { x, y }; }
    if (sum > b2) { b2 = sum; br = { x, y }; }
    if (dif > c) { c = dif; tr = { x, y }; }
    if (dif < d2) { d2 = dif; bl = { x, y }; }
  }
  if (!tl || !tr || !br || !bl) return fallback(0.04);
  const pts = [tl, tr, br, bl].map(p => ({ x: p.x / w, y: p.y / h }));
  const area = 0.5 * Math.abs(
    pts[0].x * pts[1].y - pts[1].x * pts[0].y +
    pts[1].x * pts[2].y - pts[2].x * pts[1].y +
    pts[2].x * pts[3].y - pts[3].x * pts[2].y +
    pts[3].x * pts[0].y - pts[0].x * pts[3].y
  );
  const side = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  if (area < 0.12 || area > 0.995) return fallback(0.035);
  if ([side(pts[0], pts[1]), side(pts[1], pts[2]), side(pts[2], pts[3]), side(pts[3], pts[0])].some(v => v < 0.15)) return fallback(0.035);
  return pts;
}

/* ---------- perspective warp ---------- */
function solve8(A, b) {
  const n = 8;
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    if (Math.abs(A[piv][col]) < 1e-9) return null;
    if (piv !== col) { [A[col], A[piv]] = [A[piv], A[col]]; [b[col], b[piv]] = [b[piv], b[col]]; }
    const p = A[col][col];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = A[r][col] / p;
      if (!f) continue;
      for (let c = col; c < n; c++) A[r][c] -= f * A[col][c];
      b[r] -= f * b[col];
    }
  }
  return b.map((v, i) => v / A[i][i]);
}

/** Warp the normalized quad of src into a straight rectangle (true homography). */
export function warpQuad(src, corners) {
  const sw = nw(src), sh = nh(src);
  const P = corners.map(p => ({ x: p.x * sw, y: p.y * sh }));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let w = Math.round(Math.max(dist(P[0], P[1]), dist(P[3], P[2])));
  let h = Math.round(Math.max(dist(P[0], P[3]), dist(P[1], P[2])));
  const s = Math.min(1, MAX_SIDE / Math.max(w, h));
  w = Math.max(40, Math.round(w * s));
  h = Math.max(40, Math.round(h * s));

  const dst = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = dst[i], { x, y } = P[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
  }
  const m = solve8(A, b);
  if (!m) return scaledCanvas(src, MAX_SIDE);

  const srcC = document.createElement('canvas');
  srcC.width = sw; srcC.height = sh;
  const sg = srcC.getContext('2d', { willReadFrequently: true });
  sg.drawImage(src, 0, 0, sw, sh);
  const sd = sg.getImageData(0, 0, sw, sh).data;

  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const octx = out.getContext('2d');
  const od = octx.createImageData(w, h);
  const dd = od.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const den = m[6] * x + m[7] * y + 1;
      const srcX = (m[0] * x + m[1] * y + m[2]) / den;
      const srcY = (m[3] * x + m[4] * y + m[5]) / den;
      const i = (y * w + x) * 4;
      if (srcX < 0 || srcY < 0 || srcX > sw - 1 || srcY > sh - 1) { dd[i] = dd[i + 1] = dd[i + 2] = 255; dd[i + 3] = 255; continue; }
      const x0 = srcX | 0, y0 = srcY | 0;
      const x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
      const fx = srcX - x0, fy = srcY - y0;
      const p00 = (y0 * sw + x0) * 4, p10 = (y0 * sw + x1) * 4, p01 = (y1 * sw + x0) * 4, p11 = (y1 * sw + x1) * 4;
      for (let k = 0; k < 3; k++) {
        const top = sd[p00 + k] + (sd[p10 + k] - sd[p00 + k]) * fx;
        const bot = sd[p01 + k] + (sd[p11 + k] - sd[p01 + k]) * fx;
        dd[i + k] = top + (bot - top) * fy;
      }
      dd[i + 3] = 255;
    }
  }
  octx.putImageData(od, 0, 0);
  return out;
}

/* ---------- filters ---------- */
function lumaPercentiles(d) {
  const hist = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < d.length; i += 16) {
    const v = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0;
    hist[v]++; total++;
  }
  const at = f => {
    let acc = 0; const target = total * f;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= target) return i; }
    return 255;
  };
  return [at(0.005), at(0.995)];
}

function blurredCopy(srcCanvas, scale) {
  const w = Math.max(8, Math.round(srcCanvas.width / scale));
  const h = Math.max(8, Math.round(srcCanvas.height / scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  try { g.filter = `blur(${Math.max(6, Math.round(w / 14))}px)`; } catch (_) { }
  g.drawImage(srcCanvas, 0, 0, w, h);
  return { d: g.getImageData(0, 0, w, h).data, w, h };
}

/** Apply a scan look. mode: original | auto | magic | gray | bw */
export function applyFilter(canvas, mode) {
  if (!mode || mode === 'original') return canvas;
  const W = canvas.width, H = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const [lo, hi] = lumaPercentiles(d);
  const span = Math.max(40, hi - lo);
  const stretch = v => Math.max(0, Math.min(255, ((v - lo) / span) * 255));

  if (mode === 'gray' || mode === 'bw') {
    const bg = blurredCopy(canvas, 6);
    const n = W * H;
    const flat = new Uint8Array(n);
    for (let y = 0, i = 0; y < H; y++) {
      const by = Math.min(bg.h - 1, (y / H * bg.h) | 0);
      for (let x = 0; x < W; x++, i++) {
        const p = i * 4;
        const j = (by * bg.w + Math.min(bg.w - 1, (x / W * bg.w) | 0)) * 4;
        const g = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
        const b = Math.max(24, 0.299 * bg.d[j] + 0.587 * bg.d[j + 1] + 0.114 * bg.d[j + 2]);
        flat[i] = Math.max(0, Math.min(255, g / b * 235));
      }
    }
    if (mode === 'gray') {
      for (let i = 0, p = 0; i < n; i++, p += 4) {
        const v = stretch(flat[i]);
        d[p] = d[p + 1] = d[p + 2] = v;
      }
    } else {
      const t = otsuFrom(flat);
      for (let i = 0, p = 0; i < n; i++, p += 4) {
        const v = flat[i] > t ? 255 : 0;
        d[p] = d[p + 1] = d[p + 2] = v;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  const bg = mode === 'magic' ? blurredCopy(canvas, 6) : null;
  let gr = 1, gg = 1, gb = 1;
  if (bg) {
    let ar = 0, ag = 0, ab = 0, cnt = 0;
    for (let i = 0; i < d.length; i += 64) { ar += d[i]; ag += d[i + 1]; ab += d[i + 2]; cnt++; }
    ar /= cnt; ag /= cnt; ab /= cnt;
    const mean = (ar + ag + ab) / 3;
    const clamp = v => Math.max(0.8, Math.min(1.3, v));
    gr = clamp(mean / Math.max(1, ar)); gg = clamp(mean / Math.max(1, ag)); gb = clamp(mean / Math.max(1, ab));
  }
  for (let y = 0, i = 0; y < H; y++) {
    const by = bg ? Math.min(bg.h - 1, (y / H * bg.h) | 0) : 0;
    for (let x = 0; x < W; x++, i++) {
      const p = i * 4;
      let r = d[p], g = d[p + 1], b = d[p + 2];
      if (bg) {
        const j = (by * bg.w + Math.min(bg.w - 1, (x / W * bg.w) | 0)) * 4;
        r = Math.min(255, r / Math.max(24, bg.d[j]) * 236);
        g = Math.min(255, g / Math.max(24, bg.d[j + 1]) * 236);
        b = Math.min(255, b / Math.max(24, bg.d[j + 2]) * 236);
      }
      r = stretch(r * gr); g = stretch(g * gg); b = stretch(b * gb);
      if (mode === 'magic') {
        const l = 0.299 * r + 0.587 * g + 0.114 * b;
        r = Math.min(255, l + (r - l) * 1.22);
        g = Math.min(255, l + (g - l) * 1.22);
        b = Math.min(255, l + (b - l) * 1.22);
      } else {
        r = Math.min(255, Math.pow(r / 255, 0.94) * 255);
        g = Math.min(255, Math.pow(g / 255, 0.94) * 255);
        b = Math.min(255, Math.pow(b / 255, 0.94) * 255);
      }
      d[p] = r; d[p + 1] = g; d[p + 2] = b;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Brightness / contrast pass used by the sliders and when saving. */
function applyAdjust(srcCanvas, bright, contrast) {
  if (!bright && !contrast) return srcCanvas;
  const c = document.createElement('canvas');
  c.width = srcCanvas.width; c.height = srcCanvas.height;
  const g = c.getContext('2d');
  const b = 100 + (bright || 0);
  const k = 100 + (contrast || 0);
  try { g.filter = `brightness(${b}%) contrast(${k}%)`; } catch (_) { }
  g.drawImage(srcCanvas, 0, 0);
  return c;
}

/* ---------- page build ---------- */
function rotateCanvas(src, deg) {
  if (!deg) return src;
  const c = document.createElement('canvas');
  const swap = Math.abs(deg / 90) % 2 === 1;
  c.width = swap ? src.height : src.width;
  c.height = swap ? src.width : src.height;
  const g = c.getContext('2d');
  g.translate(c.width / 2, c.height / 2);
  g.rotate(deg * Math.PI / 180);
  g.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

async function renderPage(p) {
  const bmp = await loadBitmap(p.dataUrl);
  const c = applyFilter(scaledCanvas(bmp, MAX_SIDE), p.filter);
  return applyAdjust(c, p.bright, p.contrast);
}

async function buildPdf(pages) {
  const doc = await PDFDocument.create();
  for (const p of pages) {
    const c = await renderPage(p);
    const img = (p.filter === 'bw' && !p.bright && !p.contrast)
      ? await doc.embedPng(b64ToBytes(canvasToPng(c)))
      : await doc.embedJpg(b64ToBytes(canvasToJpeg(c, JPEG_Q)));
    const page = doc.addPage(A4);
    const { width, height } = page.getSize();
    const m = 16;
    const s = Math.min((width - m * 2) / img.width, (height - m * 2) / img.height);
    page.drawImage(img, {
      x: (width - img.width * s) / 2,
      y: (height - img.height * s) / 2,
      width: img.width * s, height: img.height * s,
    });
  }
  return await doc.save();
}

/* ---------- UI ---------- */
const FILTERS = [
  ['auto', 'Enhance'], ['magic', 'Colour'], ['gray', 'Grayscale'],
  ['bw', 'B&W'], ['original', 'Original'],
];

export async function scannerTool(root, opts = {}) {
  const finish = opts.finish;
  const capture = opts.capture;
  const pages = [];   // { canvas, filter, bright, contrast, thumb }
  let draft = null;   // { bmp, corners, filter, bright, contrast, mode, warped?, replacing? }

  root.innerHTML = '';
  const note = el('p', 'note', 'Document Scan: photo lo ya gallery se import karo. Page auto-detect hota hai, corners adjust karo, filter + brightness chuno, phir poori PDF banao — sab phone par, kuch upload nahi hota.');
  root.appendChild(note);
  const body = el('div');
  root.appendChild(body);

  const queue = [];
  let editing = false;
  const addSource = src => queue.push(src);

  const editNext = async () => {
    if (editing) return;
    const src = queue.shift();
    if (!src) return;
    editing = true;
    busy(true, 'Page detect ho raha hai…');
    await tick();
    try {
      const bmp = await loadBitmap(src);
      draft = { bmp, corners: detectCorners(bmp), filter: 'auto', bright: 0, contrast: 0, mode: 'crop' };
      busy(false);
      renderDraft();
    } catch (e) {
      busy(false);
      editing = false;
      toast('Ye image nahi padh paye');
      editNext();
    }
  };
  const doneEditing = () => { editing = false; editNext(); };

  // Pages are stored as compressed JPEG data URLs, not live canvases: a
  // 12-page scan would otherwise hold >150 MB of pixels and crash the WebView.
  const encodePage = canvas => canvas.toDataURL('image/jpeg', 0.86);

  async function thumbOf(p) {
    const bmp = await loadBitmap(p.dataUrl);
    const c = applyFilter(scaledCanvas(bmp, 240), p.filter);
    return applyAdjust(c, p.bright, p.contrast).toDataURL('image/jpeg', 0.55);
  }

  /* ---------- list view ---------- */
  function renderList() {
    body.innerHTML = '';
    const grid = el('div', 'scan-grid');
    pages.forEach((p, i) => {
      const box = el('div');
      box.style.cssText = 'position:relative';
      const im = el('img');
      im.src = p.thumb;
      im.style.cssText = 'width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:10px;border:1px solid var(--stroke)';
      const tag = el('span', '', String(i + 1));
      tag.style.cssText = 'position:absolute;top:6px;left:6px;background:rgba(0,0,0,.62);color:#fff;font-size:11px;padding:2px 7px;border-radius:20px';
      const del = el('button', 'mini-btn', '✕');
      del.style.cssText = 'position:absolute;top:4px;right:4px';
      del.onclick = () => { pages.splice(i, 1); renderList(); };
      const tools = el('div');
      tools.style.cssText = 'display:flex;gap:4px;justify-content:center;margin-top:6px';
      const left = el('button', 'mini-btn', '◀');
      left.disabled = i === 0;
      left.onclick = () => { [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]]; renderList(); };
      const rot = el('button', 'mini-btn', '⟳');
      rot.onclick = async () => {
        busy(true, 'Ghum raha hai…');
        await tick();
        try {
          const bmp = await loadBitmap(p.dataUrl);
          p.dataUrl = encodePage(rotateCanvas(scaledCanvas(bmp, MAX_SIDE), 90));
          p.thumb = await thumbOf(p);
        } catch (_) { toast('Rotate nahi hua'); }
        busy(false);
        renderList();
      };
      const right = el('button', 'mini-btn', '▶');
      right.disabled = i === pages.length - 1;
      right.onclick = () => { [pages[i + 1], pages[i]] = [pages[i], pages[i + 1]]; renderList(); };
      const edit = el('button', 'mini-btn', '✎');
      edit.onclick = async () => {
        busy(true, 'Khol raha hai…');
        await tick();
        try {
          const bmp = await loadBitmap(p.dataUrl);
          draft = {
            bmp,
            // Editing keeps the whole already-cropped page; re-detecting edges
            // here would crop the page a second time.
            corners: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
            filter: p.filter, bright: p.bright || 0, contrast: p.contrast || 0, mode: 'crop', replacing: i,
          };
          busy(false);
          renderDraft();
        } catch (e) {
          busy(false);
          toast('Page khol nahi paye');
        }
      };
      tools.append(left, rot, right, edit);
      box.append(im, tag, del, tools);
      grid.appendChild(box);
    });
    body.appendChild(grid);
    if (!pages.length) {
      const empty = el('p', 'note', 'Abhi koi page nahi. Neeche se camera ya gallery use karo.');
      empty.style.textAlign = 'center';
      body.appendChild(empty);
    }
    const row = el('div');
    row.style.cssText = 'display:flex;gap:8px;margin:14px 0 8px';
    const cam = el('button', 'primary', 'Camera');
    cam.style.flex = '1';
    cam.onclick = async () => {
      if (!capture) return toast('Camera yahan available nahi');
      const shots = await capture();
      (shots || []).forEach(addSource);
      editNext();
    };
    const imp = el('button', 'ghost', 'Gallery');
    imp.style.flex = '1';
    imp.onclick = async () => {
      const fs = await pickFile('image/*', true);
      (Array.isArray(fs) ? fs : fs ? [fs] : []).forEach(addSource);
      editNext();
    };
    row.append(cam, imp);
    body.appendChild(row);
    const made = el('button', pages.length ? 'primary' : 'ghost', pages.length ? `Create PDF · ${pages.length} page${pages.length > 1 ? 's' : ''}` : 'Create PDF');
    made.style.width = '100%';
    made.onclick = async () => {
      if (!pages.length) return toast('Pehle kam se kam ek page scan karo');
      busy(true, 'PDF ban raha hai…');
      await tick();
      try {
        const bytes = await buildPdf(pages);
        busy(false);
        pages.length = 0;
        await finish(bytes, `scan-${new Date().toISOString().slice(0, 10)}.pdf`);
      } catch (e) { busy(false); toast(e.message || String(e)); }
    };
    body.appendChild(made);
  }

  /* ---------- draft: crop then filter ---------- */
  function renderDraft() {
    body.innerHTML = '';
    const stage = el('div');
    stage.style.cssText = 'position:relative;margin:6px 0 10px;border-radius:12px;overflow:hidden;background:#fff';
    const info = el('p', 'note', draft.mode === 'crop'
      ? 'Corners ko kheencho taaki page bilkul andar aaye. Zoom ke liye corner pakad kar drag karo.'
      : 'Filter aur brightness adjust karo, phir “Add page”.');
    const wrap = el('div');
    const back = el('button', 'ghost', 'Cancel');
    back.onclick = () => { draft = null; renderList(); doneEditing(); };

    if (draft.mode === 'crop') {
      const cv = document.createElement('canvas');
      cv.style.cssText = 'width:100%;display:block;touch-action:none';
      stage.appendChild(cv);
      const s = Math.min(1, 820 / Math.max(nw(draft.bmp), nh(draft.bmp)));
      cv.width = Math.round(nw(draft.bmp) * s);
      cv.height = Math.round(nh(draft.bmp) * s);
      const g = cv.getContext('2d');
      const draw = () => {
        g.clearRect(0, 0, cv.width, cv.height);
        g.drawImage(draft.bmp, 0, 0, cv.width, cv.height);
        const P = draft.corners.map(p => ({ x: p.x * cv.width, y: p.y * cv.height }));
        g.save();
        g.beginPath();
        g.rect(0, 0, cv.width, cv.height);
        g.moveTo(P[0].x, P[0].y);
        for (let i = 1; i < 4; i++) g.lineTo(P[i].x, P[i].y);
        g.closePath();
        g.fillStyle = 'rgba(0,0,0,0.5)';
        g.fill('evenodd');
        g.restore();
        g.beginPath();
        g.moveTo(P[0].x, P[0].y);
        for (let i = 1; i < 4; i++) g.lineTo(P[i].x, P[i].y);
        g.closePath();
        g.lineWidth = Math.max(2, cv.width / 320);
        g.strokeStyle = '#14b8a6';
        g.stroke();
        P.forEach(p => {
          g.beginPath();
          g.arc(p.x, p.y, Math.max(9, cv.width / 45), 0, Math.PI * 2);
          g.fillStyle = '#fff';
          g.fill();
          g.lineWidth = 2.4;
          g.strokeStyle = '#0f766e';
          g.stroke();
        });
      };
      draw();

      // magnifier that follows the finger while dragging a corner
      const lens = document.createElement('canvas');
      lens.width = lens.height = 108;
      lens.style.cssText = 'position:absolute;width:84px;height:84px;border-radius:50%;border:3px solid #14b8a6;box-shadow:0 6px 18px rgba(0,0,0,.35);pointer-events:none;display:none;background:#fff';
      stage.appendChild(lens);
      const lg = lens.getContext('2d');

      let active = -1;
      const pos = e => {
        const r = cv.getBoundingClientRect();
        return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
      };
      const showLens = (n, px, py) => {
        const src = Math.max(26, Math.round(cv.width / 26));
        const cx = n.x * cv.width, cy = n.y * cv.height;
        lg.drawImage(cv, cx - src / 2, cy - src / 2, src, src, 0, 0, lens.width, lens.height);
        lens.style.left = Math.max(0, Math.min(stage.clientWidth - 84, px - 42)) + 'px';
        lens.style.top = Math.max(0, Math.min(stage.clientHeight - 84, py - 96)) + 'px';
        lens.style.display = 'block';
      };
      cv.onpointerdown = e => {
        const p = pos(e);
        let best = -1, bd = 0.14;
        draft.corners.forEach((c, i) => {
          const dd = Math.hypot(c.x - p.x, c.y - p.y);
          if (dd < bd) { bd = dd; best = i; }
        });
        if (best < 0) return;
        active = best;
        try { cv.setPointerCapture(e.pointerId); } catch (_) { }
        e.preventDefault();
      };
      cv.onpointermove = e => {
        if (active < 0) return;
        const p = pos(e);
        draft.corners[active] = {
          x: Math.max(0.005, Math.min(0.995, p.x)),
          y: Math.max(0.005, Math.min(0.995, p.y)),
        };
        draw();
        const r = cv.getBoundingClientRect();
        showLens(draft.corners[active], e.clientX - r.left, e.clientY - r.top);
      };
      cv.onpointerup = cv.onpointercancel = () => { active = -1; lens.style.display = 'none'; };

      const row = el('div');
      row.style.cssText = 'display:flex;gap:8px;margin-top:10px';
      const reset = el('button', 'ghost', 'Reset');
      reset.onclick = () => { draft.corners = detectCorners(draft.bmp); draw(); };
      const next = el('button', 'primary', 'Next');
      next.style.flex = '1';
      next.onclick = async () => {
        busy(true, 'Crop ho raha hai…');
        await tick();
        try {
          draft.warped = warpQuad(draft.bmp, draft.corners);
          draft.mode = 'filter';
          busy(false);
          renderDraft();
        } catch (e) { busy(false); toast(e.message || String(e)); }
      };
      row.append(back, reset, next);
      wrap.appendChild(row);
      body.append(stage, info, wrap);
      return;
    }

    // filter + brightness step
    const warped = draft.warped || warpQuad(draft.bmp, draft.corners);
    const pv = el('div');
    pv.style.cssText = 'border-radius:12px;overflow:hidden;background:#fff';
    stage.appendChild(pv);

    let base = null;
    let adjusted = null;
    const showAdjusted = () => {
      adjusted = applyAdjust(base, draft.bright, draft.contrast);
      const out = el('canvas');
      out.width = adjusted.width; out.height = adjusted.height;
      out.getContext('2d').drawImage(adjusted, 0, 0);
      out.style.cssText = 'width:100%;display:block';
      pv.innerHTML = '';
      pv.appendChild(out);
    };
    // Always filter a fresh copy: filtering the same canvas twice stacks looks.
    const rebuild = filter => {
      if (filter) draft.filter = filter;
      base = scaledCanvas(warped, 820);
      applyFilter(base, draft.filter);
      showAdjusted();
    };
    rebuild();

    const strip = el('div');
    strip.style.cssText = 'display:flex;gap:8px;overflow-x:auto;padding:4px 0 8px';
    const filterThumbs = FILTERS.map(([id, label]) => {
      const cell = el('button');
      cell.type = 'button';
      cell.style.cssText = 'flex:0 0 auto;width:76px;border:2px solid transparent;border-radius:10px;padding:0;background:none;color:inherit';
      const im = el('img');
      im.style.cssText = 'width:100%;height:58px;object-fit:cover;border-radius:7px;display:block;border:1px solid var(--stroke)';
      const cap = el('small', '', label);
      cap.style.cssText = 'display:block;font-size:10.5px;margin-top:3px;opacity:.8';
      const t = applyFilter(scaledCanvas(warped, 140), id);
      im.src = t.toDataURL('image/jpeg', 0.6);
      cell.append(im, cap);
      cell.onclick = () => {
        rebuild(id);
        filterThumbs.forEach((c, k) => { c.style.borderColor = FILTERS[k][0] === id ? 'var(--accent)' : 'transparent'; });
      };
      if (draft.filter === id) cell.style.borderColor = 'var(--accent)';
      strip.appendChild(cell);
      return cell;
    });

    const sliders = el('div');
    sliders.style.cssText = 'display:flex;gap:10px';
    const mkSlider = (label, key, min, max, value) => {
      const f = el('div', 'field');
      f.style.flex = '1';
      const lab = el('label', '', `${label}`);
      const input = el('input');
      input.type = 'range'; input.min = String(min); input.max = String(max); input.value = String(value);
      input.style.width = '100%';
      input.oninput = () => {
        draft[key] = +input.value;
        lab.textContent = `${label} ${+input.value > 0 ? '+' : ''}${input.value}`;
        showAdjusted();
      };
      lab.textContent = `${label} ${value > 0 ? '+' : ''}${value}`;
      f.append(lab, input);
      sliders.appendChild(f);
    };
    mkSlider('Brightness', 'bright', -40, 40, draft.bright || 0);
    mkSlider('Contrast', 'contrast', -40, 40, draft.contrast || 0);

    const row = el('div');
    row.style.cssText = 'display:flex;gap:8px;margin-top:10px';
    const prev = el('button', 'ghost', '‹ Crop');
    prev.onclick = () => { draft.mode = 'crop'; draft.warped = null; renderDraft(); };
    const add = el('button', 'primary', 'Add page');
    add.style.flex = '1';
    add.onclick = async () => {
      busy(true, 'Page tayar ho raha hai…');
      await tick();
      try {
        const page = { dataUrl: encodePage(warped), filter: draft.filter, bright: draft.bright || 0, contrast: draft.contrast || 0 };
        page.thumb = await thumbOf(page);
        if (typeof draft.replacing === 'number') pages[draft.replacing] = page;
        else pages.push(page);
        draft = null;
        busy(false);
        renderList();
        doneEditing();
      } catch (e) {
        busy(false);
        toast(e.message || String(e));
      }
    };
    row.append(back, prev, add);
    wrap.appendChild(row);
    body.append(stage, info, strip, sliders, wrap);
  }

  renderList();
}
