import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/ibm-plex-mono/400.css';
import './style.css';

import { loadPhoto, releasePhoto, type Photo } from './images';
import type { Rect } from './packer';
import { drawCollage, exportJpeg, FORMATS, type FormatId, type Placed } from './render';
import type { PackRequest, PackResponse } from './worker';

const MAX_PHOTOS = 30;
const PACK_TIME_MS = 1200;
const TWEEN_MS = 150;

// ---------- DOM ----------

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const frame = $('frame');
const canvas = $<HTMLCanvasElement>('preview');
const ctx = canvas.getContext('2d')!;
const empty = $('empty');
const readout = $('readout');
const contact = $<HTMLOListElement>('contact');
const addTile = contact.querySelector<HTMLLIElement>('.add-tile')!;
const countEl = $('count');
const removeBtn = $<HTMLButtonElement>('remove');
const clearBtn = $<HTMLButtonElement>('clear');
const flexIn = $<HTMLInputElement>('flex');
const cropIn = $<HTMLInputElement>('crop');
const flexOut = $<HTMLOutputElement>('flex-out');
const rangeIn = $<HTMLInputElement>('range');
const rangeOut = $<HTMLOutputElement>('range-out');
const modeBtns = [...document.querySelectorAll<HTMLButtonElement>('.mode-btn')];
const formatBtns = [...document.querySelectorAll<HTMLButtonElement>('.format-btn')];
const specLine = $('spec-line');
const cropOut = $<HTMLOutputElement>('crop-out');
const shuffleBtn = $<HTMLButtonElement>('shuffle');
const saveBtn = $<HTMLButtonElement>('save');
const shareBtn = $<HTMLButtonElement>('share');
const actions = $('actions');
const viewerDownload = $<HTMLAnchorElement>('viewer-download');
const notice = $('notice');
const noticeText = $('notice-text');
const viewer = $('viewer');
const viewerImg = $<HTMLImageElement>('viewer-img');

// ---------- State ----------

let photos: Photo[] = [];
const selected = new Set<number>();
let seed = 1;
type Mode = 'even' | 'fill';
let mode: Mode = 'even';
let format: FormatId = 'story';
const size = () => FORMATS[format];
let layout = new Map<number, Rect>(); // photo id -> rect (output px of the current format)
let coverage = 0;
let packing = false;
let exporting = false;

// ---------- Packing (worker) ----------

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let requestId = 0;
let busyTimer = 0;

worker.addEventListener('message', (e: MessageEvent<PackResponse>) => {
  if (e.data.id !== requestId) return; // a newer request is on its way
  clearTimeout(busyTimer);
  packing = false;
  frame.classList.remove('busy');
  const next = new Map<number, Rect>();
  e.data.result.rects.forEach((r, i) => next.set(photos[i].id, r));
  coverage = e.data.result.coverage;
  animateTo(next);
  updateReadout();
  updateButtons();
});

function requestPack() {
  if (photos.length === 0) {
    requestId++; // drop any answer still in flight
    clearTimeout(busyTimer);
    packing = false;
    frame.classList.remove('busy');
    layout = new Map();
    coverage = 0;
    draw(layout);
    updateReadout();
    updateButtons();
    return;
  }
  const req: PackRequest = {
    id: ++requestId,
    aspects: photos.map((p) => p.aspect),
    options: {
      width: size().width,
      height: size().height,
      flex: Number(flexIn.value) / 100,
      crop: Number(cropIn.value) / 100,
      mode,
      maxRatio: Number(rangeIn.value) / 10,
      seed,
      timeMs: PACK_TIME_MS,
    },
  };
  packing = true;
  updateButtons();
  clearTimeout(busyTimer);
  busyTimer = window.setTimeout(() => {
    frame.classList.add('busy');
    updateReadout();
  }, 120);
  worker.postMessage(req);
}

let debounceTimer = 0;
function requestPackSoon() {
  clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(requestPack, 140);
}

// ---------- Drawing ----------

function placedFrom(map: Map<number, Rect>): Placed[] {
  const out: Placed[] = [];
  for (const p of photos) {
    const r = map.get(p.id);
    if (r) out.push({ photo: p, rect: r });
  }
  return out;
}

function sizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.round(frame.clientWidth * dpr);
  const h = Math.round((w * size().height) / size().width);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function draw(map: Map<number, Rect>) {
  sizeCanvas();
  drawCollage(ctx, placedFrom(map), size(), canvas.width / size().width);
}

let tweenFrame = 0;
function animateTo(next: Map<number, Rect>) {
  cancelAnimationFrame(tweenFrame);
  const from = layout;
  layout = next;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || from.size === 0) {
    draw(next);
    return;
  }
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / TWEEN_MS);
    const k = 1 - Math.pow(1 - t, 3); // ease-out, no overshoot
    const mid = new Map<number, Rect>();
    for (const [id, b] of next) {
      const a = from.get(id);
      mid.set(
        id,
        a
          ? { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: a.w + (b.w - a.w) * k, h: a.h + (b.h - a.h) * k }
          : b,
      );
    }
    draw(mid);
    if (t < 1) tweenFrame = requestAnimationFrame(step);
  };
  tweenFrame = requestAnimationFrame(step);
}

new ResizeObserver(() => draw(layout)).observe(frame);

// ---------- UI updates ----------

function updateReadout() {
  const n = photos.length;
  if (n === 0) {
    readout.textContent = '0 photos';
    return;
  }
  const label = `${n} photo${n === 1 ? '' : 's'}`;
  // Round up to "100%" only when the black left is under a pixel row.
  const pct = coverage >= 0.9995 ? '100' : (coverage * 100).toFixed(1);
  readout.textContent = packing && frame.classList.contains('busy') ? `${label} · fitting…` : `${label} · ${pct}% filled`;
}

function updateButtons() {
  const has = photos.length > 0;
  shuffleBtn.disabled = !has || photos.length < 2;
  saveBtn.disabled = shareBtn.disabled = !has || packing || exporting;
  empty.hidden = has;
  clearBtn.hidden = !has;
  removeBtn.hidden = selected.size === 0;
  removeBtn.textContent = `Remove ${selected.size}`;
  countEl.textContent = `${photos.length} / ${MAX_PHOTOS}`;
  addTile.hidden = photos.length >= MAX_PHOTOS;
}

function renderContact() {
  for (const li of [...contact.querySelectorAll('li:not(.add-tile)')]) li.remove();
  photos.forEach((p, i) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'thumb';
    btn.setAttribute('aria-pressed', String(selected.has(p.id)));
    btn.setAttribute('aria-label', `Photo ${i + 1}, ${p.name}. Tap to select.`);
    const img = document.createElement('img');
    img.src = p.thumbUrl;
    img.alt = '';
    const idx = document.createElement('span');
    idx.className = 'idx mono';
    idx.textContent = String(i + 1).padStart(2, '0');
    btn.append(img, idx);
    btn.addEventListener('click', () => {
      if (selected.has(p.id)) selected.delete(p.id);
      else selected.add(p.id);
      btn.setAttribute('aria-pressed', String(selected.has(p.id)));
      updateButtons();
    });
    li.append(btn);
    contact.insertBefore(li, addTile);
  });
  updateButtons();
}

function showNotice(text: string) {
  noticeText.textContent = text;
  notice.hidden = false;
}

$('notice-close').addEventListener('click', () => (notice.hidden = true));

// ---------- Adding / removing photos ----------

async function addFiles(files: File[]) {
  const room = MAX_PHOTOS - photos.length;
  const images = files.filter((f) => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp|avif)$/i.test(f.name));
  const take = images.slice(0, room);
  const skipped = images.length - take.length;
  const notImages = files.length - images.length;

  readout.textContent = `Reading ${take.length} photo${take.length === 1 ? '' : 's'}…`;
  let failed = 0;
  // Decode one at a time to keep memory low on phones.
  for (const f of take) {
    try {
      photos.push(await loadPhoto(f));
    } catch {
      failed++;
    }
  }

  const problems: string[] = [];
  if (failed) problems.push(`${failed} file${failed === 1 ? '' : 's'} couldn't be read and ${failed === 1 ? 'was' : 'were'} skipped.`);
  if (notImages) problems.push(`${notImages} file${notImages === 1 ? ' is' : 's are'} not an image.`);
  if (skipped) problems.push(`The limit is ${MAX_PHOTOS} photos, so ${skipped} ${skipped === 1 ? 'was' : 'were'} left out.`);
  if (problems.length) showNotice(problems.join(' '));

  renderContact();
  requestPack();
}

for (const input of document.querySelectorAll<HTMLInputElement>('[data-picker]')) {
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])];
    input.value = '';
    if (files.length) void addFiles(files);
  });
}

removeBtn.addEventListener('click', () => {
  photos = photos.filter((p) => {
    if (selected.has(p.id)) {
      layout.delete(p.id);
      releasePhoto(p);
      return false;
    }
    return true;
  });
  selected.clear();
  renderContact();
  requestPack();
});

clearBtn.addEventListener('click', () => {
  photos.forEach(releasePhoto);
  photos = [];
  selected.clear();
  layout = new Map();
  renderContact();
  requestPack();
});

// Drag and drop on desktop.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  const files = [...(e.dataTransfer?.files ?? [])];
  if (files.length) void addFiles(files);
});

// ---------- Controls ----------

function syncOutputs() {
  flexOut.textContent = `±${flexIn.value}%`;
  cropOut.textContent = `${cropIn.value}%`;
  rangeOut.textContent = `${(Number(rangeIn.value) / 10).toFixed(1)}×`;
}

/** Switch output size: resize the preview frame and pack again for the new shape. */
function setFormat(next: FormatId) {
  format = next;
  const f = size();
  for (const b of formatBtns) b.setAttribute('aria-pressed', String(b.dataset.format === format));
  document.documentElement.style.setProperty('--out-w', String(f.width));
  document.documentElement.style.setProperty('--out-h', String(f.height));
  specLine.textContent = `${f.ratio} · ${f.width} × ${f.height}`;
  // Old rects belong to the old canvas shape; don't tween from them.
  cancelAnimationFrame(tweenFrame);
  layout = new Map();
  draw(layout);
  requestPack();
}

for (const b of formatBtns) {
  b.addEventListener('click', () => {
    if (b.dataset.format !== format) setFormat(b.dataset.format as FormatId);
  });
}

function setMode(next: Mode) {
  mode = next;
  for (const b of modeBtns) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  for (const el of document.querySelectorAll<HTMLElement>('[data-for-mode]')) el.hidden = el.dataset.forMode !== mode;
  requestPack();
}

for (const b of modeBtns) {
  b.addEventListener('click', () => {
    if (b.dataset.mode !== mode) setMode(b.dataset.mode as Mode);
  });
}

for (const input of [flexIn, cropIn, rangeIn]) {
  input.addEventListener('input', () => {
    syncOutputs();
    requestPackSoon();
  });
}

shuffleBtn.addEventListener('click', () => {
  seed = (Math.random() * 2 ** 31) >>> 0;
  requestPack();
});

// ---------- Export ----------

const canShareFiles = (() => {
  try {
    const probe = new File([new Blob()], 'probe.jpg', { type: 'image/jpeg' });
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
})();
/**
 * iPhone/iPad: a plain download lands in the Files app, not Photos. The way
 * into Photos is long-press → "Save to Photos" on the image, so Save opens a
 * viewer for that (with a Files download as the second option).
 * Everywhere else Save downloads the JPEG directly (on Android it appears in
 * the gallery under Downloads).
 */
const isIOS =
  /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

shareBtn.hidden = !canShareFiles;
actions.classList.toggle('has-share', canShareFiles);

let viewerUrl = '';

function fileName(): string {
  const d = new Date();
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${format}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.jpg`;
}

/** Render the story, run `use` with it, and keep the buttons locked meanwhile. */
async function withStory(use: (blob: Blob, name: string) => Promise<void> | void) {
  if (!photos.length) return;
  exporting = true;
  updateButtons();
  try {
    await use(await exportJpeg(placedFrom(layout), size()), fileName());
  } catch (err) {
    if ((err as DOMException).name !== 'AbortError') {
      showNotice(`Couldn't save the image: ${(err as Error).message}`);
    }
  } finally {
    exporting = false;
    updateButtons();
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

saveBtn.addEventListener('click', () =>
  withStory((blob, name) => {
    if (isIOS) {
      URL.revokeObjectURL(viewerUrl);
      viewerUrl = URL.createObjectURL(blob);
      viewerImg.src = viewerUrl;
      viewerDownload.href = viewerUrl;
      viewerDownload.download = name;
      viewer.hidden = false;
      $('viewer-close').focus();
      return;
    }
    download(blob, name);
    showNotice(`Saved ${name} to your Downloads.`);
  }),
);

shareBtn.addEventListener('click', () =>
  withStory(async (blob, name) => {
    // Rejects with AbortError when the share sheet is closed; withStory ignores that.
    await navigator.share({ files: [new File([blob], name, { type: 'image/jpeg' })] });
  }),
);

$('viewer-close').addEventListener('click', () => {
  viewer.hidden = true;
  saveBtn.focus();
});

// ---------- Start ----------

syncOutputs();
renderContact();
updateReadout();
draw(layout);
