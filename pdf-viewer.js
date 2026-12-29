// pdf-viewer.js — embedded PDF.js viewer where content.js runs normally.
// CRITICAL: set globalThis.pdfjsLib BEFORE dynamically importing pdf_viewer.mjs.

import * as pdfjsLib from './vendor/pdfjs/pdf.min.mjs';

globalThis.pdfjsLib = pdfjsLib;
pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('vendor/pdfjs/pdf.worker.min.mjs');

const {
  EventBus,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
} = await import('./vendor/pdfjs/pdf_viewer.mjs');

const $ = (id) => document.getElementById(id);

const els = {
  openFileBtn: $('openFileBtn'),
  emptyOpenFileBtn: $('emptyOpenFileBtn'),
  fileInput: $('fileInput'),
  docTitle: $('docTitle'),
  prevPageBtn: $('prevPageBtn'),
  nextPageBtn: $('nextPageBtn'),
  pageInput: $('pageInput'),
  pageCount: $('pageCount'),
  zoomOutBtn: $('zoomOutBtn'),
  zoomInBtn: $('zoomInBtn'),
  scaleSelect: $('scaleSelect'),
  rotateBtn: $('rotateBtn'),
  findToggleBtn: $('findToggleBtn'),
  translateToggleBtn: $('translateToggleBtn'),
  downloadBtn: $('downloadBtn'),
  originalBtn: $('originalBtn'),
  loadingBar: $('loadingBar'),
  loadingBarFill: $('loadingBarFill'),
  findBar: $('findBar'),
  findInput: $('findInput'),
  findResultsCount: $('findResultsCount'),
  findPrevBtn: $('findPrevBtn'),
  findNextBtn: $('findNextBtn'),
  findCloseBtn: $('findCloseBtn'),
  viewerContainer: $('viewerContainer'),
  viewer: $('viewer'),
  emptyState: $('emptyState'),
  errorBanner: $('errorBanner'),
  errorMessage: $('errorMessage'),
  errorOriginalBtn: $('errorOriginalBtn'),
  urlForm: $('urlForm'),
  urlInput: $('urlInput'),
  dropOverlay: $('dropOverlay'),
};

const MIN_SCALE = 0.25;
const MAX_SCALE = 4.0;
const ZOOM_STEP = 1.15;

let currentPdfDoc = null;
let currentSource = null; // { type: 'url', url } | { type: 'file', file }
let currentObjectUrl = null;
let lastFailedUrl = null;
let dragDepth = 0;

// --- Initialize PDF.js Viewer ---
const eventBus = new EventBus();
const linkService = new PDFLinkService({
  eventBus,
  externalLinkTarget: 2, // NEW_WINDOW
});
const findController = new PDFFindController({
  eventBus,
  linkService,
});
const pdfViewer = new PDFViewer({
  container: els.viewerContainer,
  viewer: els.viewer,
  eventBus,
  linkService,
  findController,
  textLayerMode: 1, // ENABLE
  imageResourcesPath: chrome.runtime.getURL('vendor/pdfjs/images/'),
});
linkService.setViewer(pdfViewer);

function getBaseDocOptions() {
  return {
    cMapUrl: chrome.runtime.getURL('vendor/pdfjs/cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: chrome.runtime.getURL('vendor/pdfjs/standard_fonts/'),
  };
}

function isFirefox() {
  return chrome.runtime.getURL('').startsWith('moz-extension://');
}

function setControlsEnabled(active) {
  els.prevPageBtn.disabled = !active;
  els.nextPageBtn.disabled = !active;
  els.pageInput.disabled = !active;
  els.zoomOutBtn.disabled = !active;
  els.zoomInBtn.disabled = !active;
  els.scaleSelect.disabled = !active;
  els.rotateBtn.disabled = !active;
  els.findToggleBtn.disabled = !active;
  els.downloadBtn.disabled = !active;
}

function updatePageButtons() {
  const numPages = currentPdfDoc ? currentPdfDoc.numPages : 0;
  const page = pdfViewer.currentPageNumber || 1;
  els.pageInput.value = String(page);
  els.pageInput.max = String(Math.max(numPages, 1));
  els.pageCount.textContent = String(numPages);
  els.prevPageBtn.disabled = !currentPdfDoc || page <= 1;
  els.nextPageBtn.disabled = !currentPdfDoc || page >= numPages;
}

function showLoading(progress) {
  els.loadingBar.classList.remove('hidden');
  if (typeof progress === 'number' && Number.isFinite(progress)) {
    els.loadingBarFill.classList.remove('indeterminate');
    els.loadingBarFill.style.width = `${Math.max(5, Math.min(100, progress * 100))}%`;
  } else {
    els.loadingBarFill.classList.add('indeterminate');
    els.loadingBarFill.style.width = '';
  }
}

function hideLoading() {
  els.loadingBar.classList.add('hidden');
  els.loadingBarFill.classList.remove('indeterminate');
  els.loadingBarFill.style.width = '0%';
}

function clearError() {
  lastFailedUrl = null;
  els.errorBanner.classList.add('hidden');
  els.errorMessage.textContent = '';
  els.errorOriginalBtn.classList.add('hidden');
}

function showError(message, fallbackUrl = null) {
  hideLoading();
  lastFailedUrl = fallbackUrl;
  els.errorMessage.textContent = message;
  els.errorBanner.classList.remove('hidden');
  els.errorOriginalBtn.classList.toggle('hidden', !fallbackUrl);
  els.emptyState.classList.remove('hidden');
}

function formatDocTitleFromUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const segments = u.pathname.split('/').filter(Boolean);
    const last = segments.length ? decodeURIComponent(segments[segments.length - 1]) : u.hostname;
    return last || rawUrl;
  } catch {
    return rawUrl;
  }
}

function setDocTitle(title) {
  const clean = title || 'PDF Viewer';
  els.docTitle.textContent = clean;
  els.docTitle.title = clean;
  document.title = `${clean} — AI Translator PDF Viewer`;
}

async function cleanupCurrentDoc() {
  if (currentObjectUrl) {
    URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = null;
  }
  if (currentPdfDoc) {
    const prev = currentPdfDoc;
    currentPdfDoc = null;
    try {
      await prev.destroy();
    } catch {
      // Ignore cleanup errors
    }
  }
  pdfViewer.setDocument(null);
  linkService.setDocument(null, null);
  setControlsEnabled(false);
}

function attachLoadedDocument(pdfDoc, source, title) {
  currentPdfDoc = pdfDoc;
  currentSource = source;
  pdfViewer.setDocument(pdfDoc);
  linkService.setDocument(pdfDoc, null);

  clearError();
  els.emptyState.classList.add('hidden');
  els.originalBtn.classList.toggle('hidden', source.type !== 'url');
  setDocTitle(title);
  setControlsEnabled(true);
  updatePageButtons();
  hideLoading();
  els.viewerContainer.focus();
}

function buildLoadErrorMessage(url, err) {
  const detail = err?.message ? ` (${err.message})` : '';
  if (url.startsWith('file://')) {
    if (isFirefox()) {
      return `Firefox blocks extensions from reading local file:// URLs directly. Use "Choose PDF File" or drag & drop the PDF onto this page.${detail}`;
    }
    return `Cannot access this local file URL. Enable "Allow access to file URLs" in chrome://extensions for AI Human Translator, or use "Choose PDF File" / drag & drop.${detail}`;
  }
  return `Could not load this PDF URL${detail}. It may require authentication or block cross-origin requests. Try downloading it and opening it locally, or use the browser's default viewer.`;
}

async function openWithOptions(options) {
  const loadingTask = pdfjsLib.getDocument({ ...options, ...getBaseDocOptions() });
  loadingTask.onProgress = ({ loaded, total }) => {
    if (total > 0) {
      showLoading(loaded / total);
    } else {
      showLoading(null);
    }
  };
  return loadingTask.promise;
}

async function loadPdfFromUrl(url) {
  if (!url) return;
  clearError();
  showLoading(null);
  await cleanupCurrentDoc();
  setDocTitle(formatDocTitleFromUrl(url));
  els.urlInput.value = url;

  let pdfDoc = null;
  let lastErr = null;

  // Attempt 1: URL without credentials (avoids CORS preflight issues on public hosts like arxiv.org)
  try {
    pdfDoc = await openWithOptions({ url, withCredentials: false });
  } catch (err) {
    lastErr = err;
  }

  // Attempt 2: URL with credentials (handles cookies/intranet PDFs)
  if (!pdfDoc) {
    try {
      pdfDoc = await openWithOptions({ url, withCredentials: true });
    } catch (err) {
      lastErr = err;
    }
  }

  // Attempt 3: Direct fetch -> ArrayBuffer (bypasses range-request quirks on some hosts)
  if (!pdfDoc && (url.startsWith('http://') || url.startsWith('https://'))) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      pdfDoc = await openWithOptions({ data: new Uint8Array(buf) });
    } catch (err) {
      lastErr = err;
    }
  }

  if (!pdfDoc) {
    showError(buildLoadErrorMessage(url, lastErr), url);
    return;
  }

  attachLoadedDocument(pdfDoc, { type: 'url', url }, formatDocTitleFromUrl(url));
}

async function loadPdfFromFile(file) {
  if (!file) return;
  clearError();
  showLoading(null);
  await cleanupCurrentDoc();
  setDocTitle(file.name);

  try {
    const buf = await file.arrayBuffer();
    const pdfDoc = await openWithOptions({ data: new Uint8Array(buf) });
    attachLoadedDocument(pdfDoc, { type: 'file', file }, file.name);
  } catch (err) {
    showError(`Failed to open "${file.name}": ${err?.message || 'Invalid or corrupted PDF file.'}`);
  }
}

// --- PDF.js EventBus listeners ---
eventBus.on('pagesinit', () => {
  pdfViewer.currentScaleValue = 'auto';
  els.scaleSelect.value = 'auto';
  updatePageButtons();
});

eventBus.on('pagechanging', () => {
  updatePageButtons();
});

eventBus.on('scalechanging', ({ scale, presetValue }) => {
  if (presetValue && Array.from(els.scaleSelect.options).some((opt) => opt.value === presetValue)) {
    els.scaleSelect.value = presetValue;
    return;
  }
  const rounded = String(Number(scale.toFixed(2)));
  if (Array.from(els.scaleSelect.options).some((opt) => opt.value === rounded)) {
    els.scaleSelect.value = rounded;
  }
});

eventBus.on('updatefindmatchescount', ({ matchesCount }) => {
  updateFindCount(matchesCount);
});

eventBus.on('updatefindcontrolstate', ({ matchesCount }) => {
  updateFindCount(matchesCount);
});

function updateFindCount(matchesCount) {
  if (!els.findInput.value) {
    els.findResultsCount.textContent = '';
    return;
  }
  if (!matchesCount || matchesCount.total === 0) {
    els.findResultsCount.textContent = '0 matches';
  } else {
    els.findResultsCount.textContent = `${matchesCount.current} / ${matchesCount.total}`;
  }
}

// --- Toolbar actions ---
function openFilePicker() {
  els.fileInput.value = '';
  els.fileInput.click();
}

els.openFileBtn.addEventListener('click', openFilePicker);
els.emptyOpenFileBtn.addEventListener('click', openFilePicker);
els.fileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) loadPdfFromFile(file);
});

els.urlForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const url = els.urlInput.value.trim();
  if (!url) return;
  loadPdfFromUrl(url);
});

function focusViewer() {
  els.viewerContainer.focus({ preventScroll: true });
}

els.prevPageBtn.addEventListener('click', () => {
  if (!currentPdfDoc) return;
  pdfViewer.currentPageNumber = Math.max(1, pdfViewer.currentPageNumber - 1);
  focusViewer();
});

els.nextPageBtn.addEventListener('click', () => {
  if (!currentPdfDoc) return;
  pdfViewer.currentPageNumber = Math.min(currentPdfDoc.numPages, pdfViewer.currentPageNumber + 1);
  focusViewer();
});

function commitPageInput() {
  if (!currentPdfDoc) return;
  const num = parseInt(els.pageInput.value, 10);
  if (!Number.isNaN(num)) {
    pdfViewer.currentPageNumber = Math.max(1, Math.min(currentPdfDoc.numPages, num));
  }
  els.pageInput.value = String(pdfViewer.currentPageNumber);
}

els.pageInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    commitPageInput();
    els.pageInput.blur();
  }
});
els.pageInput.addEventListener('change', commitPageInput);

function zoomBy(factor) {
  if (!currentPdfDoc) return;
  const next = Math.max(MIN_SCALE, Math.min(MAX_SCALE, pdfViewer.currentScale * factor));
  pdfViewer.currentScale = next;
}

els.zoomInBtn.addEventListener('click', () => {
  zoomBy(ZOOM_STEP);
  focusViewer();
});
els.zoomOutBtn.addEventListener('click', () => {
  zoomBy(1 / ZOOM_STEP);
  focusViewer();
});

els.scaleSelect.addEventListener('change', () => {
  if (!currentPdfDoc) return;
  pdfViewer.currentScaleValue = els.scaleSelect.value;
});

els.rotateBtn.addEventListener('click', () => {
  if (!currentPdfDoc) return;
  pdfViewer.pagesRotation = (pdfViewer.pagesRotation + 90) % 360;
  focusViewer();
});

// --- Find bar ---
function dispatchFind(type, findPrevious = false) {
  eventBus.dispatch('find', {
    type,
    query: els.findInput.value,
    caseSensitive: false,
    entireWord: false,
    highlightAll: true,
    findPrevious,
  });
}

function openFindBar() {
  if (!currentPdfDoc) return;
  els.findBar.classList.remove('hidden');
  els.findInput.focus();
  els.findInput.select();
}

function closeFindBar() {
  els.findBar.classList.add('hidden');
  els.findResultsCount.textContent = '';
  eventBus.dispatch('findbarclose', {});
}

els.findToggleBtn.addEventListener('click', () => {
  if (els.findBar.classList.contains('hidden')) {
    openFindBar();
  } else {
    closeFindBar();
  }
});

els.findInput.addEventListener('input', () => dispatchFind(''));
els.findInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    dispatchFind('again', e.shiftKey);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeFindBar();
  }
});
els.findNextBtn.addEventListener('click', () => dispatchFind('again', false));
els.findPrevBtn.addEventListener('click', () => dispatchFind('again', true));
els.findCloseBtn.addEventListener('click', closeFindBar);

// --- Translator toggle pill (synced with chrome.storage.sync.enabled) ---
let translatorEnabled = true;

function renderTranslateToggle() {
  els.translateToggleBtn.classList.toggle('is-on', translatorEnabled);
  const label = els.translateToggleBtn.querySelector('.pill-label');
  if (label) label.textContent = translatorEnabled ? 'Translate ON' : 'Translate OFF';
}

chrome.storage.sync.get(['enabled'], (res) => {
  translatorEnabled = res.enabled !== false;
  renderTranslateToggle();
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.enabled) {
    translatorEnabled = changes.enabled.newValue !== false;
    renderTranslateToggle();
  }
});

els.translateToggleBtn.addEventListener('click', () => {
  translatorEnabled = !translatorEnabled;
  renderTranslateToggle();
  chrome.storage.sync.set({ enabled: translatorEnabled });
  focusViewer();
});

// --- Download & Open in Default Viewer ---
els.downloadBtn.addEventListener('click', () => {
  if (!currentSource) return;
  const a = document.createElement('a');
  if (currentSource.type === 'url') {
    a.href = currentSource.url;
    a.download = formatDocTitleFromUrl(currentSource.url);
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } else if (currentSource.type === 'file') {
    if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = URL.createObjectURL(currentSource.file);
    a.href = currentObjectUrl;
    a.download = currentSource.file.name || 'document.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
});

function openInDefaultViewer(url) {
  if (!url) return;
  chrome.runtime.sendMessage({ type: 'OPEN_ORIGINAL_PDF', url });
}

els.originalBtn.addEventListener('click', () => {
  if (currentSource?.type === 'url') {
    openInDefaultViewer(currentSource.url);
  }
});

els.errorOriginalBtn.addEventListener('click', () => {
  openInDefaultViewer(lastFailedUrl);
});

// --- Keyboard shortcuts (do not intercept bare Shift!) ---
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.findBar.classList.contains('hidden')) {
    closeFindBar();
    return;
  }

  const mod = e.ctrlKey || e.metaKey;
  if (!mod || !currentPdfDoc) return;

  const key = e.key.toLowerCase();
  if (key === 'f') {
    e.preventDefault();
    openFindBar();
  } else if (key === '=' || key === '+') {
    e.preventDefault();
    zoomBy(ZOOM_STEP);
  } else if (key === '-') {
    e.preventDefault();
    zoomBy(1 / ZOOM_STEP);
  } else if (key === '0') {
    e.preventDefault();
    pdfViewer.currentScaleValue = 'auto';
    els.scaleSelect.value = 'auto';
  }
});

// --- Drag & drop local PDFs anywhere on window ---
function hasFiles(e) {
  return Boolean(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));
}

window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth += 1;
  els.dropOverlay.classList.remove('hidden');
});

window.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});

window.addEventListener('dragleave', (e) => {
  if (!hasFiles(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) {
    els.dropOverlay.classList.add('hidden');
  }
});

window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  els.dropOverlay.classList.add('hidden');
  const file = e.dataTransfer.files?.[0];
  if (file) loadPdfFromFile(file);
});

// --- Startup ---
const initialFileUrl = new URLSearchParams(window.location.search).get('file');
if (initialFileUrl) {
  loadPdfFromUrl(initialFileUrl);
}
