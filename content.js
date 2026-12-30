// content.js — runs in every webpage & the built-in PDF.js viewer.
// Renders an isolated Shadow DOM translation card that expands smoothly into
// an auto-pinned, dockable, streaming multi-turn study chat.

(() => {
  if (globalThis.__AI_HUMAN_TRANSLATOR_LOADED__) return;
  globalThis.__AI_HUMAN_TRANSLATOR_LOADED__ = true;

  const MAX_SELECTION_CHARS = 8000;
  const HOST_ID = 'ai-human-translator-host';
  const DEFAULT_DOCK_WIDTH = 420;
  const MIN_DOCK_WIDTH = 340;
  const MAX_DOCK_WIDTH = 640;
  const INVALIDATED_MSG =
    'Extension vừa được cập nhật/reload — hãy tải lại trang (F5) rồi thử lại.';

  function isExtensionContextValid() {
    try {
      return Boolean(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  function safeSendMessage(payload, callback) {
    if (!isExtensionContextValid()) {
      callback?.(null, new Error('Extension context invalidated.'));
      return;
    }
    try {
      chrome.runtime.sendMessage(payload, (res) => {
        let lastErr = null;
        try {
          lastErr = chrome.runtime?.lastError || null;
        } catch (err) {
          lastErr = err;
        }
        if (lastErr) {
          callback?.(null, lastErr);
          return;
        }
        callback?.(res, null);
      });
    } catch (err) {
      callback?.(null, err);
    }
  }

  // --- Settings (kept in sync via chrome.storage.onChanged) ---
  let enabled = true;
  let doubleClickEnabled = true;
  let shiftSelectionEnabled = true;
  let defaultTranslationMode = 'bilingual'; // 'bilingual' | 'en-en' | 'classic'
  let enableDictionary = true;
  let defaultChatModelLabel = '3.8';
  let fastModelLabel = '3.5';

  try {
    if (isExtensionContextValid() && chrome.storage?.sync) {
      chrome.storage.sync.get(
        [
          'enabled',
          'doubleClickEnabled',
          'shiftSelectionEnabled',
          'translationMode',
          'enableDictionary',
          'model',
          'chatModel',
        ],
        (res) => {
          try {
            if (chrome.runtime?.lastError || !res) return;
          } catch {
            return;
          }
          enabled = res.enabled !== false;
          doubleClickEnabled = res.doubleClickEnabled !== false;
          shiftSelectionEnabled = res.shiftSelectionEnabled !== false;
          if (res.translationMode) defaultTranslationMode = normalizeMode(res.translationMode);
          enableDictionary = res.enableDictionary !== false;
          if (res.chatModel) defaultChatModelLabel = shortModelLabel(res.chatModel, '3.8');
          if (res.model) fastModelLabel = shortModelLabel(res.model, '3.5');
        }
      );

      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName && areaName !== 'sync') return;
        if (changes.enabled) enabled = changes.enabled.newValue !== false;
        if (changes.doubleClickEnabled) doubleClickEnabled = changes.doubleClickEnabled.newValue !== false;
        if (changes.shiftSelectionEnabled) shiftSelectionEnabled = changes.shiftSelectionEnabled.newValue !== false;
        if (changes.translationMode && changes.translationMode.newValue) {
          defaultTranslationMode = normalizeMode(changes.translationMode.newValue);
        }
        if (changes.enableDictionary) enableDictionary = changes.enableDictionary.newValue !== false;
        if (changes.chatModel && changes.chatModel.newValue) {
          defaultChatModelLabel = shortModelLabel(changes.chatModel.newValue, '3.8');
          updateModelSwitchUI();
        }
        if (changes.model && changes.model.newValue) {
          fastModelLabel = shortModelLabel(changes.model.newValue, '3.5');
          updateModelSwitchUI();
        }
      });
    }
  } catch {
    // Ignore storage init errors if extension context was invalidated
  }

  function normalizeMode(mode) {
    if (mode === 'en-en' || mode === 'classic' || mode === 'bilingual') return mode;
    return 'bilingual';
  }

  function shortModelLabel(modelId, fallback) {
    if (typeof modelId !== 'string') return fallback;
    const match = modelId.match(/(\d+\.\d+)/);
    if (match) return match[1];
    const parts = modelId.split('/');
    return parts[parts.length - 1].slice(0, 12) || fallback;
  }

  // --- Selection detection state ---
  let doubleClickSelectionActive = false;
  let doubleClickSelectionTimer = null;
  let lastTranslation = null;
  let shiftPressEligible = false;

  // --- Widget state ---
  let hostEl = null;
  let shadow = null;
  let ui = null;
  let isPinned = false;
  let isDocked = false;
  let dockWidth = DEFAULT_DOCK_WIDTH;
  let currentPoint = { x: 24, y: 24, topY: 24 };
  let activeAudio = null;

  let session = null; // { selectedText, context, pageTitle, mode, initialTranslation, isSingleWord }
  let chatHistory = []; // [{ role: 'user'|'assistant', content, modelKind?, modelLabel? }]
  let chatModelKind = 'deep'; // 'deep' (3.8-flash default) | 'fast' (3.5-flash-lite)
  let streamPort = null;
  let activeRequestId = null;
  let activeStreamUi = null; // { bubble, contentEl, metaEl, fullText, modelKind }
  let translationToken = 0;

  function eventInsideWidget(e) {
    if (!hostEl || !e) return false;
    if (typeof e.composedPath === 'function') {
      return e.composedPath().includes(hostEl);
    }
    return e.target === hostEl;
  }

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
    const sel = window.getSelection();
    return sel ? sel.toString().trim() : '';
  }

  function getSelectionPoint() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return { x: 20, y: 20, topY: 20 };
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    return { x: rect.left, y: rect.bottom, topY: rect.top };
  }

  function isSingleEnglishWord(text) {
    const clean = text.trim().replace(/^["'“”‘’(\[]+|["'“”‘’)\],.;:!?]+$/g, '');
    return /^[A-Za-z][A-Za-z'-]{0,39}$/.test(clean) && !/\s/.test(clean);
  }

  function cleanWordForLookup(text) {
    return text.trim().toLowerCase().replace(/^[^a-z]+|[^a-z'-]+$/g, '');
  }

  function normalizeWhitespace(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  function sliceContextWindow(fullText, selectedText, maxChars = 1200) {
    const full = normalizeWhitespace(fullText);
    const sel = normalizeWhitespace(selectedText);
    if (!full || full.length <= sel.length) return '';
    if (full.length <= maxChars) return full;

    const idx = full.indexOf(sel);
    if (idx === -1) return full.slice(0, maxChars);

    const pad = Math.max(80, Math.floor((maxChars - sel.length) / 2));
    let start = Math.max(0, idx - pad);
    let end = Math.min(full.length, idx + sel.length + pad);

    if (start > 0) {
      const spaceIdx = full.indexOf(' ', start);
      if (spaceIdx !== -1 && spaceIdx < idx) start = spaceIdx + 1;
    }
    if (end < full.length) {
      const spaceIdx = full.lastIndexOf(' ', end);
      if (spaceIdx > idx + sel.length) end = spaceIdx;
    }
    return full.slice(start, end).trim();
  }

  function getSurroundingContext(selectedText) {
    try {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return '';
      const range = sel.getRangeAt(0);
      const startEl =
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? range.startContainer
          : range.startContainer.parentElement;
      const endEl =
        range.endContainer.nodeType === Node.ELEMENT_NODE
          ? range.endContainer
          : range.endContainer.parentElement;
      if (!startEl) return '';

      // Special handling for PDF.js .textLayer (spans are siblings)
      const textLayer = startEl.closest('.textLayer');
      if (textLayer) {
        const spans = Array.from(textLayer.querySelectorAll('span'));
        const startSpan = startEl.closest('span') || startEl;
        const endSpan = (endEl && endEl.closest('span')) || startSpan;
        let i0 = spans.indexOf(startSpan);
        let i1 = spans.indexOf(endSpan);
        if (i0 !== -1) {
          if (i1 === -1) i1 = i0;
          const lo = Math.max(0, Math.min(i0, i1) - 10);
          const hi = Math.min(spans.length - 1, Math.max(i0, i1) + 10);
          const joined = spans
            .slice(lo, hi + 1)
            .map((s) => s.textContent || '')
            .join(' ');
          return sliceContextWindow(joined, selectedText, 1200);
        }
      }

      // Regular HTML webpage: climb to nearest block container with richer context
      const BLOCK_TAGS = new Set([
        'P', 'LI', 'BLOCKQUOTE', 'TD', 'TH', 'DD', 'FIGCAPTION',
        'ARTICLE', 'SECTION', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
      ]);
      const selNorm = normalizeWhitespace(selectedText);
      let node = startEl;
      let fallback = '';
      for (let depth = 0; depth < 6 && node && node !== document.body; depth += 1) {
        if (BLOCK_TAGS.has(node.tagName)) {
          const text = normalizeWhitespace(node.innerText || node.textContent || '');
          if (text.length > selNorm.length + 12) {
            if (text.length >= 120 || node.tagName === 'P' || node.tagName === 'LI' || node.tagName === 'BLOCKQUOTE') {
              return sliceContextWindow(text, selectedText, 1200);
            }
            if (!fallback) fallback = text;
          }
        }
        node = node.parentElement;
      }
      return fallback ? sliceContextWindow(fallback, selectedText, 1200) : '';
    } catch {
      return '';
    }
  }

  function triggerTranslateSelection(text, x, y, topY = y) {
    const now = Date.now();
    if (lastTranslation && lastTranslation.text === text && now - lastTranslation.time < 450) return;
    lastTranslation = { text, time: now };
    const context = getSurroundingContext(text);
    openWidget({ text, context, x, y, topY });
  }

  // --- Event listeners on host page ---
  document.addEventListener(
    'dblclick',
    (e) => {
      if (eventInsideWidget(e)) return;
      if (!enabled || !doubleClickEnabled) return;
      if (isIgnoredTarget(e.target) || isSelectionIgnored()) return;
      const text = getSelectedText();
      if (!text || text.length > MAX_SELECTION_CHARS) return;
      doubleClickSelectionActive = true;
      clearTimeout(doubleClickSelectionTimer);
      doubleClickSelectionTimer = setTimeout(() => {
        doubleClickSelectionActive = false;
      }, 1500);
      triggerTranslateSelection(text, e.clientX, e.clientY, e.clientY);
    },
    true
  );

  document.addEventListener(
    'mouseup',
    (e) => {
      if (eventInsideWidget(e)) return;
      if (isIgnoredTarget(e.target) || isSelectionIgnored()) return;
      const text = getSelectedText();
      if (!text || text.length > MAX_SELECTION_CHARS) return;

      if (enabled && doubleClickEnabled && (doubleClickSelectionActive || e.detail === 2)) {
        doubleClickSelectionActive = true;
        clearTimeout(doubleClickSelectionTimer);
        doubleClickSelectionTimer = setTimeout(() => {
          doubleClickSelectionActive = false;
        }, 1500);
        triggerTranslateSelection(text, e.clientX, e.clientY, e.clientY);
        return;
      }

      if (enabled && shiftSelectionEnabled && e.shiftKey) {
        triggerTranslateSelection(text, e.clientX, e.clientY, e.clientY);
      }
    },
    true
  );

  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && hostEl) {
        closeWidget();
        return;
      }
      if (eventInsideWidget(e)) return;
      if (e.key === 'Shift') {
        if (!e.repeat) shiftPressEligible = true;
        return;
      }
      if (shiftPressEligible) shiftPressEligible = false;
    },
    true
  );

  document.addEventListener(
    'keyup',
    (e) => {
      if (eventInsideWidget(e)) return;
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
      triggerTranslateSelection(text, point.x, point.y, point.topY);
    },
    true
  );

  // Dismiss unpinned, undocked popup with no chat on outside click
  document.addEventListener(
    'mousedown',
    (e) => {
      if (!hostEl) return;
      if (eventInsideWidget(e)) return;
      if (isPinned || isDocked || chatHistory.length > 0 || activeRequestId) return;
      closeWidget();
    },
    true
  );

  window.addEventListener('resize', () => {
    if (hostEl && ui && !isDocked) {
      clampCardIntoViewport();
    }
  });

  // --- Small DOM / SVG helpers (strictly NO innerHTML with untrusted data) ---
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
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
    pin: () =>
      svgIcon([
        { d: 'M12 17v5' },
        { d: 'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 1 1 0 0 0 1-1V4a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1 1 1 0 0 1 1 1z' },
      ]),
    dock: () =>
      svgIcon([
        { tag: 'rect', x: '3', y: '3', width: '18', height: '18', rx: '2' },
        { d: 'M15 3v18' },
      ]),
    copy: () =>
      svgIcon([
        { tag: 'rect', x: '9', y: '9', width: '13', height: '13', rx: '2' },
        { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' },
      ]),
    check: () => svgIcon([{ d: 'M20 6 9 17l-5-5' }]),
    close: () => svgIcon([{ d: 'M18 6 6 18' }, { d: 'm6 6 12 12' }]),
    send: () => svgIcon([{ d: 'm5 12 7-7 7 7' }, { d: 'M12 19V5' }]),
    stop: () => svgIcon([{ tag: 'rect', x: '6', y: '6', width: '12', height: '12', rx: '2', fill: 'currentColor' }]),
    speaker: () =>
      svgIcon([
        { d: 'M11 5 6 9H2v6h4l5 4V5z' },
        { d: 'M15.54 8.46a5 5 0 0 1 0 7.07' },
        { d: 'M19.07 4.93a10 10 0 0 1 0 14.14' },
      ]),
    history: () =>
      svgIcon([
        { tag: 'circle', cx: '12', cy: '12', r: '9' },
        { d: 'M12 7v5l3 2' },
      ]),
  };

  function clearChildren(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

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

  // --- Safe DOM Formatter for Translation with styled inline learning notes ---
  function renderFormattedTranslation(container, text) {
    const fmt = globalThis.__AI_TRANSLATE_FORMAT__;
    if (fmt?.renderFormattedTranslation) {
      fmt.renderFormattedTranslation(container, text);
      return;
    }
    clearChildren(container);
    container.appendChild(document.createTextNode(String(text || '')));
  }

  // --- Safe DOM Clickable Original Excerpt ---
  function renderClickableOriginal(container, text, onWordClick) {
    clearChildren(container);
    const header = el('div', 'original-label');
    header.appendChild(el('span', '', 'Original'));
    header.appendChild(el('span', 'original-hint', 'Click any word to ask'));
    container.appendChild(header);

    const textWrap = el('div');
    const re = /([A-Za-z][A-Za-z'-]*)/g;
    let lastIndex = 0;
    let match;
    while ((match = re.exec(text)) !== null) {
      if (match.index > lastIndex) {
        textWrap.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const word = match[1];
      if (word.length >= 2) {
        const token = el('span', 'word-token', word);
        token.title = `Hỏi sâu về "${word}" trong ngữ cảnh này`;
        token.addEventListener('click', (e) => {
          e.stopPropagation();
          onWordClick(word);
        });
        textWrap.appendChild(token);
      } else {
        textWrap.appendChild(document.createTextNode(word));
      }
      lastIndex = re.lastIndex;
    }
    if (lastIndex < text.length) {
      textWrap.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
    container.appendChild(textWrap);
  }

  // --- Safe Lightweight Markdown Renderer (DOM-only, zero innerHTML) ---
  function renderMarkdown(container, mdText, showCursor = false) {
    const fmt = globalThis.__AI_TRANSLATE_FORMAT__;
    if (fmt?.renderMarkdown) {
      fmt.renderMarkdown(container, mdText, showCursor);
      return;
    }
    clearChildren(container);
    const p = el('p', '', String(mdText || ''));
    if (showCursor) {
      p.appendChild(el('span', 'stream-cursor'));
    }
    container.appendChild(p);
  }

  // --- Widget Construction & Layout ---
  function ensureWidgetMounted() {
    if (hostEl && shadow && ui) return;

    hostEl = document.createElement('div');
    hostEl.id = HOST_ID;
    hostEl.setAttribute('data-ai-translate-ignore', '1');
    shadow = hostEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = globalThis.__AI_TRANSLATE_WIDGET_CSS__ || '';
    shadow.appendChild(style);

    const card = el('div', 'card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'AI Human Translator');

    // Resize handle (docked mode only)
    const resizeHandle = el('div', 'resize-handle');
    card.appendChild(resizeHandle);

    // Header
    const header = el('div', 'header');
    const headerLeft = el('div', 'header-left');
    headerLeft.appendChild(el('span', 'brand-dot'));

    const modePills = el('div', 'mode-pills');
    const modeButtons = {};
    const MODES = [
      { id: 'bilingual', label: 'Song ngữ', title: 'Dịch Việt + giải thích Anh–Anh kiểu Oxford' },
      { id: 'en-en', label: 'Anh–Anh', title: 'Giải nghĩa thuần tiếng Anh dễ hiểu' },
      { id: 'classic', label: 'Việt', title: 'Dịch & ghi chú tiếng Việt gọn' },
    ];
    for (const m of MODES) {
      const btn = el('button', 'mode-pill', m.label);
      btn.type = 'button';
      btn.title = m.title;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        switchTranslationMode(m.id);
      });
      modeButtons[m.id] = btn;
      modePills.appendChild(btn);
    }
    headerLeft.appendChild(modePills);

    const headerActions = el('div', 'header-actions');

    const pinBtn = el('button', 'icon-btn');
    pinBtn.type = 'button';
    pinBtn.title = 'Ghim cửa sổ (click ra ngoài không đóng)';
    pinBtn.appendChild(ICONS.pin());
    pinBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setPinned(!isPinned);
    });

    const dockBtn = el('button', 'icon-btn');
    dockBtn.type = 'button';
    dockBtn.title = 'Gắn vào cạnh phải màn hình';
    dockBtn.appendChild(ICONS.dock());
    dockBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setDocked(!isDocked);
    });

    const copyBtn = el('button', 'icon-btn');
    copyBtn.type = 'button';
    copyBtn.title = 'Copy bản dịch';
    copyBtn.appendChild(ICONS.copy());
    copyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!session?.initialTranslation) return;
      copyText(session.initialTranslation, copyBtn);
    });

    const historyBtn = el('button', 'icon-btn');
    historyBtn.type = 'button';
    historyBtn.title = 'Xem lịch sử dịch & chat';
    historyBtn.appendChild(ICONS.history());
    historyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      safeSendMessage({ type: 'OPEN_HISTORY', entryId: session?.historyId || '' });
    });

    const closeBtn = el('button', 'icon-btn');
    closeBtn.type = 'button';
    closeBtn.title = 'Đóng (Esc)';
    closeBtn.appendChild(ICONS.close());
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeWidget();
    });

    headerActions.appendChild(pinBtn);
    headerActions.appendChild(dockBtn);
    headerActions.appendChild(copyBtn);
    headerActions.appendChild(historyBtn);
    headerActions.appendChild(closeBtn);
    header.appendChild(headerLeft);
    header.appendChild(headerActions);
    card.appendChild(header);

    // Main scrollable body
    const bodyScroll = el('div', 'body-scroll');
    const wordBar = el('div', 'word-bar hidden');
    const translationBody = el('div', 'translation-body');
    const transMetaBar = el('div', 'trans-meta-bar hidden');
    const retranslateBtn = el('button', 'retranslate-btn');
    retranslateBtn.type = 'button';
    retranslateBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!session) return;
      session.translateModelKind = session.translateModelKind === 'deep' ? 'fast' : 'deep';
      requestTranslation(session.mode, false);
    });
    transMetaBar.appendChild(retranslateBtn);

    const originalBox = el('div', 'original-box hidden');
    const chipsRow = el('div', 'chips-row');
    const chatSection = el('div', 'chat-section hidden');

    bodyScroll.appendChild(wordBar);
    bodyScroll.appendChild(translationBody);
    bodyScroll.appendChild(transMetaBar);
    bodyScroll.appendChild(originalBox);
    bodyScroll.appendChild(chipsRow);
    bodyScroll.appendChild(chatSection);
    card.appendChild(bodyScroll);

    // Composer footer
    const composer = el('div', 'composer');
    const composerBox = el('div', 'composer-box');
    const composerInput = el('textarea', 'composer-input');
    composerInput.rows = 1;
    composerInput.placeholder = 'Hỏi thêm về từ, sắc thái, ngữ pháp…';

    const sendBtn = el('button', 'send-btn');
    sendBtn.type = 'button';
    sendBtn.title = 'Gửi (Enter)';
    sendBtn.appendChild(ICONS.send());

    composerBox.appendChild(composerInput);
    composerBox.appendChild(sendBtn);

    const composerFooter = el('div', 'composer-footer');
    const modelSwitch = el('button', 'model-switch is-deep');
    modelSwitch.type = 'button';
    modelSwitch.title = 'Chuyển nhanh model chat: Sâu (3.8-flash) ↔ Nhanh (3.5-flash-lite)';
    modelSwitch.addEventListener('click', () => {
      chatModelKind = chatModelKind === 'deep' ? 'fast' : 'deep';
      updateModelSwitchUI();
    });

    const footerRight = el('div', 'footer-right');
    const clearChatBtn = el('button', 'clear-chat-btn hidden', 'Xoá chat');
    clearChatBtn.type = 'button';
    clearChatBtn.addEventListener('click', () => {
      abortActiveStream();
      chatHistory = [];
      clearChildren(chatSection);
      chatSection.classList.add('hidden');
      clearChatBtn.classList.add('hidden');
      card.classList.remove('has-chat');
      if (session?.historyId) {
        safeSendMessage({
          type: 'HISTORY_PATCH',
          id: session.historyId,
          patch: { messages: [], touchUpdatedAt: false },
        });
      }
    });
    const kbdHint = el('span', 'kbd-hint', 'Enter gửi · Shift+Enter xuống dòng');
    footerRight.appendChild(clearChatBtn);
    footerRight.appendChild(kbdHint);

    composerFooter.appendChild(modelSwitch);
    composerFooter.appendChild(footerRight);

    composer.appendChild(composerBox);
    composer.appendChild(composerFooter);
    card.appendChild(composer);

    // Isolate typing from host site shortcuts (GitHub, YouTube, PDF viewer)
    for (const evtName of ['keydown', 'keyup', 'keypress']) {
      composerInput.addEventListener(evtName, (e) => {
        if (evtName === 'keydown' && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeWidget();
          return;
        }
        if (evtName === 'keydown' && e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          submitComposer();
          return;
        }
        e.stopPropagation();
      });
    }

    composerInput.addEventListener('input', () => {
      composerInput.style.height = 'auto';
      composerInput.style.height = `${Math.min(100, composerInput.scrollHeight)}px`;
    });

    sendBtn.addEventListener('click', () => {
      if (activeRequestId) {
        abortActiveStream();
      } else {
        submitComposer();
      }
    });

    // Enable dragging in floating mode
    enableDrag(header, card);
    // Enable resizing in docked mode
    enableDockResize(resizeHandle, card);

    shadow.appendChild(card);
    (document.body || document.documentElement).appendChild(hostEl);

    ui = {
      card,
      header,
      modeButtons,
      pinBtn,
      dockBtn,
      copyBtn,
      wordBar,
      translationBody,
      transMetaBar,
      retranslateBtn,
      originalBox,
      chipsRow,
      chatSection,
      composerInput,
      sendBtn,
      modelSwitch,
      clearChatBtn,
      bodyScroll,
    };

    updateModelSwitchUI();
    syncHeaderStates();
  }

  function enableDrag(header, card) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;

    header.addEventListener('pointerdown', (e) => {
      if (isDocked) return;
      if (e.target.closest('button, a')) return;
      dragging = true;
      header.classList.add('is-dragging');
      const rect = card.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      origLeft = rect.left;
      origTop = rect.top;
      header.setPointerCapture(e.pointerId);
    });

    header.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const maxLeft = Math.max(8, window.innerWidth - card.offsetWidth - 8);
      const maxTop = Math.max(8, window.innerHeight - 60);
      const left = Math.min(Math.max(8, origLeft + dx), maxLeft);
      const top = Math.min(Math.max(8, origTop + dy), maxTop);
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
      setPinned(true); // Dragging implies the user wants to keep it around
    });

    const stopDrag = () => {
      if (!dragging) return;
      dragging = false;
      header.classList.remove('is-dragging');
    };
    header.addEventListener('pointerup', stopDrag);
    header.addEventListener('pointercancel', stopDrag);
  }

  function enableDockResize(handle, card) {
    let resizing = false;
    handle.addEventListener('pointerdown', (e) => {
      if (!isDocked) return;
      e.preventDefault();
      resizing = true;
      handle.classList.add('is-resizing');
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (!resizing) return;
      const nextWidth = Math.max(
        MIN_DOCK_WIDTH,
        Math.min(MAX_DOCK_WIDTH, window.innerWidth - e.clientX - 12)
      );
      dockWidth = nextWidth;
      card.style.width = `${dockWidth}px`;
    });
    const stopResize = () => {
      if (!resizing) return;
      resizing = false;
      handle.classList.remove('is-resizing');
    };
    handle.addEventListener('pointerup', stopResize);
    handle.addEventListener('pointercancel', stopResize);
  }

  function copyText(text, btn) {
    const showCopied = () => {
      const prevTitle = btn.title;
      if (btn.classList.contains('icon-btn')) {
        clearChildren(btn);
        btn.appendChild(ICONS.check());
      } else {
        btn.textContent = 'Đã copy';
      }
      setTimeout(() => {
        if (!hostEl) return;
        btn.title = prevTitle;
        if (btn.classList.contains('icon-btn')) {
          clearChildren(btn);
          btn.appendChild(ICONS.copy());
        } else {
          btn.textContent = 'Copy';
        }
      }, 1200);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(showCopied).catch(() => {});
    }
  }

  function setPinned(val) {
    isPinned = Boolean(val);
    syncHeaderStates();
  }

  function setDocked(val) {
    isDocked = Boolean(val);
    if (ui) {
      ui.card.classList.toggle('is-docked', isDocked);
      if (isDocked) {
        ui.card.style.width = `${dockWidth}px`;
        setPinned(true);
      } else {
        ui.card.style.width = '';
        positionFloatingCard(currentPoint.x, currentPoint.y, currentPoint.topY);
      }
    }
    syncHeaderStates();
  }

  function syncHeaderStates() {
    if (!ui) return;
    ui.card.classList.toggle('is-pinned', isPinned);
    ui.pinBtn.classList.toggle('is-active', isPinned);
    ui.dockBtn.classList.toggle('is-active', isDocked);
    const activeMode = session?.mode || defaultTranslationMode;
    for (const [id, btn] of Object.entries(ui.modeButtons)) {
      btn.classList.toggle('is-active', id === activeMode);
    }
  }

  function updateModelSwitchUI() {
    if (!ui) return;
    const isDeep = chatModelKind === 'deep';
    ui.modelSwitch.classList.toggle('is-deep', isDeep);
    ui.modelSwitch.textContent = isDeep
      ? `Sâu · ${defaultChatModelLabel}`
      : `Nhanh · ${fastModelLabel}`;
  }

  function setSendBtnStreaming(streaming) {
    if (!ui) return;
    clearChildren(ui.sendBtn);
    ui.sendBtn.classList.toggle('is-stop', streaming);
    ui.sendBtn.title = streaming ? 'Dừng' : 'Gửi (Enter)';
    ui.sendBtn.appendChild(streaming ? ICONS.stop() : ICONS.send());
  }

  function positionFloatingCard(x, y, topY = y) {
    if (!ui || isDocked) return;
    const card = ui.card;
    const cardWidth = card.offsetWidth || Math.min(460, Math.max(window.innerWidth - 20, 0));
    const cardHeight = card.offsetHeight || 0;
    const margin = 10;

    const maxLeft = Math.max(margin, window.innerWidth - cardWidth - margin);
    const left = Math.min(Math.max(x + 8, margin), maxLeft);

    let top = y + 12;
    if (top + cardHeight > window.innerHeight - margin) {
      const aboveTop = topY - cardHeight - 12;
      if (aboveTop >= margin) {
        top = aboveTop;
      } else {
        top = Math.max(margin, window.innerHeight - cardHeight - margin);
      }
    }

    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }

  function clampCardIntoViewport() {
    if (!ui || isDocked) return;
    const rect = ui.card.getBoundingClientRect();
    const margin = 10;
    const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
    const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
    ui.card.style.left = `${Math.min(Math.max(rect.left, margin), maxLeft)}px`;
    ui.card.style.top = `${Math.min(Math.max(rect.top, margin), maxTop)}px`;
  }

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

  function closeWidget() {
    abortActiveStream();
    stopAudio();
    if (streamPort) {
      try {
        streamPort.disconnect();
      } catch {
        // Ignore
      }
      streamPort = null;
    }
    if (hostEl) {
      hostEl.remove();
      hostEl = null;
      shadow = null;
      ui = null;
    }
    session = null;
    chatHistory = [];
    isPinned = false;
    isDocked = false;
  }

  function extractPageSourceInfo() {
    let viewerBase = '';
    if (isExtensionContextValid()) {
      try {
        viewerBase = chrome.runtime.getURL('pdf-viewer.html');
      } catch {
        viewerBase = '';
      }
    }
    const isPdfViewerPage =
      (viewerBase && window.location.href.startsWith(viewerBase)) ||
      ((window.location.protocol === 'chrome-extension:' || window.location.protocol === 'moz-extension:') &&
        window.location.pathname.endsWith('/pdf-viewer.html'));

    if (isPdfViewerPage) {
      const fileParam = new URLSearchParams(window.location.search).get('file') || '';
      let cleanUrl = '';
      try {
        const u = new URL(fileParam);
        if (u.protocol === 'http:' || u.protocol === 'https:') {
          cleanUrl = u.toString();
        }
      } catch {
        cleanUrl = '';
      }
      const rawTitle = (document.title || '').replace(/\s*—\s*AI Translator PDF Viewer$/i, '').trim();
      return {
        sourceType: 'pdf',
        pageUrl: cleanUrl,
        pageTitle: rawTitle || 'PDF Document',
      };
    }

    const href = window.location.href || '';
    return {
      sourceType: 'web',
      pageUrl: /^https?:\/\//i.test(href) ? href : '',
      pageTitle: document.title || '',
    };
  }

  function persistHistoryUpsert(targetSession = session, targetMessages = chatHistory) {
    if (!targetSession || !targetSession.selectedText) return;
    if (!targetSession.historyId) {
      targetSession.historyId = `h-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
    const messagesCopy = Array.isArray(targetMessages) ? [...targetMessages] : [];
    safeSendMessage(
      {
        type: 'HISTORY_UPSERT',
        entry: {
          id: targetSession.historyId,
          selectedText: targetSession.selectedText,
          context: targetSession.context,
          translation: targetSession.initialTranslation,
          mode: targetSession.mode,
          targetLang: targetSession.targetLang,
          model: targetSession.model,
          pageTitle: targetSession.pageTitle,
          pageUrl: targetSession.pageUrl,
          sourceType: targetSession.sourceType,
          isSingleWord: targetSession.isSingleWord,
          dictionary: targetSession.dictionary,
          messages: messagesCopy,
        },
      },
      (res, err) => {
        if (err || !res?.ok || !res.entry?.id) return;
        targetSession.historyId = res.entry.id;
      }
    );
  }

  function persistChatToHistory(targetSession = session, targetMessages = chatHistory) {
    if (!targetSession) return;
    const messagesCopy = Array.isArray(targetMessages) ? [...targetMessages] : [];
    if (!targetSession.historyId) {
      persistHistoryUpsert(targetSession, messagesCopy);
      return;
    }
    safeSendMessage(
      {
        type: 'HISTORY_PATCH',
        id: targetSession.historyId,
        patch: { messages: messagesCopy, touchUpdatedAt: true },
      },
      (res, err) => {
        if (err) return;
        if (res && res.notFound) {
          persistHistoryUpsert(targetSession, messagesCopy);
        }
      }
    );
  }

  // --- Opening & Loading Translation + Dictionary ---
  function openWidget({ text, context, x, y, topY = y }) {
    abortActiveStream();
    stopAudio();

    currentPoint = { x, y, topY };
    chatHistory = [];
    chatModelKind = 'deep';

    const wasDocked = isDocked;
    if (!wasDocked) {
      isPinned = false;
    }

    ensureWidgetMounted();
    updateModelSwitchUI();

    const singleWord = isSingleEnglishWord(text);
    const sourceInfo = extractPageSourceInfo();
    session = {
      historyId: null,
      selectedText: text,
      context: context || '',
      pageTitle: sourceInfo.pageTitle,
      pageUrl: sourceInfo.pageUrl,
      sourceType: sourceInfo.sourceType,
      mode: defaultTranslationMode,
      translateModelKind: 'fast',
      targetLang: '',
      model: '',
      initialTranslation: '',
      isSingleWord: singleWord,
      dictionary: null,
    };

    // Reset UI sections
    ui.card.classList.remove('has-chat');
    clearChildren(ui.chatSection);
    ui.chatSection.classList.add('hidden');
    ui.clearChatBtn.classList.add('hidden');
    ui.composerInput.value = '';
    ui.composerInput.style.height = 'auto';
    syncHeaderStates();

    // Render original excerpt with clickable words (for phrases/sentences)
    if (singleWord) {
      ui.originalBox.classList.add('hidden');
      renderWordBarPlaceholder(text);
    } else {
      ui.wordBar.classList.add('hidden');
      ui.originalBox.classList.remove('hidden');
      renderClickableOriginal(ui.originalBox, text, (word) => {
        sendChatQuestion(
          `Từ "${word}" trong đoạn này có nghĩa là gì và mang sắc thái thế nào? Ngoài ra nó còn những nghĩa nào khác và hay dùng trong hoàn cảnh nào?`
        );
      });
    }

    renderQuickChips(singleWord);

    if (!wasDocked) {
      positionFloatingCard(x, y, topY);
    }

    requestTranslation(session.mode, !wasDocked);

    // Parallel free English–English dictionary lookup for single words
    if (singleWord && enableDictionary) {
      lookupDictionaryForWord(text);
    }
  }

  function renderQuickChips(singleWord) {
    clearChildren(ui.chipsRow);
    const chips = singleWord
      ? [
          {
            label: 'Nghĩa khác & ngữ cảnh',
            prompt: `Ngoài nghĩa trong câu này, từ "${session.selectedText}" còn những nghĩa nào khác và hay dùng trong hoàn cảnh nào? Cho ví dụ ngắn dễ nhớ.`,
          },
          {
            label: 'Collocations hay gặp',
            prompt: `Những collocations hoặc cụm từ đời thường nào hay đi với "${session.selectedText}"? Cho mình vài ví dụ tự nhiên.`,
          },
          {
            label: 'So sánh từ gần nghĩa',
            prompt: `So sánh sắc thái của "${session.selectedText}" với 2–3 từ gần nghĩa hay nhầm trong tiếng Anh.`,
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
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sendChatQuestion(chip.prompt);
      });
      ui.chipsRow.appendChild(btn);
    }
  }

  function renderWordBarPlaceholder(rawWord) {
    const clean = cleanWordForLookup(rawWord);
    clearChildren(ui.wordBar);
    const top = el('div', 'word-bar-top');
    top.appendChild(el('span', 'word-head', clean || rawWord));

    const speakBtn = el('button', 'audio-btn');
    speakBtn.type = 'button';
    speakBtn.title = 'Nghe phát âm';
    speakBtn.appendChild(ICONS.speaker());
    speakBtn.appendChild(el('span', '', 'Nghe'));
    speakBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      playPronunciation(clean || rawWord, '', speakBtn);
    });
    top.appendChild(speakBtn);

    const oxfordLink = el('a', 'oxford-link', 'Oxford ↗');
    oxfordLink.href = `https://www.oxfordlearnersdictionaries.com/definition/english/${encodeURIComponent(clean)}`;
    oxfordLink.target = '_blank';
    oxfordLink.rel = 'noopener noreferrer';
    oxfordLink.title = 'Mở trên Oxford Learner\'s Dictionary';
    top.appendChild(oxfordLink);

    ui.wordBar.appendChild(top);
    ui.wordBar.classList.remove('hidden');
  }

  function lookupDictionaryForWord(rawWord) {
    const myToken = translationToken;
    const targetSession = session;
    const clean = cleanWordForLookup(rawWord);
    if (!clean) return;
    safeSendMessage({ type: 'LOOKUP_DICT', word: clean }, (res, err) => {
      if (err || !ui || !session) return;
      if (translationToken !== myToken || session !== targetSession) return;
      if (!res || !res.ok || !res.entry) return;
      targetSession.dictionary = {
        word: res.entry.word,
        phonetic: res.entry.phonetic || '',
        audioUrl: res.entry.audioUrl || '',
      };
      if (targetSession.historyId) {
        safeSendMessage({
          type: 'HISTORY_PATCH',
          id: targetSession.historyId,
          patch: { dictionary: targetSession.dictionary, touchUpdatedAt: false },
        });
      }
      renderDictionaryEntry(res.entry);
    });
  }

  function renderDictionaryEntry(entry) {
    clearChildren(ui.wordBar);
    const top = el('div', 'word-bar-top');
    top.appendChild(el('span', 'word-head', entry.word));
    if (entry.phonetic) {
      top.appendChild(el('span', 'ipa-pill', entry.phonetic));
    }

    const audioBtn = el('button', 'audio-btn');
    audioBtn.type = 'button';
    audioBtn.title = 'Nghe phát âm';
    audioBtn.appendChild(ICONS.speaker());
    audioBtn.appendChild(el('span', '', 'Nghe'));
    audioBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      playPronunciation(entry.word, entry.audioUrl, audioBtn);
    });
    top.appendChild(audioBtn);

    const oxfordLink = el('a', 'oxford-link', 'Oxford ↗');
    oxfordLink.href = `https://www.oxfordlearnersdictionaries.com/definition/english/${encodeURIComponent(entry.word)}`;
    oxfordLink.target = '_blank';
    oxfordLink.rel = 'noopener noreferrer';
    oxfordLink.title = 'Mở trên Oxford Learner\'s Dictionary';
    top.appendChild(oxfordLink);

    ui.wordBar.appendChild(top);

    if (Array.isArray(entry.meanings) && entry.meanings.length > 0) {
      const toggle = el('button', 'dict-toggle', 'En–En Dictionary ▸');
      toggle.type = 'button';
      const panel = el('div', 'dict-panel hidden');

      for (const m of entry.meanings) {
        const group = el('div', 'dict-group');
        if (m.partOfSpeech) {
          group.appendChild(el('span', 'dict-pos', m.partOfSpeech));
        }
        const ul = el('ul', 'dict-list');
        for (const d of m.definitions || []) {
          const li = el('li');
          li.appendChild(document.createTextNode(d.definition));
          if (d.example) {
            li.appendChild(el('span', 'dict-example', `"${d.example}"`));
          }
          if (d.synonyms && d.synonyms.length) {
            li.appendChild(el('span', 'dict-syns', `Similar: ${d.synonyms.join(', ')}`));
          }
          ul.appendChild(li);
        }
        group.appendChild(ul);
        panel.appendChild(group);
      }

      toggle.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = !panel.classList.contains('hidden');
        panel.classList.toggle('hidden', isOpen);
        toggle.textContent = isOpen ? 'En–En Dictionary ▸' : 'En–En Dictionary ▾';
        if (!isDocked) clampCardIntoViewport();
      });

      ui.wordBar.appendChild(toggle);
      ui.wordBar.appendChild(panel);
    }

    ui.wordBar.classList.remove('hidden');
    if (!isDocked) positionFloatingCard(currentPoint.x, currentPoint.y, currentPoint.topY);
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
    safeSendMessage({ type: 'FETCH_AUDIO', url: audioUrl }, (res, err) => {
      if (err || !res?.ok || !res.dataUrl) {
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

  function updateRetranslateBar(response) {
    if (!ui || !session) return;
    const fastId = response?.model || '';
    const deepId = response?.chatModel || '';
    const hasDistinctModels =
      Boolean(fastId && deepId && fastId !== deepId) ||
      fastModelLabel !== defaultChatModelLabel;

    let thinkTag = '';
    if (response?.reasoningUnsupported) {
      thinkTag = 'no-think';
    } else if (response?.reasoningTokens > 0) {
      thinkTag = `think: ${response.reasoningTokens}t`;
    } else if (response?.hasReasoningField) {
      thinkTag = 'think';
    }

    if (!hasDistinctModels && !thinkTag) {
      ui.transMetaBar.classList.add('hidden');
      return;
    }

    const isDeep = session.translateModelKind === 'deep';
    ui.retranslateBtn.classList.toggle('is-deep', isDeep);
    ui.retranslateBtn.disabled = !hasDistinctModels;

    if (hasDistinctModels) {
      if (isDeep) {
        ui.retranslateBtn.textContent = `✦ Đã dịch sâu (${defaultChatModelLabel}${thinkTag ? `, ${thinkTag}` : ''}) · Về bản nhanh`;
        ui.retranslateBtn.title = `Quay lại dịch nhanh bằng ${fastModelLabel}`;
      } else {
        ui.retranslateBtn.textContent = `⚡ ${fastModelLabel}${thinkTag ? ` (${thinkTag})` : ''} · Dịch sâu hơn (${defaultChatModelLabel})`;
        ui.retranslateBtn.title = response?.reasoningUnsupported
          ? `Model/endpoint không hỗ trợ reasoning_effort, đã tự động tắt. Bấm để dịch bằng ${defaultChatModelLabel}.`
          : `Dịch lại thoát ý hơn bằng ${defaultChatModelLabel}`;
      }
    } else {
      ui.retranslateBtn.textContent = `⚡ ${fastModelLabel} (${thinkTag})`;
      ui.retranslateBtn.title = response?.reasoningUnsupported
        ? 'Model/endpoint không hỗ trợ reasoning_effort, đã tự động tắt.'
        : 'Trạng thái thinking khi dịch';
    }

    ui.transMetaBar.classList.remove('hidden');
  }

  function switchTranslationMode(mode) {
    if (!session || session.mode === mode) return;
    session.mode = mode;
    syncHeaderStates();
    requestTranslation(mode, false);
  }

  function requestTranslation(mode, reposition) {
    if (!session || !ui) return;
    const myToken = ++translationToken;

    clearChildren(ui.translationBody);
    ui.transMetaBar.classList.add('hidden');
    const label =
      session.translateModelKind === 'deep'
        ? `Đang dịch sâu (${defaultChatModelLabel})…`
        : mode === 'en-en'
          ? 'Đang tra nghĩa Anh–Anh…'
          : 'Đang dịch…';
    ui.translationBody.appendChild(createPulseLoading(label));
    if (reposition && !isDocked) {
      positionFloatingCard(currentPoint.x, currentPoint.y, currentPoint.topY);
    }

    safeSendMessage(
      {
        type: 'TRANSLATE',
        text: session.selectedText,
        context: session.context,
        modeOverride: mode,
        modelKind: session.translateModelKind,
      },
      (response, err) => {
        if (!ui || !session || translationToken !== myToken) return;
        clearChildren(ui.translationBody);

        if (err) {
          const msg =
            !isExtensionContextValid() || /invalidated/i.test(String(err?.message || ''))
              ? INVALIDATED_MSG
              : 'Lỗi kết nối extension — hãy tải lại trang (F5) rồi thử lại.';
          ui.translationBody.appendChild(el('div', 'error-box', msg));
        } else if (response && response.ok) {
          session.initialTranslation = response.translation;
          session.targetLang = response.targetLang || '';
          session.model = response.modelUsed || response.model || '';
          if (response.chatModel) {
            defaultChatModelLabel = shortModelLabel(response.chatModel, defaultChatModelLabel);
          }
          if (response.model) {
            fastModelLabel = shortModelLabel(response.model, fastModelLabel);
          }
          updateModelSwitchUI();
          updateRetranslateBar(response);
          renderFormattedTranslation(ui.translationBody, response.translation);
          persistHistoryUpsert(session, chatHistory);
        } else {
          ui.translationBody.appendChild(
            el('div', 'error-box', response?.error || 'Translation failed.')
          );
        }

        if (!isDocked) {
          if (reposition) {
            positionFloatingCard(currentPoint.x, currentPoint.y, currentPoint.topY);
          } else {
            clampCardIntoViewport();
          }
        }
      }
    );
  }

  // --- Multi-turn Streaming Study Chat ---
  function ensureStreamPort() {
    if (streamPort) return streamPort;
    if (!isExtensionContextValid()) return null;
    try {
      streamPort = chrome.runtime.connect({ name: 'ai-chat-stream' });
    } catch {
      streamPort = null;
      return null;
    }

    streamPort.onMessage.addListener((msg) => {
      if (!msg || !msg.requestId || msg.requestId !== activeRequestId || !activeStreamUi) return;

      if (msg.type === 'CHUNK') {
        const shouldAutoScroll = isNearBottom(ui?.bodyScroll);
        activeStreamUi.fullText += msg.delta || '';
        activeStreamUi.contentEl.classList.add('md');
        renderMarkdown(activeStreamUi.contentEl, activeStreamUi.fullText, true);
        if (shouldAutoScroll && ui?.bodyScroll) {
          ui.bodyScroll.scrollTop = ui.bodyScroll.scrollHeight;
        }
      } else if (msg.type === 'DONE') {
        const finalText = msg.fullText || activeStreamUi.fullText;
        const usedKind = activeStreamUi.modelKind;
        const usedLabel = shortModelLabel(
          msg.modelUsed,
          usedKind === 'deep' ? defaultChatModelLabel : fastModelLabel
        );
        activeStreamUi.contentEl.classList.add('md');
        renderMarkdown(activeStreamUi.contentEl, finalText, false);
        attachAssistantMeta(activeStreamUi.metaEl, finalText, usedKind, usedLabel);
        chatHistory.push({
          role: 'assistant',
          content: finalText,
          modelKind: usedKind,
          modelLabel: usedLabel,
          timestamp: Date.now(),
        });
        persistChatToHistory(session, chatHistory);
        finishStream();
      } else if (msg.type === 'ABORTED') {
        const partial = activeStreamUi.fullText.trim();
        if (partial) {
          renderMarkdown(activeStreamUi.contentEl, partial, false);
          activeStreamUi.metaEl.appendChild(el('span', '', 'Đã dừng'));
          chatHistory.push({ role: 'assistant', content: partial, timestamp: Date.now() });
          persistChatToHistory(session, chatHistory);
        } else {
          activeStreamUi.bubble.remove();
        }
        finishStream();
      } else if (msg.type === 'ERROR') {
        clearChildren(activeStreamUi.contentEl);
        activeStreamUi.contentEl.classList.remove('md');
        activeStreamUi.contentEl.appendChild(
          el('div', 'error-box', msg.error || 'Chat request failed.')
        );
        finishStream();
      }
    });

    streamPort.onDisconnect.addListener(() => {
      streamPort = null;
      if (activeRequestId) {
        finishStream();
      }
    });

    return streamPort;
  }

  function isNearBottom(scroller) {
    if (!scroller) return true;
    return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 90;
  }

  function finishStream() {
    activeRequestId = null;
    activeStreamUi = null;
    setSendBtnStreaming(false);
    if (!isDocked) clampCardIntoViewport();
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
        renderMarkdown(activeStreamUi.contentEl, partial, false);
        activeStreamUi.metaEl.appendChild(el('span', '', 'Đã dừng'));
      } else {
        activeStreamUi.bubble.remove();
      }
    }
    finishStream();
  }

  function attachAssistantMeta(metaEl, text, modelKind, modelLabel) {
    clearChildren(metaEl);
    const badge = el(
      'span',
      modelKind === 'deep' ? 'model-badge is-deep' : 'model-badge',
      modelKind === 'deep' ? `Sâu ${modelLabel}` : `Nhanh ${modelLabel}`
    );
    metaEl.appendChild(badge);
    const copy = el('button', 'msg-copy-btn', 'Copy');
    copy.type = 'button';
    copy.addEventListener('click', () => copyText(text, copy));
    metaEl.appendChild(copy);
  }

  function submitComposer() {
    if (!ui) return;
    const question = ui.composerInput.value.trim();
    if (!question) return;
    ui.composerInput.value = '';
    ui.composerInput.style.height = 'auto';
    sendChatQuestion(question);
  }

  function sendChatQuestion(question) {
    if (!ui || !session || !question.trim()) return;
    if (activeRequestId) abortActiveStream();

    // Auto-pin the moment the user begins a study conversation
    setPinned(true);
    ui.card.classList.add('has-chat');
    ui.chatSection.classList.remove('hidden');
    ui.clearChatBtn.classList.remove('hidden');

    // Append user bubble
    const userMsg = el('div', 'msg msg-user');
    userMsg.appendChild(el('div', 'msg-bubble', question));
    ui.chatSection.appendChild(userMsg);

    const historyToSend = [...chatHistory, { role: 'user', content: question }];
    chatHistory.push({ role: 'user', content: question, timestamp: Date.now() });
    persistChatToHistory(session, chatHistory);

    // Append streaming assistant bubble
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
    ui.chatSection.appendChild(assistantMsg);

    ui.bodyScroll.scrollTop = ui.bodyScroll.scrollHeight;
    if (!isDocked) clampCardIntoViewport();

    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    activeRequestId = requestId;
    activeStreamUi = {
      bubble: assistantMsg,
      contentEl,
      metaEl,
      fullText: '',
      modelKind: chatModelKind,
    };
    setSendBtnStreaming(true);

    const port = ensureStreamPort();
    if (!port) {
      clearChildren(contentEl);
      contentEl.appendChild(el('div', 'error-box', INVALIDATED_MSG));
      finishStream();
      return;
    }

    try {
      port.postMessage({
        type: 'CHAT_STREAM',
        requestId,
        modelKind: chatModelKind,
        session: {
          selectedText: session.selectedText,
          context: session.context,
          pageTitle: session.pageTitle,
          initialTranslation: session.initialTranslation,
        },
        history: historyToSend.map((m) => ({ role: m.role, content: m.content })),
      });
    } catch {
      clearChildren(contentEl);
      contentEl.appendChild(el('div', 'error-box', INVALIDATED_MSG));
      finishStream();
    }
  }
})();
