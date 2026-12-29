const $ = (id) => document.getElementById(id);

chrome.storage.sync.get(
  ['apiKey', 'endpoint', 'model', 'targetLang', 'doubleClickEnabled', 'shiftSelectionEnabled', 'autoOpenPdf'],
  (res) => {
    $('apiKey').value = res.apiKey || '';
    $('endpoint').value = res.endpoint || 'https://diepcabenbi.io.vn/v1/chat/completions';
    $('model').value = res.model || 'gemini/gemini-3.5-flash-lite';
    $('targetLang').value = res.targetLang || 'Vietnamese';
    $('doubleClickEnabled').checked = res.doubleClickEnabled !== false;
    $('shiftSelectionEnabled').checked = res.shiftSelectionEnabled !== false;
    $('autoOpenPdf').checked = res.autoOpenPdf !== false;
  }
);

$('save').addEventListener('click', () => {
  chrome.storage.sync.set(
    {
      apiKey: $('apiKey').value.trim(),
      endpoint: $('endpoint').value.trim(),
      model: $('model').value.trim(),
      targetLang: $('targetLang').value.trim() || 'Vietnamese',
      doubleClickEnabled: $('doubleClickEnabled').checked,
      shiftSelectionEnabled: $('shiftSelectionEnabled').checked,
      autoOpenPdf: $('autoOpenPdf').checked
    },
    () => {
      $('status').textContent = 'Saved ✓';
      setTimeout(() => ($('status').textContent = ''), 1500);
    }
  );
});
