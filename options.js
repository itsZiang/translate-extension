const $ = (id) => document.getElementById(id);

const DEFAULTS = {
  endpoint: 'https://app.diepcabenbi.io.vn/v1/chat/completions',
  model: 'gemini/gemini-3.5-flash-lite',
  chatModel: 'misa-eval/gemini-3.8-flash',
  translationMode: 'bilingual',
  targetLang: 'Vietnamese',
  translateReasoningEffort: 'low',
  historyRetentionDays: 30,
};

function refreshHistorySummary() {
  chrome.runtime.sendMessage({ type: 'HISTORY_STATS' }, (res) => {
    if (chrome.runtime.lastError || !res?.ok) return;
    $('historySummary').textContent = `${res.total} saved (${res.withChat} with chat)`;
  });
}

chrome.storage.sync.get(
  [
    'apiKey',
    'endpoint',
    'model',
    'chatModel',
    'translationMode',
    'targetLang',
    'translateReasoningEffort',
    'enableDictionary',
    'doubleClickEnabled',
    'shiftSelectionEnabled',
    'autoOpenPdf',
    'historyEnabled',
    'historyRetentionDays',
  ],
  (res) => {
    $('apiKey').value = res.apiKey || '';
    $('endpoint').value = res.endpoint || DEFAULTS.endpoint;
    $('model').value = res.model || DEFAULTS.model;
    $('chatModel').value = res.chatModel || DEFAULTS.chatModel;
    $('translationMode').value = res.translationMode || DEFAULTS.translationMode;
    $('targetLang').value = res.targetLang || DEFAULTS.targetLang;
    $('translateReasoningEffort').value = res.translateReasoningEffort || DEFAULTS.translateReasoningEffort;
    $('enableDictionary').checked = res.enableDictionary !== false;
    $('doubleClickEnabled').checked = res.doubleClickEnabled !== false;
    $('shiftSelectionEnabled').checked = res.shiftSelectionEnabled !== false;
    $('autoOpenPdf').checked = res.autoOpenPdf !== false;
    $('historyEnabled').checked = res.historyEnabled !== false;
    $('historyRetentionDays').value = String(res.historyRetentionDays || DEFAULTS.historyRetentionDays);
  }
);

refreshHistorySummary();

$('save').addEventListener('click', () => {
  chrome.storage.sync.set(
    {
      apiKey: $('apiKey').value.trim(),
      endpoint: $('endpoint').value.trim() || DEFAULTS.endpoint,
      model: $('model').value.trim() || DEFAULTS.model,
      chatModel: $('chatModel').value.trim() || DEFAULTS.chatModel,
      translationMode: $('translationMode').value || DEFAULTS.translationMode,
      targetLang: $('targetLang').value.trim() || DEFAULTS.targetLang,
      translateReasoningEffort:
        $('translateReasoningEffort').value || DEFAULTS.translateReasoningEffort,
      enableDictionary: $('enableDictionary').checked,
      doubleClickEnabled: $('doubleClickEnabled').checked,
      shiftSelectionEnabled: $('shiftSelectionEnabled').checked,
      autoOpenPdf: $('autoOpenPdf').checked,
      historyEnabled: $('historyEnabled').checked,
      historyRetentionDays: Number($('historyRetentionDays').value) || DEFAULTS.historyRetentionDays,
    },
    () => {
      $('status').textContent = 'Saved ✓';
      setTimeout(() => ($('status').textContent = ''), 1600);
      refreshHistorySummary();
    }
  );
});

$('openHistoryBtn').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'OPEN_HISTORY' }, () => {
    void chrome.runtime.lastError;
  });
});

let clearConfirmTimer = null;
$('clearHistoryBtn').addEventListener('click', () => {
  const btn = $('clearHistoryBtn');
  if (btn.dataset.confirming === '1') {
    clearTimeout(clearConfirmTimer);
    btn.dataset.confirming = '';
    btn.textContent = 'Clear all history';
    chrome.runtime.sendMessage({ type: 'HISTORY_CLEAR', keepStarred: false }, () => {
      void chrome.runtime.lastError;
      refreshHistorySummary();
    });
    return;
  }
  btn.dataset.confirming = '1';
  btn.textContent = 'Click again to confirm';
  clearTimeout(clearConfirmTimer);
  clearConfirmTimer = setTimeout(() => {
    btn.dataset.confirming = '';
    btn.textContent = 'Clear all history';
  }, 3000);
});
