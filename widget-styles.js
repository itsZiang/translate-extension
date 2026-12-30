// widget-styles.js — isolated Shadow DOM styles for AI Human Translator.
// Kept self-contained so host webpage CSS can never distort the translation card or study chat.

globalThis.__AI_TRANSLATE_WIDGET_CSS__ = `
:host {
  all: initial;
  font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  color: #18181b;
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

*, *::before, *::after {
  box-sizing: border-box;
}

.hidden {
  display: none !important;
}

.card {
  position: fixed;
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  width: min(460px, calc(100vw - 20px));
  max-height: min(78vh, 660px);
  background: #ffffff;
  color: #18181b;
  border: 1px solid #e4e6eb;
  border-radius: 14px;
  box-shadow:
    0 18px 42px rgba(15, 23, 42, 0.16),
    0 4px 12px rgba(15, 23, 42, 0.08);
  overflow: hidden;
  text-align: left;
  animation: ai-tr-in 0.14s cubic-bezier(0.16, 1, 0.3, 1);
  transition: width 0.18s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.18s ease;
}

.card.has-chat {
  width: min(500px, calc(100vw - 20px));
}

.card.is-pinned {
  box-shadow:
    0 20px 48px rgba(15, 23, 42, 0.2),
    0 0 0 1px rgba(79, 70, 229, 0.2);
}

.card.is-docked {
  top: 12px !important;
  right: 12px !important;
  left: auto !important;
  bottom: 12px !important;
  height: calc(100vh - 24px);
  max-height: none;
  border-radius: 14px;
  box-shadow:
    -6px 0 32px rgba(15, 23, 42, 0.14),
    0 4px 16px rgba(15, 23, 42, 0.08);
}

.resize-handle {
  display: none;
  position: absolute;
  top: 0;
  left: -4px;
  bottom: 0;
  width: 8px;
  cursor: ew-resize;
  z-index: 10;
}

.resize-handle::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 3px;
  width: 2px;
  height: 36px;
  border-radius: 999px;
  background: transparent;
  transform: translateY(-50%);
  transition: background 0.15s ease;
}

.card.is-docked .resize-handle {
  display: block;
}

.card.is-docked .resize-handle:hover::after,
.card.is-docked .resize-handle.is-resizing::after {
  background: #4f46e5;
}

@keyframes ai-tr-in {
  from {
    opacity: 0;
    transform: translateY(-4px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

/* --- Header --- */
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px 7px 11px;
  background: #f8f9fb;
  border-bottom: 1px solid #eceef2;
  user-select: none;
  flex-shrink: 0;
}

.card:not(.is-docked) .header {
  cursor: grab;
}

.card:not(.is-docked) .header.is-dragging {
  cursor: grabbing;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.brand-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: linear-gradient(135deg, #4f46e5, #7c3aed);
  flex-shrink: 0;
}

.mode-pills {
  display: inline-flex;
  align-items: center;
  background: #eceef3;
  padding: 2px;
  border-radius: 8px;
  gap: 1px;
}

.mode-pill {
  appearance: none;
  border: none;
  background: transparent;
  color: #52525b;
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  padding: 3px 7px;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s ease, color 0.12s ease, box-shadow 0.12s ease;
}

.mode-pill:hover {
  color: #18181b;
}

.mode-pill.is-active {
  background: #ffffff;
  color: #3730a3;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.icon-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: #64748b;
  width: 26px;
  height: 26px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: 13px;
  line-height: 1;
  transition: background 0.12s ease, color 0.12s ease;
}

.icon-btn:hover {
  background: #e9ecf2;
  color: #18181b;
}

.icon-btn.is-active {
  background: #e0e7ff;
  color: #4338ca;
}

.icon-btn svg {
  width: 14px;
  height: 14px;
  display: block;
}

/* --- Main Scrollable Body --- */
.body-scroll {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 12px 14px 10px;
  overscroll-behavior: contain;
}

.body-scroll::-webkit-scrollbar {
  width: 6px;
}

.body-scroll::-webkit-scrollbar-thumb {
  background: #d4d7de;
  border-radius: 999px;
}

.body-scroll::-webkit-scrollbar-thumb:hover {
  background: #b6bcc8;
}

/* --- Single Word Dictionary Bar --- */
.word-bar {
  margin-bottom: 10px;
  padding-bottom: 9px;
  border-bottom: 1px dashed #e5e7eb;
}

.word-bar-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
}

.word-head {
  font-size: 16px;
  font-weight: 700;
  color: #111827;
  letter-spacing: -0.01em;
}

.ipa-pill {
  font-family: "SF Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  color: #475569;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  padding: 1px 6px;
  border-radius: 6px;
}

.audio-btn {
  appearance: none;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #334155;
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.audio-btn:hover {
  background: #eef2ff;
  border-color: #c7d2fe;
  color: #3730a3;
}

.audio-btn.is-playing {
  background: #4f46e5;
  border-color: #4f46e5;
  color: #ffffff;
}

.oxford-link {
  margin-left: auto;
  font-size: 11px;
  font-weight: 600;
  color: #4338ca;
  text-decoration: none;
  padding: 2px 7px;
  border-radius: 6px;
  background: #eef2ff;
  border: 1px solid #e0e7ff;
  transition: background 0.12s ease;
}

.oxford-link:hover {
  background: #e0e7ff;
}

.dict-toggle {
  appearance: none;
  border: none;
  background: transparent;
  color: #64748b;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
  padding: 5px 0 0;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.dict-toggle:hover {
  color: #3730a3;
}

.dict-panel {
  margin-top: 7px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #e5e7eb;
  font-size: 12.5px;
  line-height: 1.48;
  max-height: 170px;
  overflow-y: auto;
}

.dict-group + .dict-group {
  margin-top: 8px;
  padding-top: 7px;
  border-top: 1px solid #e5e7eb;
}

.dict-pos {
  display: inline-block;
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #4338ca;
  background: #e0e7ff;
  padding: 1px 5px;
  border-radius: 4px;
  margin-bottom: 4px;
}

.dict-list {
  margin: 0;
  padding-left: 16px;
}

.dict-list li {
  margin-bottom: 4px;
  color: #1f2937;
}

.dict-example {
  display: block;
  font-style: italic;
  color: #64748b;
  font-size: 12px;
  margin-top: 1px;
}

.dict-syns {
  display: block;
  font-size: 11.5px;
  color: #475569;
  margin-top: 1px;
}

/* --- Translation Body --- */
.translation-body {
  font-size: 14.5px;
  line-height: 1.62;
  color: #18181b;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.trans-meta-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  margin-top: 7px;
}

.retranslate-btn {
  appearance: none;
  border: 1px solid #e2e5ec;
  background: #f8fafc;
  color: #475569;
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  padding: 2px 8px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.retranslate-btn:hover {
  background: #eef2ff;
  border-color: #c7d2fe;
  color: #3730a3;
}

.retranslate-btn.is-deep {
  background: #f5f3ff;
  border-color: #ddd6fe;
  color: #5b21b6;
}

.loading-row {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #64748b;
  font-size: 13px;
  padding: 4px 0;
}

.pulse-dots {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.pulse-dots span {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #6366f1;
  animation: ai-dot 1.1s infinite ease-in-out;
}

.pulse-dots span:nth-child(2) {
  animation-delay: 0.16s;
}

.pulse-dots span:nth-child(3) {
  animation-delay: 0.32s;
}

@keyframes ai-dot {
  0%, 80%, 100% {
    opacity: 0.25;
    transform: scale(0.8);
  }
  40% {
    opacity: 1;
    transform: scale(1);
  }
}

.error-box {
  color: #b91c1c;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 13px;
  line-height: 1.45;
}

.note-inline {
  display: inline;
  background: #f3f4ff;
  border: 1px solid #e0e3ff;
  border-radius: 5px;
  padding: 0.5px 4px;
  margin: 0 1px;
  font-size: 13px;
  line-height: 1.5;
  color: #3f4656;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}

.note-term {
  font-weight: 600;
  color: #3730a3;
}

.note-sep {
  color: #94a3b8;
}

.note-gloss {
  color: #475569;
}

/* --- Clickable Original Excerpt --- */
.original-box {
  margin-top: 10px;
  padding: 7px 10px;
  border-radius: 8px;
  background: #f8f9fb;
  border: 1px solid #eceef2;
  font-size: 12.25px;
  line-height: 1.52;
  color: #52525b;
  max-height: 112px;
  overflow-y: auto;
  overflow-wrap: anywhere;
}

.original-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10.5px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #94a3b8;
  margin-bottom: 3px;
}

.original-hint {
  font-weight: 500;
  text-transform: none;
  letter-spacing: 0;
  color: #94a3b8;
}

.word-token {
  border-radius: 3px;
  padding: 0 1px;
  cursor: pointer;
  transition: background 0.1s ease, color 0.1s ease;
}

.word-token:hover {
  background: #e0e7ff;
  color: #312e81;
  text-decoration: underline;
  text-decoration-color: #818cf8;
  text-underline-offset: 2px;
}

/* --- Quick-Ask Chips --- */
.chips-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 10px;
}

.chip {
  appearance: none;
  border: 1px solid #e2e5ec;
  background: #ffffff;
  color: #3f3f46;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
  padding: 4px 9px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease, transform 0.08s ease;
}

.chip:hover {
  background: #eef2ff;
  border-color: #c7d2fe;
  color: #3730a3;
}

.chip:active {
  transform: scale(0.97);
}

/* --- Multi-turn Chat Thread --- */
.chat-section {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid #eceef2;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.msg {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.msg-user {
  align-items: flex-end;
}

.msg-user .msg-bubble {
  max-width: 88%;
  background: #eef2ff;
  color: #1e1b4b;
  border: 1px solid #dbe2ff;
  border-radius: 12px 12px 3px 12px;
  padding: 7px 11px;
  font-size: 13px;
  line-height: 1.48;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.msg-assistant {
  align-items: flex-start;
}

.msg-assistant .msg-bubble {
  width: 100%;
  background: #f9fafb;
  color: #1f2937;
  border: 1px solid #eaecf0;
  border-radius: 3px 12px 12px 12px;
  padding: 9px 12px;
  font-size: 13px;
  line-height: 1.56;
  overflow-wrap: anywhere;
}

.msg-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-left: 2px;
  font-size: 10.5px;
  color: #94a3b8;
}

.model-badge {
  font-weight: 600;
  padding: 1px 5px;
  border-radius: 4px;
  background: #f1f5f9;
  color: #475569;
}

.model-badge.is-deep {
  background: #ede9fe;
  color: #5b21b6;
}

.msg-copy-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: #94a3b8;
  font-family: inherit;
  font-size: 10.5px;
  padding: 1px 4px;
  border-radius: 4px;
  cursor: pointer;
}

.msg-copy-btn:hover {
  background: #f1f5f9;
  color: #334155;
}

/* --- Markdown inside assistant bubbles --- */
.md h3, .md h4 {
  margin: 10px 0 4px;
  font-size: 13px;
  font-weight: 700;
  color: #111827;
}

.md h3:first-child, .md h4:first-child {
  margin-top: 0;
}

.md p {
  margin: 0 0 6px;
}

.md p:last-child {
  margin-bottom: 0;
}

.md ul, .md ol {
  margin: 3px 0 7px;
  padding-left: 18px;
}

.md li {
  margin-bottom: 3px;
}

.md blockquote {
  margin: 5px 0 7px;
  padding: 5px 9px;
  border-left: 2.5px solid #818cf8;
  background: #f3f4ff;
  border-radius: 0 6px 6px 0;
  color: #334155;
  font-size: 12.5px;
}

.md code {
  font-family: "SF Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.8px;
  background: #eef2f6;
  color: #3730a3;
  padding: 1px 4px;
  border-radius: 4px;
}

.md hr {
  border: none;
  border-top: 1px solid #e5e7eb;
  margin: 8px 0;
}

.md strong {
  font-weight: 650;
  color: #111827;
}

.math-inline {
  font-family: inherit;
}

.math-inline sub,
.math-inline sup {
  font-size: 0.75em;
  line-height: 0;
  position: relative;
  vertical-align: baseline;
}

.math-inline sup {
  top: -0.45em;
}

.math-inline sub {
  bottom: -0.25em;
}

.stream-cursor {
  display: inline-block;
  width: 6px;
  height: 13px;
  margin-left: 2px;
  vertical-align: -2px;
  border-radius: 1px;
  background: #4f46e5;
  animation: ai-blink 0.8s steps(2, start) infinite;
}

@keyframes ai-blink {
  to { opacity: 0; }
}

/* --- Bottom Composer --- */
.composer {
  flex-shrink: 0;
  padding: 8px 10px 9px;
  background: #f8f9fb;
  border-top: 1px solid #eceef2;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.composer-box {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  background: #ffffff;
  border: 1px solid #d7dbe3;
  border-radius: 10px;
  padding: 5px 6px 5px 9px;
  transition: border-color 0.12s ease, box-shadow 0.12s ease;
}

.composer-box:focus-within {
  border-color: #6366f1;
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.12);
}

.composer-input {
  flex: 1 1 auto;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  color: #18181b;
  font-family: inherit;
  font-size: 13px;
  line-height: 1.4;
  max-height: 100px;
  min-height: 20px;
  padding: 2px 0;
  margin: 0;
}

.composer-input::placeholder {
  color: #94a3b8;
}

.send-btn {
  appearance: none;
  border: none;
  background: #4f46e5;
  color: #ffffff;
  width: 26px;
  height: 26px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  font-size: 13px;
  transition: background 0.12s ease, transform 0.08s ease;
}

.send-btn:hover {
  background: #4338ca;
}

.send-btn:active {
  transform: scale(0.95);
}

.send-btn.is-stop {
  background: #dc2626;
}

.send-btn.is-stop:hover {
  background: #b91c1c;
}

.composer-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.model-switch {
  appearance: none;
  border: 1px solid #e2e5ec;
  background: #ffffff;
  color: #475569;
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.model-switch:hover {
  border-color: #c7d2fe;
  color: #3730a3;
}

.model-switch.is-deep {
  background: #f5f3ff;
  border-color: #ddd6fe;
  color: #5b21b6;
}

.footer-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

.clear-chat-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: #64748b;
  font-family: inherit;
  font-size: 11px;
  padding: 2px 5px;
  border-radius: 5px;
  cursor: pointer;
}

.clear-chat-btn:hover {
  background: #e9ecf2;
  color: #18181b;
}

.kbd-hint {
  font-size: 10.5px;
  color: #94a3b8;
}
`;
