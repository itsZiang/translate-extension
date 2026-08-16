// background.js — the only place that talks to the LLM API.
// Keeping this out of content.js avoids page CSP blocking the fetch,
// and keeps your API key out of the page's JS context.

const cache = new Map(); // simple in-memory cache, cleared on browser restart

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'TRANSLATE') {
    handleTranslate(msg.text).then(sendResponse);
    return true; // keep the message channel open for the async response
  }
});

async function handleTranslate(text) {
  try {
    const {
      apiKey,
      endpoint = 'https://diepcabenbi.io.vn/v1/chat/completions',
      model = 'gemini/gemini-3.5-flash-lite',
      targetLang = 'Vietnamese'
    } = await chrome.storage.sync.get(['apiKey', 'endpoint', 'model', 'targetLang']);

    if (!apiKey) {
      return { ok: false, error: 'Set your API key in the extension options first.' };
    }
    if (!endpoint) {
      return { ok: false, error: 'Set your API endpoint in the extension options first.' };
    }

    const cacheKey = `${endpoint}:${model}:${targetLang}:${text}`;
    if (cache.has(cacheKey)) {
      return { ok: true, translation: cache.get(cacheKey) };
    }

    const translation = await translateWithChatCompletions(
      text,
      targetLang,
      endpoint,
      apiKey,
      model
    );

    cache.set(cacheKey, translation);
    if (cache.size > 500) cache.delete(cache.keys().next().value); // crude LRU-ish trim

    return { ok: true, translation };
  } catch (err) {
    return { ok: false, error: err.message || 'Unknown error' };
  }
}

// This prompt is where "human-sounding" actually comes from.
function buildPrompt(text, targetLang) {
  return `Translate the text below into ${targetLang}.
Sound natural and idiomatic, the way a fluent native speaker would actually say it in casual writing — not a stiff, literal, word-for-word machine translation. Preserve tone (formal/informal/slang) as best you can.
Return ONLY the translated text. No quotes, no notes, no explanations.

Text:
"""${text}"""`;
}

async function translateWithChatCompletions(text, targetLang, endpoint, apiKey, model) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: buildPrompt(text, targetLang) }],
      max_tokens: 512,
      stream: false
    })
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Chat completions API error (${res.status}): ${body.slice(0, 200)}`);
  }

  const data = await res.json();
  const out = data?.choices?.[0]?.message?.content;
  if (!out) throw new Error('No translation returned');
  return out.trim();
}
