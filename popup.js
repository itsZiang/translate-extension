const enabledBox = document.getElementById('enabled');
const autoOpenPdfBox = document.getElementById('autoOpenPdf');
const translationModeSelect = document.getElementById('translationMode');
const openCurrentTabBtn = document.getElementById('openCurrentTabBtn');
const openViewerBtn = document.getElementById('openViewerBtn');
const openHistoryBtn = document.getElementById('openHistoryBtn');
const historyBadge = document.getElementById('historyBadge');

const VIEWER_PAGE = chrome.runtime.getURL('pdf-viewer.html');

function isFirefox() {
  return chrome.runtime.getURL('').startsWith('moz-extension://');
}

function isSupportedTabUrl(rawUrl) {
  if (!rawUrl || rawUrl.startsWith(VIEWER_PAGE)) return false;
  try {
    const u = new URL(rawUrl);
    if (u.protocol === 'http:' || u.protocol === 'https:') return true;
    if (u.protocol === 'file:' && !isFirefox()) return true;
    return false;
  } catch {
    return false;
  }
}

function looksLikePdf(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return (
      u.pathname.toLowerCase().endsWith('.pdf') ||
      ((u.hostname === 'arxiv.org' || u.hostname.endsWith('.arxiv.org')) && /^\/pdf\//.test(u.pathname))
    );
  } catch {
    return false;
  }
}

chrome.storage.sync.get(['enabled', 'autoOpenPdf', 'translationMode'], (res) => {
  enabledBox.checked = res.enabled !== false;
  autoOpenPdfBox.checked = res.autoOpenPdf !== false;
  translationModeSelect.value = res.translationMode || 'bilingual';
});

enabledBox.addEventListener('change', () => {
  chrome.storage.sync.set({ enabled: enabledBox.checked });
});

autoOpenPdfBox.addEventListener('change', () => {
  chrome.storage.sync.set({ autoOpenPdf: autoOpenPdfBox.checked });
});

translationModeSelect.addEventListener('change', () => {
  chrome.storage.sync.set({ translationMode: translationModeSelect.value });
});

openViewerBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: VIEWER_PAGE });
});

openHistoryBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'OPEN_HISTORY' }, () => {
    void chrome.runtime.lastError;
    window.close();
  });
});

chrome.runtime.sendMessage({ type: 'HISTORY_STATS' }, (res) => {
  if (chrome.runtime.lastError || !res?.ok || !res.total) return;
  historyBadge.textContent = res.withChat > 0 ? `${res.total} · ${res.withChat} chat` : String(res.total);
  historyBadge.classList.remove('hidden');
});

chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const tab = tabs?.[0];
  if (!tab || !isSupportedTabUrl(tab.url)) return;

  openCurrentTabBtn.classList.remove('hidden');
  if (looksLikePdf(tab.url)) {
    openCurrentTabBtn.classList.add('primary');
  }
  openCurrentTabBtn.addEventListener('click', () => {
    const viewerUrl = `${VIEWER_PAGE}?file=${encodeURIComponent(tab.url)}`;
    chrome.tabs.create({ url: viewerUrl, index: tab.index + 1 });
  });
});
