const box = document.getElementById('enabled');

chrome.storage.sync.get(['enabled'], (res) => {
  box.checked = res.enabled !== false;
});

box.addEventListener('change', () => {
  chrome.storage.sync.set({ enabled: box.checked });
});
