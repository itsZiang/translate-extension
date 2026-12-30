// history.js — Dedicated local Translation & Attached Chat History archive page.
// Strictly DOM-only rendering (zero innerHTML). Syncs across tabs and streams live follow-up chat.

const FMT = globalThis.__AI_TRANSLATE_FORMAT__;
const HISTORY_STORAGE_KEY = 'translationHistory';
const PDF_VIEWER_PAGE = chrome.runtime.getURL('pdf-viewer.html');

const MODE_LABELS = {
  bilingual: 'Song ngữ',
  'en-en': 'Anh–Anh',
  classic: 'Anh–Việt',
};

const $ = (id) => document.getElementById(id);

const els = {
  statsBadge: $('statsBadge'),
  retentionBadge: $('retentionBadge'),
  searchInput: $('searchInput'),
  clearSearchBtn: $('clearSearchBtn'),
  exportMdBtn: $('exportMdBtn'),
  exportJsonBtn: $('exportJsonBtn'),
  clearAllBtn: $('clearAllBtn'),
  confirmBar: $('confirmBar'),
  confirmKeepStarredBtn: $('confirmKeepStarredBtn'),
  confirmClearAllBtn: $('confirmClearAllBtn'),
  cancelClearBtn: $('cancelClearBtn'),
  disabledBanner: $('disabledBanner'),
  filterBar: $('filterBar'),
  historyList: $('historyList'),
  detailEmpty: $('detailEmpty'),
  emptyTitle: $('emptyTitle'),
  emptyDesc: $('emptyDesc'),
  emptyRetentionText: $('emptyRetentionText'),
  resetFiltersBtn: $('resetFiltersBtn'),
  detailShell: $('detailShell'),
  detailSourceBadge: $('detailSourceBadge'),
  detailPageTitleWrap: $('detailPageTitleWrap'),
  detailOpenPdfBtn: $('detailOpenPdfBtn'),
  detailTimeText: $('detailTimeText'),
  detailExpiryBadge: $('detailExpiryBadge'),
  detailModeBadge: $('detailModeBadge'),
  detailStarBtn: $('detailStarBtn'),
  detailCopyTransBtn: $('detailCopyTransBtn'),
  detailCopyMdBtn: $('detailCopyMdBtn'),
  detailDeleteBtn: $('detailDeleteBtn'),
  detailBody: $('detailBody'),
  detailWordBar: $('detailWordBar'),
  detailOriginal: $('detailOriginal'),
  detailContextWrap: $('detailContextWrap'),
  detailContextText: $('detailContextText'),
  detailModelInfo: $('detailModelInfo'),
  detailTranslation: $('detailTranslation'),
  detailChatCount: $('detailChatCount'),
  detailClearChatBtn: $('detailClearChatBtn'),
  detailQuickChips: $('detailQuickChips'),
  detailChatThread: $('detailChatThread'),
  composerInput: $('composerInput'),
  sendBtn: $('sendBtn'),
  modelSwitchBtn: $('modelSwitchBtn'),
  toast: $('toast'),
};

let allEntries = [];
let selectedId = null;
let activeFilter = 'all'; // 'all' | 'chat' | 'starred' | 'word' | 'pdf'
let searchQuery = '';
let retentionDays = 30;
let historyEnabled = true;

let defaultChatModelLabel = '3.8';
let fastModelLabel = '3.5';
let chatModelKind = 'deep';

let streamPort = null;
let activeRequestId = null;
let activeStreamUi = null; // { entryId, bubble, contentEl, metaEl, fullText, modelKind }
let activeAudio = null;
let toastTimer = null;
let deleteConfirmTimer = null;
let clearChatConfirmTimer = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function clearChildren(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function svgIcon(paths, viewBox = '0 0 24 24') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const def of paths) {
    const node = document.createElementNS(ns, def.tag || 'path');
    for (const [k, v] of Object.entries(def)) {
      if (k !== 'tag') node.setAttribute(k, v);
    }
    svg.appendChild(node);
  }
  return svg;
}

const ICONS = {
  send: () => svgIcon([{ d: 'm5 12 7-7 7 7' }, { d: 'M12 19V5' }]),
  stop: () => svgIcon([{ tag: 'rect', x: '6', y: '6', width: '12', height: '12', rx: '2', fill: 'currentColor' }]),
  speaker: () =>
    svgIcon([
      { d: 'M11 5 6 9H2v6h4l5 4V5z' },
      { d: 'M15.54 8.46a5 5 0 0 1 0 7.07' },
      { d: 'M19.07 4.93a10 10 0 0 1 0 14.14' },
    ]),
};

function showToast(msg) {
  clearTimeout(toastTimer);
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2000);
}

function shortModelLabel(modelId, fallback) {
  if (typeof modelId !== 'string') return fallback;
  const match = modelId.match(/(\d+\.\d+)/);
  if (match) return match[1];
  const parts = modelId.split('/');
  return parts[parts.length - 1].slice(0, 12) || fallback;
}

function normalizeTextForDisplay(text) {
  return FMT?.normalizePlainMathText ? FMT.normalizePlainMathText(text) : String(text || '');
}

function sendBg(msg) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(msg, (res) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(res || { ok: false });
      });
    } catch (err) {
      resolve({ ok: false, error: err?.message });
    }
  });
}

function isSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
  try {
    const u = new URL(rawUrl.trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : '';
  } catch {
    return '';
  }
}

function formatHost(rawUrl) {
  const safe = isSafeHttpUrl(rawUrl);
  if (!safe) return '';
  try {
    return new URL(safe).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function formatRelativeTime(ts) {
  const diffMs = Date.now() - Number(ts || 0);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Vừa xong';
  if (mins < 60) return `${mins} phút trước`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Hôm qua';
  if (days < 7) return `${days} ngày trước`;
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatFullDateTime(ts) {
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function getDateBucket(ts) {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86400000;
  const startWeek = startToday - 6 * 86400000;
  const t = Number(ts || 0);
  if (t >= startToday) return 'Hôm nay';
  if (t >= startYesterday) return 'Hôm qua';
  if (t >= startWeek) return '7 ngày qua';
  return 'Trước đó';
}

function getRemainingDays(entry) {
  const stamp = Number(entry.updatedAt || entry.createdAt || Date.now());
  const expiresAt = stamp + retentionDays * 86400000;
  return Math.max(0, Math.ceil((expiresAt - Date.now()) / 86400000));
}

function getHashEntryId() {
  const hash = window.location.hash || '';
  const match = hash.match(/id=([^&]+)/);
  return match ? decodeURIComponent(match[1]) : '';
}

function setHashEntryId(id) {
  const nextHash = id ? `#id=${encodeURIComponent(id)}` : '';
  if (window.location.hash !== nextHash) {
    history.replaceState(null, '', nextHash || window.location.pathname);
  }
}

// --- Filtering & Counts ---
function matchesFilter(entry, filter) {
  if (filter === 'chat') return Array.isArray(entry.messages) && entry.messages.length > 0;
  if (filter === 'starred') return Boolean(entry.starred);
  if (filter === 'word') return Boolean(entry.isSingleWord);
  if (filter === 'pdf') return entry.sourceType === 'pdf';
  return true;
}

function matchesSearch(entry, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  if ((entry.selectedText || '').toLowerCase().includes(q)) return true;
  if ((entry.translation || '').toLowerCase().includes(q)) return true;
  if ((entry.pageTitle || '').toLowerCase().includes(q)) return true;
  if ((entry.pageUrl || '').toLowerCase().includes(q)) return true;
  if ((entry.context || '').toLowerCase().includes(q)) return true;
  if (Array.isArray(entry.messages)) {
    return entry.messages.some((m) => (m.content || '').toLowerCase().includes(q));
  }
  return false;
}

function getFilteredEntries() {
  const q = searchQuery.trim();
  return allEntries.filter((e) => matchesFilter(e, activeFilter) && matchesSearch(e, q));
}

function updateTopStatsAndFilterCounts() {
  const withChat = allEntries.filter((e) => Array.isArray(e.messages) && e.messages.length > 0).length;
  els.statsBadge.textContent = withChat > 0 ? `${allEntries.length} mục · ${withChat} chat` : `${allEntries.length} mục`;
  els.retentionBadge.textContent = `Tự xoá sau ${retentionDays} ngày`;
  els.emptyRetentionText.textContent = `${retentionDays} ngày`;
  els.disabledBanner.classList.toggle('hidden', historyEnabled);

  const counts = {
    all: allEntries.length,
    chat: withChat,
    starred: allEntries.filter((e) => e.starred).length,
    word: allEntries.filter((e) => e.isSingleWord).length,
    pdf: allEntries.filter((e) => e.sourceType === 'pdf').length,
  };

  for (const btn of els.filterBar.querySelectorAll('.filter-pill')) {
    const f = btn.dataset.filter;
    btn.classList.toggle('is-active', f === activeFilter);
    const countSpan = btn.querySelector('.count');
    if (countSpan && Object.prototype.hasOwnProperty.call(counts, f)) {
      countSpan.textContent = String(counts[f]);
    }
  }
}

// --- Sidebar Rendering ---
function renderHistoryList(filtered) {
  clearChildren(els.historyList);

  if (filtered.length === 0) {
    const msg = el(
      'div',
      'chat-empty-note',
      allEntries.length === 0 ? 'Chưa có mục nào.' : 'Không tìm thấy mục nào khớp bộ lọc.'
    );
    msg.style.padding = '16px 8px';
    msg.style.textAlign = 'center';
    els.historyList.appendChild(msg);
    return;
  }

  let currentBucket = '';
  for (const entry of filtered) {
    const stamp = entry.updatedAt || entry.createdAt;
    const bucket = getDateBucket(stamp);
    if (bucket !== currentBucket) {
      currentBucket = bucket;
      els.historyList.appendChild(el('div', 'group-header', bucket));
    }

    const item = el('div', 'history-item');
    if (entry.id === selectedId) item.classList.add('is-selected');
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', entry.id === selectedId ? 'true' : 'false');
    item.tabIndex = 0;

    const top = el('div', 'item-top');
    top.appendChild(el('div', 'item-source-text', entry.selectedText));

    const starBtn = el('button', 'item-star-btn', entry.starred ? '★' : '☆');
    starBtn.type = 'button';
    starBtn.title = entry.starred ? 'Bỏ gắn sao' : 'Gắn sao để lưu nhớ';
    if (entry.starred) starBtn.classList.add('is-starred');
    starBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleStar(entry.id);
    });
    top.appendChild(starBtn);
    item.appendChild(top);

    const previewTrans = normalizeTextForDisplay(entry.translation || '').replace(/\s+/g, ' ').trim();
    if (previewTrans) {
      item.appendChild(el('div', 'item-translation', previewTrans));
    }

    const meta = el('div', 'item-meta');
    meta.appendChild(el('span', 'item-badge', MODE_LABELS[entry.mode] || 'Song ngữ'));

    const msgCount = Array.isArray(entry.messages) ? entry.messages.length : 0;
    if (msgCount > 0) {
      const turns = Math.ceil(msgCount / 2);
      meta.appendChild(el('span', 'item-badge item-badge-chat', `Chat · ${turns}`));
    }
    if (entry.sourceType === 'pdf') {
      meta.appendChild(el('span', 'item-badge item-badge-pdf', 'PDF'));
    }

    const siteText = entry.pageTitle || formatHost(entry.pageUrl) || '';
    if (siteText) {
      meta.appendChild(el('span', 'item-site', siteText));
    }
    meta.appendChild(el('span', 'item-time', formatRelativeTime(stamp)));
    item.appendChild(meta);

    item.addEventListener('click', () => selectEntry(entry.id));
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectEntry(entry.id);
      }
    });

    els.historyList.appendChild(item);
  }
}

// --- Detail Rendering ---
function renderDetail() {
  const entry = allEntries.find((e) => e.id === selectedId) || null;
  if (!entry) {
    els.detailShell.classList.add('hidden');
    els.detailEmpty.classList.remove('hidden');

    if (allEntries.length === 0) {
      els.emptyTitle.textContent = 'Chưa có lịch sử dịch nào';
      els.emptyDesc.classList.remove('hidden');
      els.resetFiltersBtn.classList.add('hidden');
    } else {
      els.emptyTitle.textContent = 'Không có mục phù hợp';
      els.emptyDesc.classList.add('hidden');
      els.resetFiltersBtn.classList.remove('hidden');
    }
    return;
  }

  els.detailEmpty.classList.add('hidden');
  els.detailShell.classList.remove('hidden');

  // Reset two-click confirm buttons
  resetInlineConfirmButtons();

  // Source badge & page title
  const isPdf = entry.sourceType === 'pdf';
  els.detailSourceBadge.textContent = isPdf ? 'PDF' : 'Web';
  els.detailSourceBadge.classList.toggle('is-pdf', isPdf);

  clearChildren(els.detailPageTitleWrap);
  const safeUrl = isSafeHttpUrl(entry.pageUrl);
  const titleLabel = entry.pageTitle || formatHost(safeUrl) || (isPdf ? 'PDF nội bộ / Local file' : 'Trang web');
  if (safeUrl) {
    const link = el('a', '', titleLabel);
    link.href = safeUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = safeUrl;
    els.detailPageTitleWrap.appendChild(link);
  } else {
    els.detailPageTitleWrap.textContent = titleLabel;
  }

  els.detailOpenPdfBtn.classList.toggle('hidden', !(isPdf && safeUrl));

  // Sub metadata row
  const stamp = entry.updatedAt || entry.createdAt;
  els.detailTimeText.textContent = formatFullDateTime(stamp);
  const daysLeft = getRemainingDays(entry);
  els.detailExpiryBadge.textContent = daysLeft <= 1 ? 'Tự xoá trong hôm nay' : `Còn ${daysLeft} ngày`;
  els.detailExpiryBadge.classList.toggle('is-soon', daysLeft <= 3);
  els.detailModeBadge.textContent = MODE_LABELS[entry.mode] || 'Song ngữ';

  // Star state
  els.detailStarBtn.textContent = entry.starred ? '★ Đã lưu' : '☆ Lưu lại';
  els.detailStarBtn.classList.toggle('is-active', Boolean(entry.starred));

  // Dictionary bar (for single words)
  if (entry.isSingleWord || entry.dictionary) {
    renderDetailWordBar(entry);
  } else {
    els.detailWordBar.classList.add('hidden');
    clearChildren(els.detailWordBar);
  }

  // Clickable original excerpt
  renderClickableOriginal(els.detailOriginal, entry.selectedText, (word) => {
    sendChatQuestion(
      `Từ "${word}" trong đoạn này có nghĩa là gì và mang sắc thái thế nào? Ngoài ra nó còn những nghĩa nào khác và hay dùng trong hoàn cảnh nào?`
    );
  });

  // Surrounding context
  const ctx = (entry.context || '').trim();
  if (ctx && ctx !== entry.selectedText.trim()) {
    renderContextWithHighlight(els.detailContextText, ctx, entry.selectedText);
    els.detailContextWrap.classList.remove('hidden');
    els.detailContextWrap.open = false;
  } else {
    els.detailContextWrap.classList.add('hidden');
  }

  // Translation body
  els.detailModelInfo.textContent = [entry.targetLang, entry.model].filter(Boolean).join(' · ');
  if (FMT?.renderFormattedTranslation) {
    FMT.renderFormattedTranslation(els.detailTranslation, entry.translation || '');
  } else {
    els.detailTranslation.textContent = entry.translation || '';
  }

  // Quick chips & chat thread
  renderQuickChips(entry);
  renderChatThread(entry);
  updateModelSwitchUI();
  setSendBtnStreaming(Boolean(activeRequestId && activeStreamUi?.entryId === entry.id));
}

function renderDetailWordBar(entry) {
  clearChildren(els.detailWordBar);
  const word = entry.dictionary?.word || entry.selectedText.trim();
  const phonetic = entry.dictionary?.phonetic || '';
  const audioUrl = entry.dictionary?.audioUrl || '';
  const clean = word.toLowerCase().replace(/^[^a-z]+|[^a-z'-]+$/g, '');

  const top = el('div', 'word-bar-top');
  top.appendChild(el('span', 'word-head', word));
  if (phonetic) {
    top.appendChild(el('span', 'ipa-pill', phonetic));
  }

  const speakBtn = el('button', 'audio-btn');
  speakBtn.type = 'button';
  speakBtn.title = 'Nghe phát âm';
  speakBtn.appendChild(ICONS.speaker());
  speakBtn.appendChild(el('span', '', 'Nghe'));
  speakBtn.addEventListener('click', () => playPronunciation(clean || word, audioUrl, speakBtn));
  top.appendChild(speakBtn);

  if (clean) {
    const ox = el('a', 'oxford-link', 'Oxford ↗');
    ox.href = `https://www.oxfordlearnersdictionaries.com/definition/english/${encodeURIComponent(clean)}`;
    ox.target = '_blank';
    ox.rel = 'noopener noreferrer';
    top.appendChild(ox);
  }

  els.detailWordBar.appendChild(top);
  els.detailWordBar.classList.remove('hidden');
}

function renderClickableOriginal(container, text, onWordClick) {
  clearChildren(container);
  const header = el('div', 'original-label');
  header.appendChild(el('span', '', 'Văn bản gốc'));
  header.appendChild(el('span', 'original-hint', 'Click vào từ bất kỳ để hỏi AI'));
  container.appendChild(header);

  const wrap = el('div', 'original-text');
  const re = /([A-Za-z][A-Za-z'-]*)/g;
  let lastIndex = 0;
  let match;
  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIndex) {
      wrap.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const word = match[1];
    if (word.length >= 2) {
      const tok = el('span', 'word-token', word);
      tok.title = `Hỏi sâu về "${word}" trong ngữ cảnh này`;
      tok.addEventListener('click', () => onWordClick(word));
      wrap.appendChild(tok);
    } else {
      wrap.appendChild(document.createTextNode(word));
    }
    lastIndex = re.lastIndex;
  }
  if (lastIndex < text.length) {
    wrap.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
  container.appendChild(wrap);
}

function renderContextWithHighlight(container, contextText, selectedText) {
  clearChildren(container);
  const needle = String(selectedText || '').trim();
  const idx = needle ? contextText.indexOf(needle) : -1;
  if (idx === -1) {
    container.textContent = contextText;
    return;
  }
  if (idx > 0) container.appendChild(document.createTextNode(contextText.slice(0, idx)));
  container.appendChild(el('mark', '', needle));
  if (idx + needle.length < contextText.length) {
    container.appendChild(document.createTextNode(contextText.slice(idx + needle.length)));
  }
}

function renderQuickChips(entry) {
  clearChildren(els.detailQuickChips);
  const chips = entry.isSingleWord
    ? [
        {
          label: 'Nghĩa khác & ngữ cảnh',
          prompt: `Ngoài nghĩa trong câu này, từ "${entry.selectedText}" còn những nghĩa nào khác và hay dùng trong hoàn cảnh nào? Cho ví dụ ngắn dễ nhớ.`,
        },
        {
          label: 'Collocations hay gặp',
          prompt: `Những collocations hoặc cụm từ đời thường nào hay đi với "${entry.selectedText}"? Cho mình vài ví dụ tự nhiên.`,
        },
        {
          label: 'So sánh từ gần nghĩa',
          prompt: `So sánh sắc thái của "${entry.selectedText}" với 2–3 từ gần nghĩa hay nhầm trong tiếng Anh.`,
        },
      ]
    : [
        {
          label: 'Giải thích cụm đắt giá',
          prompt: 'Nhặt ra 2–3 từ hoặc cụm từ đắt giá/dễ dùng sai trong đoạn này và giải thích sắc thái cùng ví dụ ngắn.',
        },
        {
          label: 'Phân tích cấu trúc câu',
          prompt: 'Giải thích ngắn gọn cấu trúc và nhịp điệu của câu/đoạn này để mình hiểu cảm giác người viết muốn truyền tải.',
        },
        {
          label: 'Cách diễn đạt khác',
          prompt: 'Có cách nói nào khác tự nhiên hơn (thân mật hơn hoặc trang trọng hơn) cho ý của đoạn này không?',
        },
      ];

  for (const chip of chips) {
    const btn = el('button', 'chip', chip.label);
    btn.type = 'button';
    btn.addEventListener('click', () => sendChatQuestion(chip.prompt));
    els.detailQuickChips.appendChild(btn);
  }
}

function renderChatThread(entry) {
  clearChildren(els.detailChatThread);
  const messages = Array.isArray(entry.messages) ? entry.messages : [];
  const turns = Math.ceil(messages.length / 2);

  els.detailChatCount.textContent = `${turns} lượt hỏi`;
  els.detailChatCount.classList.toggle('hidden', messages.length === 0);
  els.detailClearChatBtn.classList.toggle('hidden', messages.length === 0);

  if (messages.length === 0) {
    els.detailChatThread.appendChild(
      el('p', 'chat-empty-note', 'Chưa có cuộc trò chuyện nào cho bản dịch này. Chọn gợi ý phía trên hoặc đặt câu hỏi bên dưới để hỏi tiếp.')
    );
    return;
  }

  for (const msg of messages) {
    appendChatBubble(msg);
  }
}

function appendChatBubble(msg) {
  if (msg.role === 'user') {
    const wrap = el('div', 'msg msg-user');
    wrap.appendChild(el('div', 'msg-bubble', msg.content));
    if (msg.timestamp) {
      const meta = el('div', 'msg-meta');
      meta.appendChild(el('span', '', formatRelativeTime(msg.timestamp)));
      wrap.appendChild(meta);
    }
    els.detailChatThread.appendChild(wrap);
    return wrap;
  }

  const wrap = el('div', 'msg msg-assistant');
  const bubble = el('div', 'msg-bubble');
  const contentEl = el('div', 'md');
  if (FMT?.renderMarkdown) {
    FMT.renderMarkdown(contentEl, msg.content, false);
  } else {
    contentEl.textContent = msg.content;
  }
  bubble.appendChild(contentEl);
  wrap.appendChild(bubble);

  const meta = el('div', 'msg-meta');
  attachAssistantMeta(meta, msg.content, msg.modelKind || 'deep', msg.modelLabel || defaultChatModelLabel, msg.timestamp);
  wrap.appendChild(meta);
  els.detailChatThread.appendChild(wrap);
  return wrap;
}

function attachAssistantMeta(metaEl, text, modelKind, modelLabel, timestamp) {
  clearChildren(metaEl);
  const badge = el(
    'span',
    modelKind === 'deep' ? 'msg-model-badge is-deep' : 'msg-model-badge',
    modelKind === 'deep' ? `Sâu ${modelLabel}` : `Nhanh ${modelLabel}`
  );
  metaEl.appendChild(badge);
  if (timestamp) {
    metaEl.appendChild(el('span', '', formatRelativeTime(timestamp)));
  }
  const copyBtn = el('button', 'msg-copy-btn', 'Copy');
  copyBtn.type = 'button';
  copyBtn.addEventListener('click', () => copyText(text, 'Đã copy phản hồi'));
  metaEl.appendChild(copyBtn);
}

// --- Audio Pronunciation ---
function stopAudio() {
  if (activeAudio) {
    try {
      activeAudio.pause();
    } catch {
      // Ignore
    }
    activeAudio = null;
  }
  try {
    window.speechSynthesis?.cancel();
  } catch {
    // Ignore
  }
}

function playPronunciation(word, audioUrl, btn) {
  stopAudio();
  const markPlaying = (on) => btn?.classList.toggle('is-playing', on);

  const speakFallback = () => {
    if (!window.speechSynthesis) return;
    const utter = new SpeechSynthesisUtterance(word);
    utter.lang = 'en-US';
    utter.onstart = () => markPlaying(true);
    utter.onend = () => markPlaying(false);
    utter.onerror = () => markPlaying(false);
    window.speechSynthesis.speak(utter);
  };

  if (!audioUrl) {
    speakFallback();
    return;
  }

  markPlaying(true);
  sendBg({ type: 'FETCH_AUDIO', url: audioUrl }).then((res) => {
    if (!res?.ok || !res.dataUrl) {
      markPlaying(false);
      speakFallback();
      return;
    }
    const audio = new Audio(res.dataUrl);
    activeAudio = audio;
    audio.onended = () => markPlaying(false);
    audio.onerror = () => {
      markPlaying(false);
      speakFallback();
    };
    audio.play().catch(() => {
      markPlaying(false);
      speakFallback();
    });
  });
}

// --- Live Streaming Study Chat inside History ---
function createPulseLoading(labelText) {
  const row = el('div', 'loading-row');
  const dots = el('span', 'pulse-dots');
  dots.appendChild(el('span'));
  dots.appendChild(el('span'));
  dots.appendChild(el('span'));
  row.appendChild(dots);
  row.appendChild(el('span', '', labelText));
  return row;
}

function ensureStreamPort() {
  if (streamPort) return streamPort;
  streamPort = chrome.runtime.connect({ name: 'ai-chat-stream' });

  streamPort.onMessage.addListener((msg) => {
    if (!msg || !msg.requestId || msg.requestId !== activeRequestId || !activeStreamUi) return;

    if (msg.type === 'CHUNK') {
      activeStreamUi.fullText += msg.delta || '';
      activeStreamUi.contentEl.classList.add('md');
      if (FMT?.renderMarkdown) {
        FMT.renderMarkdown(activeStreamUi.contentEl, activeStreamUi.fullText, true);
      } else {
        activeStreamUi.contentEl.textContent = activeStreamUi.fullText;
      }
      els.detailBody.scrollTop = els.detailBody.scrollHeight;
    } else if (msg.type === 'DONE') {
      const finalText = msg.fullText || activeStreamUi.fullText;
      const usedKind = activeStreamUi.modelKind;
      const usedLabel = shortModelLabel(
        msg.modelUsed,
        usedKind === 'deep' ? defaultChatModelLabel : fastModelLabel
      );
      const entryId = activeStreamUi.entryId;
      const now = Date.now();
      activeStreamUi.contentEl.classList.add('md');
      if (FMT?.renderMarkdown) {
        FMT.renderMarkdown(activeStreamUi.contentEl, finalText, false);
      } else {
        activeStreamUi.contentEl.textContent = finalText;
      }
      attachAssistantMeta(activeStreamUi.metaEl, finalText, usedKind, usedLabel, now);

      const entry = allEntries.find((e) => e.id === entryId);
      if (entry) {
        entry.messages = Array.isArray(entry.messages) ? [...entry.messages] : [];
        entry.messages.push({
          role: 'assistant',
          content: finalText,
          modelKind: usedKind,
          modelLabel: usedLabel,
          timestamp: now,
        });
        entry.updatedAt = now;
        persistMessages(entry.id, entry.messages);
      }
      finishStream();
    } else if (msg.type === 'ABORTED') {
      const partial = activeStreamUi.fullText.trim();
      const entryId = activeStreamUi.entryId;
      if (partial) {
        if (FMT?.renderMarkdown) {
          FMT.renderMarkdown(activeStreamUi.contentEl, partial, false);
        } else {
          activeStreamUi.contentEl.textContent = partial;
        }
        activeStreamUi.metaEl.appendChild(el('span', '', 'Đã dừng'));
        const entry = allEntries.find((e) => e.id === entryId);
        if (entry) {
          const now = Date.now();
          entry.messages = Array.isArray(entry.messages) ? [...entry.messages] : [];
          entry.messages.push({ role: 'assistant', content: partial, timestamp: now });
          entry.updatedAt = now;
          persistMessages(entry.id, entry.messages);
        }
      } else {
        activeStreamUi.bubble.remove();
      }
      finishStream();
    } else if (msg.type === 'ERROR') {
      clearChildren(activeStreamUi.contentEl);
      activeStreamUi.contentEl.classList.remove('md');
      activeStreamUi.contentEl.appendChild(el('div', 'error-box', msg.error || 'Chat request failed.'));
      finishStream();
    }
  });

  streamPort.onDisconnect.addListener(() => {
    streamPort = null;
    if (activeRequestId) finishStream();
  });

  return streamPort;
}

function finishStream() {
  activeRequestId = null;
  activeStreamUi = null;
  setSendBtnStreaming(false);
  updateTopStatsAndFilterCounts();
  renderHistoryList(getFilteredEntries());
}

function abortActiveStream() {
  if (!activeRequestId) return;
  if (streamPort) {
    try {
      streamPort.postMessage({ type: 'ABORT', requestId: activeRequestId });
    } catch {
      // Ignore
    }
  }
  if (activeStreamUi) {
    const partial = activeStreamUi.fullText.trim();
    if (partial) {
      if (FMT?.renderMarkdown) {
        FMT.renderMarkdown(activeStreamUi.contentEl, partial, false);
      } else {
        activeStreamUi.contentEl.textContent = partial;
      }
      activeStreamUi.metaEl.appendChild(el('span', '', 'Đã dừng'));
    } else {
      activeStreamUi.bubble.remove();
    }
  }
  finishStream();
}

function setSendBtnStreaming(streaming) {
  clearChildren(els.sendBtn);
  els.sendBtn.classList.toggle('is-stop', streaming);
  els.sendBtn.title = streaming ? 'Dừng' : 'Gửi (Enter)';
  els.sendBtn.appendChild(streaming ? ICONS.stop() : ICONS.send());
}

function updateModelSwitchUI() {
  const isDeep = chatModelKind === 'deep';
  els.modelSwitchBtn.classList.toggle('is-deep', isDeep);
  els.modelSwitchBtn.textContent = isDeep
    ? `Sâu · ${defaultChatModelLabel}`
    : `Nhanh · ${fastModelLabel}`;
}

async function persistMessages(entryId, messages) {
  await sendBg({
    type: 'HISTORY_PATCH',
    id: entryId,
    patch: { messages, touchUpdatedAt: true },
  });
}

function sendChatQuestion(question) {
  const entry = allEntries.find((e) => e.id === selectedId);
  if (!entry || !question.trim()) return;
  if (activeRequestId) abortActiveStream();

  // Remove placeholder text if thread was empty
  const emptyNote = els.detailChatThread.querySelector('.chat-empty-note');
  if (emptyNote) emptyNote.remove();

  const now = Date.now();
  const prevMessages = Array.isArray(entry.messages) ? [...entry.messages] : [];
  const userMsg = { role: 'user', content: question.trim(), timestamp: now };
  const nextMessages = [...prevMessages, userMsg];
  entry.messages = nextMessages;
  entry.updatedAt = now;

  appendChatBubble(userMsg);
  const turns = Math.ceil(nextMessages.length / 2);
  els.detailChatCount.textContent = `${turns} lượt hỏi`;
  els.detailChatCount.classList.remove('hidden');
  els.detailClearChatBtn.classList.remove('hidden');

  persistMessages(entry.id, nextMessages);

  // Assistant placeholder
  const assistantMsg = el('div', 'msg msg-assistant');
  const bubble = el('div', 'msg-bubble');
  const contentEl = el('div');
  const waitingLabel =
    chatModelKind === 'deep'
      ? `Đang suy nghĩ sâu (${defaultChatModelLabel})…`
      : `Đang trả lời (${fastModelLabel})…`;
  contentEl.appendChild(createPulseLoading(waitingLabel));
  bubble.appendChild(contentEl);

  const metaEl = el('div', 'msg-meta');
  assistantMsg.appendChild(bubble);
  assistantMsg.appendChild(metaEl);
  els.detailChatThread.appendChild(assistantMsg);
  els.detailBody.scrollTop = els.detailBody.scrollHeight;

  const requestId = `hist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  activeRequestId = requestId;
  activeStreamUi = {
    entryId: entry.id,
    bubble: assistantMsg,
    contentEl,
    metaEl,
    fullText: '',
    modelKind: chatModelKind,
  };
  setSendBtnStreaming(true);

  const port = ensureStreamPort();
  port.postMessage({
    type: 'CHAT_STREAM',
    requestId,
    modelKind: chatModelKind,
    session: {
      selectedText: entry.selectedText,
      context: entry.context || '',
      pageTitle: entry.pageTitle || '',
      initialTranslation: entry.translation || '',
    },
    history: nextMessages.map((m) => ({ role: m.role, content: m.content })),
  });
}

function submitComposer() {
  const q = els.composerInput.value.trim();
  if (!q) return;
  els.composerInput.value = '';
  els.composerInput.style.height = 'auto';
  sendChatQuestion(q);
}

// --- Entry Actions ---
function selectEntry(id) {
  if (selectedId === id) return;
  if (activeRequestId) abortActiveStream();
  stopAudio();
  selectedId = id;
  setHashEntryId(id);
  renderHistoryList(getFilteredEntries());
  renderDetail();
}

async function toggleStar(id) {
  const entry = allEntries.find((e) => e.id === id);
  if (!entry) return;
  const nextStar = !entry.starred;
  entry.starred = nextStar;
  updateTopStatsAndFilterCounts();
  renderHistoryList(getFilteredEntries());
  if (selectedId === id) {
    els.detailStarBtn.textContent = nextStar ? '★ Đã lưu' : '☆ Lưu lại';
    els.detailStarBtn.classList.toggle('is-active', nextStar);
  }
  await sendBg({
    type: 'HISTORY_PATCH',
    id,
    patch: { starred: nextStar, touchUpdatedAt: false },
  });
}

async function deleteEntry(id) {
  if (activeRequestId && activeStreamUi?.entryId === id) {
    abortActiveStream();
  }
  const filteredBefore = getFilteredEntries();
  const idxInFiltered = filteredBefore.findIndex((e) => e.id === id);

  allEntries = allEntries.filter((e) => e.id !== id);
  const filteredAfter = getFilteredEntries();
  if (selectedId === id) {
    const nextItem =
      filteredAfter[Math.min(idxInFiltered, Math.max(0, filteredAfter.length - 1))] || null;
    selectedId = nextItem ? nextItem.id : null;
    setHashEntryId(selectedId);
  }

  updateTopStatsAndFilterCounts();
  renderHistoryList(filteredAfter);
  renderDetail();

  await sendBg({ type: 'HISTORY_DELETE', id });
  showToast('Đã xoá mục khỏi lịch sử');
}

async function clearChatForSelected() {
  const entry = allEntries.find((e) => e.id === selectedId);
  if (!entry) return;
  if (activeRequestId && activeStreamUi?.entryId === entry.id) {
    abortActiveStream();
  }
  entry.messages = [];
  updateTopStatsAndFilterCounts();
  renderHistoryList(getFilteredEntries());
  renderChatThread(entry);
  await sendBg({
    type: 'HISTORY_PATCH',
    id: entry.id,
    patch: { messages: [], touchUpdatedAt: false },
  });
  showToast('Đã xoá đoạn chat');
}

function resetInlineConfirmButtons() {
  clearTimeout(deleteConfirmTimer);
  els.detailDeleteBtn.dataset.confirming = '';
  els.detailDeleteBtn.textContent = 'Xoá';

  clearTimeout(clearChatConfirmTimer);
  els.detailClearChatBtn.dataset.confirming = '';
  els.detailClearChatBtn.textContent = 'Xoá đoạn chat';
}

function copyText(text, successMsg) {
  if (!navigator.clipboard?.writeText) return;
  navigator.clipboard.writeText(text).then(() => showToast(successMsg)).catch(() => {});
}

function formatEntryAsMarkdown(entry) {
  const lines = [];
  lines.push(`## ${entry.selectedText}`);
  const meta = [
    formatFullDateTime(entry.updatedAt || entry.createdAt),
    MODE_LABELS[entry.mode] || entry.mode,
    entry.pageTitle || formatHost(entry.pageUrl),
  ].filter(Boolean);
  lines.push(`*${meta.join(' · ')}*`);
  if (entry.pageUrl) lines.push(`Source: ${entry.pageUrl}`);
  lines.push('');
  if (entry.dictionary?.phonetic) {
    lines.push(`**Pronunciation:** ${entry.dictionary.phonetic}`);
    lines.push('');
  }
  if (entry.context && entry.context !== entry.selectedText) {
    lines.push(`> ${entry.context}`);
    lines.push('');
  }
  lines.push('### Bản dịch');
  lines.push(normalizeTextForDisplay(entry.translation || ''));
  if (Array.isArray(entry.messages) && entry.messages.length > 0) {
    lines.push('');
    lines.push('### Đoạn chat');
    for (const m of entry.messages) {
      const who = m.role === 'user' ? '**Bạn**' : `**AI (${m.modelLabel || 'Chat'})**`;
      lines.push(`\n${who}:\n\n${normalizeTextForDisplay(m.content)}`);
    }
  }
  return lines.join('\n');
}

function downloadFile(filename, mimeType, content) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function refreshAllViews({ preserveSelection = true } = {}) {
  updateTopStatsAndFilterCounts();
  const filtered = getFilteredEntries();
  if (!preserveSelection || !filtered.some((e) => e.id === selectedId)) {
    const hashId = getHashEntryId();
    if (hashId && filtered.some((e) => e.id === hashId)) {
      selectedId = hashId;
    } else {
      selectedId = filtered[0]?.id || null;
    }
  }
  renderHistoryList(filtered);
  renderDetail();
}

// --- Event Wiring ---
els.filterBar.addEventListener('click', (e) => {
  const btn = e.target.closest('.filter-pill');
  if (!btn || !btn.dataset.filter) return;
  activeFilter = btn.dataset.filter;
  refreshAllViews({ preserveSelection: true });
});

els.searchInput.addEventListener('input', () => {
  searchQuery = els.searchInput.value;
  els.clearSearchBtn.classList.toggle('hidden', !searchQuery);
  refreshAllViews({ preserveSelection: true });
});

els.clearSearchBtn.addEventListener('click', () => {
  searchQuery = '';
  els.searchInput.value = '';
  els.clearSearchBtn.classList.add('hidden');
  refreshAllViews({ preserveSelection: true });
  els.searchInput.focus();
});

els.resetFiltersBtn.addEventListener('click', () => {
  activeFilter = 'all';
  searchQuery = '';
  els.searchInput.value = '';
  els.clearSearchBtn.classList.add('hidden');
  refreshAllViews({ preserveSelection: false });
});

els.exportMdBtn.addEventListener('click', () => {
  const filtered = getFilteredEntries();
  if (filtered.length === 0) {
    showToast('Không có mục nào để xuất');
    return;
  }
  const md = filtered.map(formatEntryAsMarkdown).join('\n\n---\n\n');
  const stamp = new Date().toISOString().slice(0, 10);
  downloadFile(`ai-translator-history-${stamp}.md`, 'text/markdown;charset=utf-8', md);
  showToast(`Đã xuất ${filtered.length} mục (Markdown)`);
});

els.exportJsonBtn.addEventListener('click', () => {
  const filtered = getFilteredEntries();
  if (filtered.length === 0) {
    showToast('Không có mục nào để xuất');
    return;
  }
  const stamp = new Date().toISOString().slice(0, 10);
  downloadFile(
    `ai-translator-history-${stamp}.json`,
    'application/json;charset=utf-8',
    JSON.stringify(filtered, null, 2)
  );
  showToast(`Đã xuất ${filtered.length} mục (JSON)`);
});

els.clearAllBtn.addEventListener('click', () => {
  els.confirmBar.classList.toggle('hidden');
});

els.cancelClearBtn.addEventListener('click', () => {
  els.confirmBar.classList.add('hidden');
});

els.confirmKeepStarredBtn.addEventListener('click', async () => {
  els.confirmBar.classList.add('hidden');
  if (activeRequestId) abortActiveStream();
  await sendBg({ type: 'HISTORY_CLEAR', keepStarred: true });
  allEntries = allEntries.filter((e) => e.starred);
  refreshAllViews({ preserveSelection: true });
  showToast('Đã xoá các mục chưa gắn sao');
});

els.confirmClearAllBtn.addEventListener('click', async () => {
  els.confirmBar.classList.add('hidden');
  if (activeRequestId) abortActiveStream();
  await sendBg({ type: 'HISTORY_CLEAR', keepStarred: false });
  allEntries = [];
  selectedId = null;
  setHashEntryId('');
  refreshAllViews({ preserveSelection: false });
  showToast('Đã xoá toàn bộ lịch sử');
});

els.detailStarBtn.addEventListener('click', () => {
  if (selectedId) toggleStar(selectedId);
});

els.detailOpenPdfBtn.addEventListener('click', () => {
  const entry = allEntries.find((e) => e.id === selectedId);
  const safeUrl = isSafeHttpUrl(entry?.pageUrl);
  if (!safeUrl) return;
  chrome.tabs.create({ url: `${PDF_VIEWER_PAGE}?file=${encodeURIComponent(safeUrl)}` });
});

els.detailCopyTransBtn.addEventListener('click', () => {
  const entry = allEntries.find((e) => e.id === selectedId);
  if (!entry) return;
  copyText(normalizeTextForDisplay(entry.translation || ''), 'Đã copy bản dịch');
});

els.detailCopyMdBtn.addEventListener('click', () => {
  const entry = allEntries.find((e) => e.id === selectedId);
  if (!entry) return;
  copyText(formatEntryAsMarkdown(entry), 'Đã copy Markdown');
});

els.detailDeleteBtn.addEventListener('click', () => {
  if (!selectedId) return;
  if (els.detailDeleteBtn.dataset.confirming === '1') {
    resetInlineConfirmButtons();
    deleteEntry(selectedId);
    return;
  }
  els.detailDeleteBtn.dataset.confirming = '1';
  els.detailDeleteBtn.textContent = 'Bấm lại để xoá';
  clearTimeout(deleteConfirmTimer);
  deleteConfirmTimer = setTimeout(() => {
    els.detailDeleteBtn.dataset.confirming = '';
    els.detailDeleteBtn.textContent = 'Xoá';
  }, 3000);
});

els.detailClearChatBtn.addEventListener('click', () => {
  if (!selectedId) return;
  if (els.detailClearChatBtn.dataset.confirming === '1') {
    resetInlineConfirmButtons();
    clearChatForSelected();
    return;
  }
  els.detailClearChatBtn.dataset.confirming = '1';
  els.detailClearChatBtn.textContent = 'Xác nhận xoá chat?';
  clearTimeout(clearChatConfirmTimer);
  clearChatConfirmTimer = setTimeout(() => {
    els.detailClearChatBtn.dataset.confirming = '';
    els.detailClearChatBtn.textContent = 'Xoá đoạn chat';
  }, 3000);
});

els.modelSwitchBtn.addEventListener('click', () => {
  chatModelKind = chatModelKind === 'deep' ? 'fast' : 'deep';
  updateModelSwitchUI();
});

els.composerInput.addEventListener('input', () => {
  els.composerInput.style.height = 'auto';
  els.composerInput.style.height = `${Math.min(120, els.composerInput.scrollHeight)}px`;
});

els.composerInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    submitComposer();
  }
});

els.sendBtn.addEventListener('click', () => {
  if (activeRequestId) {
    abortActiveStream();
  } else {
    submitComposer();
  }
});

// Keyboard navigation
document.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

  if (e.key === '/' && !inInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    els.searchInput.focus();
    els.searchInput.select();
    return;
  }

  if (e.key === 'Escape' && document.activeElement === els.searchInput && searchQuery) {
    e.preventDefault();
    searchQuery = '';
    els.searchInput.value = '';
    els.clearSearchBtn.classList.add('hidden');
    refreshAllViews({ preserveSelection: true });
    return;
  }

  if (!inInput && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    const filtered = getFilteredEntries();
    if (filtered.length === 0) return;
    e.preventDefault();
    const curIdx = filtered.findIndex((item) => item.id === selectedId);
    const nextIdx =
      e.key === 'ArrowDown'
        ? Math.min(filtered.length - 1, curIdx + 1)
        : Math.max(0, curIdx - 1);
    if (filtered[nextIdx]) {
      selectEntry(filtered[nextIdx].id);
      const selectedNode = els.historyList.querySelector('.history-item.is-selected');
      selectedNode?.scrollIntoView({ block: 'nearest' });
    }
  }
});

window.addEventListener('hashchange', () => {
  const hashId = getHashEntryId();
  if (hashId && allEntries.some((e) => e.id === hashId)) {
    activeFilter = 'all';
    searchQuery = '';
    els.searchInput.value = '';
    els.clearSearchBtn.classList.add('hidden');
    selectedId = hashId;
    refreshAllViews({ preserveSelection: true });
  }
});

// Live storage sync across tabs
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'sync') {
    if (changes.historyEnabled) {
      historyEnabled = changes.historyEnabled.newValue !== false;
      updateTopStatsAndFilterCounts();
    }
    if (changes.historyRetentionDays) {
      const val = Number(changes.historyRetentionDays.newValue);
      if (Number.isFinite(val)) retentionDays = Math.max(1, Math.min(365, Math.round(val)));
      updateTopStatsAndFilterCounts();
      renderDetail();
    }
    if (changes.chatModel?.newValue) {
      defaultChatModelLabel = shortModelLabel(changes.chatModel.newValue, defaultChatModelLabel);
      updateModelSwitchUI();
    }
    if (changes.model?.newValue) {
      fastModelLabel = shortModelLabel(changes.model.newValue, fastModelLabel);
      updateModelSwitchUI();
    }
    return;
  }

  if (areaName === 'local' && changes[HISTORY_STORAGE_KEY]) {
    const next = Array.isArray(changes[HISTORY_STORAGE_KEY].newValue)
      ? changes[HISTORY_STORAGE_KEY].newValue
      : [];
    allEntries = next;
    updateTopStatsAndFilterCounts();
    const filtered = getFilteredEntries();
    if (!filtered.some((e) => e.id === selectedId)) {
      selectedId = filtered[0]?.id || null;
    }
    renderHistoryList(filtered);

    // Avoid tearing down an active streaming assistant bubble triggered from this page
    if (!(activeRequestId && activeStreamUi?.entryId === selectedId)) {
      renderDetail();
    }
  }
});

// --- Initial Load ---
async function init() {
  chrome.storage.sync.get(['model', 'chatModel'], (syncRes) => {
    if (chrome.runtime.lastError || !syncRes) return;
    if (syncRes.chatModel) defaultChatModelLabel = shortModelLabel(syncRes.chatModel, '3.8');
    if (syncRes.model) fastModelLabel = shortModelLabel(syncRes.model, '3.5');
    updateModelSwitchUI();
  });

  const res = await sendBg({ type: 'HISTORY_LIST' });
  if (res?.ok) {
    allEntries = Array.isArray(res.entries) ? res.entries : [];
    if (res.retentionDays) retentionDays = res.retentionDays;
    historyEnabled = res.historyEnabled !== false;
  }

  const requestedId = getHashEntryId();
  if (requestedId && allEntries.some((e) => e.id === requestedId)) {
    selectedId = requestedId;
  } else {
    selectedId = allEntries[0]?.id || null;
  }

  refreshAllViews({ preserveSelection: true });
}

init();
