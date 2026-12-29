const $ = (id) => document.getElementById(id);

const DEFAULTS = {
  endpoint: 'https://app.diepcabenbi.io.vn/v1/chat/completions',
  model: 'misa-gemini/gemini-3.5-flash-lite',
  chatModel: 'misa-eval/gemini-3.8-flash',
  translationMode: 'bilingual',
  targetLang: 'Vietnamese',
};

chrome.storage.sync.get(
  [
    'apiKey',
    'endpoint',
    'model',
    'chatModel',
    'translationMode',
    'targetLang',
    'enableDictionary',
    'doubleClickEnabled',
    'shiftSelectionEnabled',
    'autoOpenPdf',
  ],
  (res) => {
    $('apiKey').value = res.apiKey || '';
    $('endpoint').value = res.endpoint || DEFAULTS.endpoint;
    $('model').value = res.model || DEFAULTS.model;
    $('chatModel').value = res.chatModel || DEFAULTS.chatModel;
    $('translationMode').value = res.translationMode || DEFAULTS.translationMode;
    $('targetLang').value = res.targetLang || DEFAULTS.targetLang;
    $('enableDictionary').checked = res.enableDictionary !== false;
    $('doubleClickEnabled').checked = res.doubleClickEnabled !== false;
    $('shiftSelectionEnabled').checked = res.shiftSelectionEnabled !== false;
    $('autoOpenPdf').checked = res.autoOpenPdf !== false;
  }
);

$('save').addEventListener('click', () => {
  chrome.storage.sync.set(
    {
      apiKey: $('apiKey').value.trim(),
      endpoint: $('endpoint').value.trim() || DEFAULTS.endpoint,
      model: $('model').value.trim() || DEFAULTS.model,
      chatModel: $('chatModel').value.trim() || DEFAULTS.chatModel,
      translationMode: $('translationMode').value || DEFAULTS.translationMode,
      targetLang: $('targetLang').value.trim() || DEFAULTS.targetLang,
      enableDictionary: $('enableDictionary').checked,
      doubleClickEnabled: $('doubleClickEnabled').checked,
      shiftSelectionEnabled: $('shiftSelectionEnabled').checked,
      autoOpenPdf: $('autoOpenPdf').checked,
    },
    () => {
      $('status').textContent = 'Saved ✓';
      setTimeout(() => ($('status').textContent = ''), 1600);
    }
  );
});
