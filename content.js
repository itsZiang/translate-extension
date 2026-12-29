// content.js — runs in every page. Only handles UI + selection detection.
// The actual API call happens in background.js (avoids page CSP blocking fetch).

const MAX_SELECTION_CHARS = 8000;

let currentPopup = null;
let enabled = true;
let doubleClickEnabled = true;
let shiftSelectionEnabled = true;

chrome.storage.sync.get(['enabled', 'doubleClickEnabled', 'shiftSelectionEnabled'], (res) => {
  enabled = res.enabled !== false;
  doubleClickEnabled = res.doubleClickEnabled !== false;
  shiftSelectionEnabled = res.shiftSelectionEnabled !== false;
});
chrome.storage.onChanged.addListener((changes) => {
  if (changes.enabled) enabled = changes.enabled.newValue;
  if (changes.doubleClickEnabled) doubleClickEnabled = changes.doubleClickEnabled.newValue;
  if (changes.shiftSelectionEnabled) shiftSelectionEnabled = changes.shiftSelectionEnabled.newValue;
});

let doubleClickSelectionActive = false;
let doubleClickSelectionTimer = null;
let lastTranslation = null;
let shiftPressEligible = false;

function isIgnoredTarget(target) {
  const el = target && target.nodeType === Node.ELEMENT_NODE ? target : target?.parentElement;
  return Boolean(el && el.closest && el.closest('[data-ai-translate-ignore]'));
}

function isIgnoredInput(target) {
  if (!target || !target.tagName) return false;
  const tag = target.tagName;
  return (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') && isIgnoredTarget(target);
}

function isSelectionIgnored() {
  const selection = window.getSelection();
  return Boolean(selection && selection.anchorNode && isIgnoredTarget(selection.anchorNode));
}

function getSelectedText() {
  return window.getSelection().toString().trim();
}

function getSelectionPoint() {
  const selection = window.getSelection();
  if (!selection.rangeCount) return { x: 12, y: 12, topY: 12 };
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  return { x: rect.left, y: rect.bottom, topY: rect.top };
}

function translateSelection(text, x, y, topY = y) {
  const now = Date.now();
  if (lastTranslation && lastTranslation.text === text && now - lastTranslation.time < 500) return;
  lastTranslation = { text, time: now };
  showTranslation(text, x, y, topY);
}

// --- Double-click a word ---
document.addEventListener('dblclick', (e) => {
  if (!enabled || !doubleClickEnabled) return;
  if (isIgnoredTarget(e.target) || isSelectionIgnored()) return;
  const text = getSelectedText();
  if (!text || text.length > MAX_SELECTION_CHARS) return;
  doubleClickSelectionActive = true;
  clearTimeout(doubleClickSelectionTimer);
  doubleClickSelectionTimer = setTimeout(() => {
    doubleClickSelectionActive = false;
  }, 1500);
  translateSelection(text, e.clientX, e.clientY, e.clientY);
}, true);

// --- Complete mouse selections ---
document.addEventListener('mouseup', (e) => {
  if (isIgnoredTarget(e.target) || isSelectionIgnored()) return;
  const text = getSelectedText();
  if (!text || text.length > MAX_SELECTION_CHARS) return;

  if (enabled && doubleClickEnabled && (doubleClickSelectionActive || e.detail === 2)) {
    doubleClickSelectionActive = true;
    clearTimeout(doubleClickSelectionTimer);
    doubleClickSelectionTimer = setTimeout(() => {
      doubleClickSelectionActive = false;
    }, 1500);
    translateSelection(text, e.clientX, e.clientY, e.clientY);
    return;
  }

  if (enabled && shiftSelectionEnabled && e.shiftKey) {
    translateSelection(text, e.clientX, e.clientY, e.clientY);
  }
}, true);

// --- Select text first, then press Shift ---
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    removePopup();
    return;
  }
  if (e.key === 'Shift') {
    if (!e.repeat) shiftPressEligible = true;
    return;
  }
  if (shiftPressEligible) shiftPressEligible = false;
}, true);

document.addEventListener('keyup', (e) => {
  if (e.key !== 'Shift') return;
  if (!shiftPressEligible || !enabled || !shiftSelectionEnabled) {
    shiftPressEligible = false;
    return;
  }
  shiftPressEligible = false;
  if (isIgnoredInput(document.activeElement) || isIgnoredInput(e.target) || isSelectionIgnored()) return;

  const text = getSelectedText();
  if (!text || text.length > MAX_SELECTION_CHARS) return;
  const point = getSelectionPoint();
  translateSelection(text, point.x, point.y, point.topY);
}, true);

// Dismiss popup on outside click
document.addEventListener('mousedown', (e) => {
  if (currentPopup && !currentPopup.contains(e.target)) removePopup();
}, true);

function removePopup() {
  if (currentPopup) {
    currentPopup.remove();
    currentPopup = null;
  }
}

function positionPopup(popup, x, y, topY = y) {
  const popupWidth = popup.offsetWidth || Math.min(640, Math.max(window.innerWidth - 16, 0));
  const popupHeight = popup.offsetHeight || 0;
  const minLeft = window.scrollX + 8;
  const maxLeft = Math.max(minLeft, window.scrollX + window.innerWidth - popupWidth - 8);
  const left = Math.min(Math.max(x + window.scrollX + 10, minLeft), maxLeft);

  let top = y + window.scrollY + 14;
  if (y + 14 + popupHeight > window.innerHeight - 8) {
    top = Math.max(window.scrollY + 8, topY + window.scrollY - popupHeight - 14);
  }

  popup.style.left = `${left}px`;
  popup.style.top = `${top}px`;
}

function showTranslation(text, x, y, topY = y) {
  removePopup();

  const popup = document.createElement('div');
  popup.className = 'ai-translate-popup';

  popup.innerHTML = `<div class="ai-translate-loading">Translating…</div>`;
  document.body.appendChild(popup);
  positionPopup(popup, x, y, topY);
  currentPopup = popup;

  chrome.runtime.sendMessage({ type: 'TRANSLATE', text }, (response) => {
    if (currentPopup !== popup) return; // dismissed or replaced already

    if (chrome.runtime.lastError) {
      popup.innerHTML = `<div class="ai-translate-error">Extension error — try again</div>`;
    } else if (response && response.ok) {
      popup.innerHTML = `
        <div class="ai-translate-text">${escapeHtml(response.translation)}</div>
        <div class="ai-translate-original">${escapeHtml(text)}</div>
      `;
    } else {
      popup.innerHTML = `<div class="ai-translate-error">${escapeHtml(response?.error || 'Translation failed')}</div>`;
    }
    positionPopup(popup, x, y, topY);
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
