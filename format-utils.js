// format-utils.js — Shared DOM-only text, LaTeX/symbol, Markdown, and translation formatters.
// Loaded in webpages (via content_scripts), pdf-viewer.html, and history.html.

(() => {
  if (globalThis.__AI_TRANSLATE_FORMAT__) return;

  const LATEX_SYMBOLS = {
    // Arrows
    rightarrow: '→',
    to: '→',
    longrightarrow: '⟶',
    Rightarrow: '⇒',
    Longrightarrow: '⟹',
    implies: '⇒',
    leftarrow: '←',
    longleftarrow: '⟵',
    Leftarrow: '⇐',
    Longleftarrow: '⟸',
    leftrightarrow: '↔',
    longleftrightarrow: '⟷',
    Leftrightarrow: '⇔',
    Longleftrightarrow: '⟺',
    iff: '⇔',
    mapsto: '↦',
    uparrow: '↑',
    downarrow: '↓',
    nearrow: '↗',
    searrow: '↘',

    // Relations & operators
    approx: '≈',
    neq: '≠',
    ne: '≠',
    leq: '≤',
    le: '≤',
    geq: '≥',
    ge: '≥',
    times: '×',
    div: '÷',
    pm: '±',
    mp: '∓',
    cdot: '·',
    infty: '∞',
    equiv: '≡',
    sim: '∼',
    propto: '∝',
    in: '∈',
    notin: '∉',
    subset: '⊂',
    subseteq: '⊆',
    supset: '⊃',
    supseteq: '⊇',
    cup: '∪',
    cap: '∩',
    emptyset: '∅',
    varnothing: '∅',
    forall: '∀',
    exists: '∃',
    neg: '¬',
    lnot: '¬',
    land: '∧',
    wedge: '∧',
    lor: '∨',
    vee: '∨',
    sum: '∑',
    prod: '∏',
    int: '∫',
    partial: '∂',
    nabla: '∇',
    dots: '…',
    ldots: '…',
    cdots: '⋯',
    circ: '∘',
    degree: '°',
    therefore: '∴',
    because: '∵',

    // Greek letters
    alpha: 'α',
    beta: 'β',
    gamma: 'γ',
    delta: 'δ',
    epsilon: 'ε',
    varepsilon: 'ε',
    zeta: 'ζ',
    eta: 'η',
    theta: 'θ',
    vartheta: 'ϑ',
    iota: 'ι',
    kappa: 'κ',
    lambda: 'λ',
    mu: 'μ',
    nu: 'ν',
    xi: 'ξ',
    pi: 'π',
    rho: 'ρ',
    sigma: 'σ',
    tau: 'τ',
    upsilon: 'υ',
    phi: 'φ',
    varphi: 'φ',
    chi: 'χ',
    psi: 'ψ',
    omega: 'ω',
    Gamma: 'Γ',
    Delta: 'Δ',
    Theta: 'Θ',
    Lambda: 'Λ',
    Xi: 'Ξ',
    Pi: 'Π',
    Sigma: 'Σ',
    Phi: 'Φ',
    Psi: 'Ψ',
    Omega: 'Ω',
  };

  // Commands LLMs sometimes emit inside $...$ without a leading backslash (e.g. $rightarrow$)
  const BARE_DOLLAR_COMMANDS = new Set([
    'rightarrow',
    'to',
    'longrightarrow',
    'Rightarrow',
    'Longrightarrow',
    'implies',
    'leftarrow',
    'longleftarrow',
    'Leftarrow',
    'Longleftarrow',
    'leftrightarrow',
    'longleftrightarrow',
    'Leftrightarrow',
    'Longleftrightarrow',
    'iff',
    'mapsto',
    'uparrow',
    'downarrow',
    'nearrow',
    'searrow',
    'approx',
    'neq',
    'leq',
    'geq',
    'times',
    'pm',
    'cdot',
    'infty',
    'dots',
    'ldots',
    'cdots',
    'equiv',
    'forall',
    'exists',
    'subset',
    'subseteq',
    'cup',
    'cap',
    'emptyset',
    'therefore',
    'because',
    'alpha',
    'beta',
    'gamma',
    'delta',
    'epsilon',
    'varepsilon',
    'zeta',
    'eta',
    'theta',
    'iota',
    'kappa',
    'lambda',
    'mu',
    'nu',
    'xi',
    'pi',
    'rho',
    'sigma',
    'tau',
    'upsilon',
    'phi',
    'varphi',
    'chi',
    'psi',
    'omega',
    'Gamma',
    'Delta',
    'Theta',
    'Lambda',
    'Xi',
    'Pi',
    'Sigma',
    'Phi',
    'Psi',
    'Omega',
  ]);

  // Unambiguous bare backslash commands even outside $...$ (e.g., "A \rightarrow B")
  const BARE_BACKSLASH_NAMES = [
    'Longleftrightarrow',
    'Longrightarrow',
    'Longleftarrow',
    'longleftrightarrow',
    'longrightarrow',
    'longleftarrow',
    'Leftrightarrow',
    'leftrightarrow',
    'Rightarrow',
    'rightarrow',
    'Leftarrow',
    'leftarrow',
    'subseteq',
    'supseteq',
    'therefore',
    'emptyset',
    'downarrow',
    'uparrow',
    'nearrow',
    'searrow',
    'implies',
    'mapsto',
    'approx',
    'subset',
    'supset',
    'forall',
    'exists',
    'because',
    'cdots',
    'ldots',
    'equiv',
    'times',
    'infty',
    'dots',
    'neq',
    'leq',
    'geq',
    'iff',
    'pm',
  ];

  const BARE_BACKSLASH_RE = new RegExp(
    `\\\\(${BARE_BACKSLASH_NAMES.join('|')})(?![A-Za-z])`
  );

  const BARE_INLINE_SYMBOL_RE = /\b(Longleftrightarrow|Longrightarrow|Longleftarrow|longleftrightarrow|longrightarrow|longleftarrow|Leftrightarrow|leftrightarrow|Rightarrow|rightarrow|Leftarrow|leftarrow|implies|mapsto|approx|infty|ldots|cdots|neq|leq|geq)\b/g;

  const SUPERSCRIPT_MAP = {
    '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
    '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
    '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
    n: 'ⁿ', i: 'ⁱ',
  };

  const SUBSCRIPT_MAP = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
    '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
    a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', h: 'ₕ', k: 'ₖ',
    l: 'ₗ', m: 'ₘ', n: 'ₙ', p: 'ₚ', s: 'ₛ', t: 'ₜ',
    i: 'ᵢ', j: 'ⱼ', r: 'ᵣ', u: 'ᵤ', v: 'ᵥ',
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function clearChildren(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function isLikelyInlineDollarMath(inner) {
    if (!inner || inner.length > 200) return false;
    const trimmed = inner.trim();
    if (!trimmed) return false;
    if (/\\/.test(trimmed)) return true;
    if (BARE_DOLLAR_COMMANDS.has(trimmed)) return true;

    // Reject currency + prose patterns such as "$5 and " or "$12.50 per"
    if (/^\d+(?:[.,]\d+)?(?:\s|$)/.test(trimmed)) return false;
    // Reject leading/trailing whitespace without backslash or command (e.g. "$ 5 to $")
    if (inner !== trimmed) return false;

    // Single variable or simple function call like $x$, $n$, $f(x)$
    if (/^[A-Za-z](?:\([A-Za-z0-9,\s]+\))?$/.test(trimmed)) return true;

    // Math expression with operators, sub/superscripts, or Unicode math symbols
    if (/[\^_=<>+±×÷≤≥≠≈→←↔⇒⇔]/.test(trimmed)) return true;
    return false;
  }

  function findInlineMathToken(str, fromIndex = 0) {
    let i = fromIndex;
    while (i < str.length) {
      const ch = str[i];

      // 1) Block-style $$...$$
      if (ch === '$' && str[i + 1] === '$' && (i === 0 || str[i - 1] !== '\\')) {
        let close = str.indexOf('$$', i + 2);
        while (close !== -1 && str[close - 1] === '\\') {
          close = str.indexOf('$$', close + 2);
        }
        if (close !== -1 && close > i + 2) {
          const inner = str.slice(i + 2, close);
          if (inner.trim()) {
            return { start: i, end: close + 2, inner };
          }
        }
      }

      // 2) Inline \( ... \)
      if (ch === '\\' && str[i + 1] === '(') {
        const close = str.indexOf('\\)', i + 2);
        if (close !== -1 && close > i + 2) {
          const inner = str.slice(i + 2, close);
          if (inner.trim()) {
            return { start: i, end: close + 2, inner };
          }
        }
      }

      // 3) Inline $ ... $ with strict currency guards
      if (ch === '$' && str[i + 1] !== '$' && (i === 0 || str[i - 1] !== '\\')) {
        let close = -1;
        for (let j = i + 1; j < str.length; j += 1) {
          const c = str[j];
          if (c === '\n' || c === '\r') break;
          if (c === '$' && str[j - 1] !== '\\' && str[j + 1] !== '$') {
            close = j;
            break;
          }
        }
        if (close !== -1 && close > i + 1) {
          const afterClose = close + 1 < str.length ? str[close + 1] : '';
          // Never treat "$5 to $10" (closing $ followed by a digit) as math
          if (!/[0-9]/.test(afterClose)) {
            const inner = str.slice(i + 1, close);
            if (isLikelyInlineDollarMath(inner)) {
              return { start: i, end: close + 1, inner };
            }
          }
        }
      }

      i += 1;
    }
    return null;
  }

  function readBracedGroup(str, startIdx) {
    if (str[startIdx] !== '{') return null;
    let depth = 0;
    for (let i = startIdx; i < str.length; i += 1) {
      if (str[i] === '{' && str[i - 1] !== '\\') depth += 1;
      else if (str[i] === '}' && str[i - 1] !== '\\') {
        depth -= 1;
        if (depth === 0) {
          return { content: str.slice(startIdx + 1, i), nextIndex: i + 1 };
        }
      }
    }
    return null;
  }

  function wrapIfCompound(s) {
    const t = s.trim();
    if (/^[A-Za-z0-9α-ωΑ-Ω.]+$/.test(t)) return t;
    return `(${t})`;
  }

  function replaceFractionsAndRoots(str) {
    let out = str;
    // \frac{a}{b}
    let guard = 0;
    while (guard < 16) {
      guard += 1;
      const idx = out.indexOf('\\frac');
      if (idx === -1) break;
      let cursor = idx + 5;
      while (cursor < out.length && out[cursor] === ' ') cursor += 1;
      const num = readBracedGroup(out, cursor);
      if (!num) break;
      cursor = num.nextIndex;
      while (cursor < out.length && out[cursor] === ' ') cursor += 1;
      const den = readBracedGroup(out, cursor);
      if (!den) break;
      const rep = `${wrapIfCompound(num.content)}/${wrapIfCompound(den.content)}`;
      out = out.slice(0, idx) + rep + out.slice(den.nextIndex);
    }

    // \sqrt{x}
    guard = 0;
    while (guard < 16) {
      guard += 1;
      const idx = out.indexOf('\\sqrt');
      if (idx === -1) break;
      let cursor = idx + 5;
      while (cursor < out.length && out[cursor] === ' ') cursor += 1;
      const grp = readBracedGroup(out, cursor);
      if (!grp) break;
      const inner = grp.content.trim();
      const rep = /^[A-Za-z0-9α-ωΑ-Ω]+$/.test(inner) ? `√${inner}` : `√(${inner})`;
      out = out.slice(0, idx) + rep + out.slice(grp.nextIndex);
    }

    // Unwrap \text{...}, \mathrm{...}, \mathbf{...}, \mathit{...}, \operatorname{...}
    const WRAPPER_RE = /\\(?:text|mathrm|mathbf|mathit|mathsf|mathtt|operatorname)\s*\{/;
    guard = 0;
    while (guard < 24) {
      guard += 1;
      const m = WRAPPER_RE.exec(out);
      if (!m) break;
      const braceIdx = m.index + m[0].length - 1;
      const grp = readBracedGroup(out, braceIdx);
      if (!grp) break;
      out = out.slice(0, m.index) + grp.content + out.slice(grp.nextIndex);
    }

    return out;
  }

  function normalizeMathExpression(rawInner) {
    let s = String(rawInner || '').trim();
    if (BARE_DOLLAR_COMMANDS.has(s)) {
      return LATEX_SYMBOLS[s] || s;
    }

    s = replaceFractionsAndRoots(s);
    s = s.replace(/\\(?:left|right)(?![A-Za-z])/g, '');
    s = s.replace(/\\(?:qquad|quad)(?![A-Za-z])/g, ' ');
    s = s.replace(/\\[,;: ]/g, ' ');
    s = s.replace(/\\!/g, '');
    s = s.replace(/\\([{}])/g, '$1');

    // Replace \command tokens
    s = s.replace(/\\([A-Za-z]+)/g, (full, cmd) => {
      return Object.prototype.hasOwnProperty.call(LATEX_SYMBOLS, cmd) ? LATEX_SYMBOLS[cmd] : full;
    });

    // Replace unmistakable bare command names inside $...$ (e.g. "$A rightarrow B$")
    s = s.replace(BARE_INLINE_SYMBOL_RE, (cmd) => LATEX_SYMBOLS[cmd] || cmd);

    // Collapse multiple spaces created by spacing commands
    return s.replace(/\s+/g, ' ').trim();
  }

  function renderMathExpression(parent, rawInner) {
    const norm = normalizeMathExpression(rawInner);
    if (!norm) return;

    if (!/[_^]/.test(norm)) {
      parent.appendChild(document.createTextNode(norm));
      return;
    }

    const wrapper = el('span', 'math-inline');
    let i = 0;
    let buf = '';
    let createdScript = false;

    const flushBuf = () => {
      if (buf) {
        wrapper.appendChild(document.createTextNode(buf));
        buf = '';
      }
    };

    while (i < norm.length) {
      const ch = norm[i];
      if ((ch === '^' || ch === '_') && i + 1 < norm.length) {
        const next = norm[i + 1];
        if (next === '{') {
          const grp = readBracedGroup(norm, i + 1);
          if (grp) {
            flushBuf();
            const tag = ch === '^' ? 'sup' : 'sub';
            wrapper.appendChild(el(tag, '', grp.content));
            createdScript = true;
            i = grp.nextIndex;
            continue;
          }
        } else if (next !== ' ' && next !== '^' && next !== '_') {
          flushBuf();
          const tag = ch === '^' ? 'sup' : 'sub';
          wrapper.appendChild(el(tag, '', next));
          createdScript = true;
          i += 2;
          continue;
        }
      }
      buf += ch;
      i += 1;
    }
    flushBuf();

    if (!createdScript) {
      parent.appendChild(document.createTextNode(norm));
      return;
    }
    parent.appendChild(wrapper);
  }

  function toUnicodeScript(text, map) {
    let out = '';
    for (const ch of text) {
      if (!Object.prototype.hasOwnProperty.call(map, ch)) return null;
      out += map[ch];
    }
    return out;
  }

  function mathExpressionToPlainText(rawInner) {
    const norm = normalizeMathExpression(rawInner);
    if (!/[_^]/.test(norm)) return norm;

    let out = '';
    let i = 0;
    while (i < norm.length) {
      const ch = norm[i];
      if ((ch === '^' || ch === '_') && i + 1 < norm.length) {
        const map = ch === '^' ? SUPERSCRIPT_MAP : SUBSCRIPT_MAP;
        if (norm[i + 1] === '{') {
          const grp = readBracedGroup(norm, i + 1);
          if (grp) {
            const uni = toUnicodeScript(grp.content, map);
            out += uni !== null ? uni : `${ch}${grp.content}`;
            i = grp.nextIndex;
            continue;
          }
        } else if (norm[i + 1] !== ' ' && norm[i + 1] !== '^' && norm[i + 1] !== '_') {
          const uni = toUnicodeScript(norm[i + 1], map);
          out += uni !== null ? uni : `${ch}${norm[i + 1]}`;
          i += 2;
          continue;
        }
      }
      out += ch;
      i += 1;
    }
    return out;
  }

  /**
   * Convert LaTeX inline math ($...$, \(...\)) and bare backslash commands (\rightarrow)
   * into clean Unicode text, preserving literal code backticks and currency values ($5 to $10).
   */
  function normalizePlainMathText(str) {
    const src = String(str || '');
    if (!src) return '';

    let out = '';
    let cursor = 0;

    while (cursor < src.length) {
      const tickStart = src.indexOf('`', cursor);
      const tickEnd = tickStart !== -1 ? src.indexOf('`', tickStart + 1) : -1;
      const codeToken = tickStart !== -1 && tickEnd !== -1 ? { start: tickStart, end: tickEnd + 1 } : null;

      const mathToken = findInlineMathToken(src, cursor);

      const sliceForBare = src.slice(cursor);
      const bareMatch = BARE_BACKSLASH_RE.exec(sliceForBare);
      const bareToken = bareMatch
        ? {
            start: cursor + bareMatch.index,
            end: cursor + bareMatch.index + bareMatch[0].length,
            cmd: bareMatch[1],
          }
        : null;

      // Pick earliest match (code > math > bare)
      let nextType = null;
      let nextToken = null;
      const candidates = [
        ['code', codeToken],
        ['math', mathToken],
        ['bare', bareToken],
      ];
      for (const [type, tok] of candidates) {
        if (!tok) continue;
        if (!nextToken || tok.start < nextToken.start) {
          nextType = type;
          nextToken = tok;
        }
      }

      if (!nextToken) {
        out += src.slice(cursor);
        break;
      }

      if (nextToken.start > cursor) {
        out += src.slice(cursor, nextToken.start);
      }

      if (nextType === 'code') {
        out += src.slice(nextToken.start, nextToken.end);
      } else if (nextType === 'math') {
        out += mathExpressionToPlainText(nextToken.inner);
      } else if (nextType === 'bare') {
        out += LATEX_SYMBOLS[nextToken.cmd] || src.slice(nextToken.start, nextToken.end);
      }

      cursor = nextToken.end;
    }

    return out;
  }

  function findBoldToken(str, fromIndex) {
    const start = str.indexOf('**', fromIndex);
    if (start === -1) return null;
    const close = str.indexOf('**', start + 2);
    if (close === -1 || close === start + 2) return null;
    const inner = str.slice(start + 2, close);
    if (!inner.trim() || /\n/.test(inner)) return null;
    return { start, end: close + 2, inner };
  }

  function findItalicToken(str, fromIndex) {
    let i = fromIndex;
    while (i < str.length) {
      if (str[i] === '*' && str[i + 1] !== '*' && (i === 0 || str[i - 1] !== '*')) {
        // Require non-space right after opening *
        if (i + 1 < str.length && !/\s/.test(str[i + 1])) {
          for (let j = i + 1; j < str.length; j += 1) {
            if (str[j] === '\n' || str[j] === '\r') break;
            if (str[j] === '*' && str[j + 1] !== '*' && !/\s/.test(str[j - 1])) {
              return { start: i, end: j + 1, inner: str.slice(i + 1, j) };
            }
          }
        }
      }
      i += 1;
    }
    return null;
  }

  function appendInlineMarkdown(parent, rawText) {
    const text = String(rawText || '');
    let cursor = 0;

    while (cursor < text.length) {
      const tickStart = text.indexOf('`', cursor);
      const tickEnd = tickStart !== -1 ? text.indexOf('`', tickStart + 1) : -1;
      const codeToken =
        tickStart !== -1 && tickEnd !== -1 && tickEnd > tickStart + 1
          ? { start: tickStart, end: tickEnd + 1, inner: text.slice(tickStart + 1, tickEnd) }
          : null;

      const mathToken = findInlineMathToken(text, cursor);
      const boldToken = findBoldToken(text, cursor);
      const italicToken = findItalicToken(text, cursor);

      const slice = text.slice(cursor);
      const bareMatch = BARE_BACKSLASH_RE.exec(slice);
      const bareToken = bareMatch
        ? {
            start: cursor + bareMatch.index,
            end: cursor + bareMatch.index + bareMatch[0].length,
            cmd: bareMatch[1],
          }
        : null;

      const candidates = [
        ['code', codeToken],
        ['math', mathToken],
        ['bold', boldToken],
        ['italic', italicToken],
        ['bare', bareToken],
      ];

      let nextType = null;
      let nextToken = null;
      for (const [type, tok] of candidates) {
        if (!tok) continue;
        if (!nextToken || tok.start < nextToken.start) {
          nextType = type;
          nextToken = tok;
        }
      }

      if (!nextToken) {
        parent.appendChild(document.createTextNode(text.slice(cursor)));
        break;
      }

      if (nextToken.start > cursor) {
        parent.appendChild(document.createTextNode(text.slice(cursor, nextToken.start)));
      }

      if (nextType === 'code') {
        parent.appendChild(el('code', '', nextToken.inner));
      } else if (nextType === 'math') {
        renderMathExpression(parent, nextToken.inner);
      } else if (nextType === 'bold') {
        const strong = el('strong');
        appendInlineMarkdown(strong, nextToken.inner);
        parent.appendChild(strong);
      } else if (nextType === 'italic') {
        const em = el('em');
        appendInlineMarkdown(em, nextToken.inner);
        parent.appendChild(em);
      } else if (nextType === 'bare') {
        parent.appendChild(
          document.createTextNode(LATEX_SYMBOLS[nextToken.cmd] || text.slice(nextToken.start, nextToken.end))
        );
      }

      cursor = nextToken.end;
    }
  }

  function renderMarkdown(container, mdText, showCursor = false) {
    clearChildren(container);
    const lines = String(mdText || '').split(/\r?\n/);
    let listEl = null;
    let listTag = null;
    let quoteEl = null;
    let paraEl = null;

    const closeLists = () => {
      listEl = null;
      listTag = null;
    };
    const closeQuote = () => {
      quoteEl = null;
    };
    const closePara = () => {
      paraEl = null;
    };

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      const trimmed = line.trim();

      if (!trimmed) {
        closeLists();
        closeQuote();
        closePara();
        continue;
      }

      if (/^---+$/.test(trimmed)) {
        closeLists();
        closeQuote();
        closePara();
        container.appendChild(el('hr'));
        continue;
      }

      const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
      if (headingMatch) {
        closeLists();
        closeQuote();
        closePara();
        const tag = headingMatch[1].length <= 2 ? 'h3' : 'h4';
        const h = el(tag);
        appendInlineMarkdown(h, headingMatch[2]);
        container.appendChild(h);
        continue;
      }

      const quoteMatch = trimmed.match(/^>\s?(.*)$/);
      if (quoteMatch) {
        closeLists();
        closePara();
        if (!quoteEl) {
          quoteEl = el('blockquote');
          container.appendChild(quoteEl);
        } else {
          quoteEl.appendChild(el('br'));
        }
        appendInlineMarkdown(quoteEl, quoteMatch[1]);
        continue;
      }

      const ulMatch = trimmed.match(/^[-*•]\s+(.*)$/);
      if (ulMatch) {
        closeQuote();
        closePara();
        if (listTag !== 'ul') {
          listEl = el('ul');
          listTag = 'ul';
          container.appendChild(listEl);
        }
        const li = el('li');
        appendInlineMarkdown(li, ulMatch[1]);
        listEl.appendChild(li);
        continue;
      }

      const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);
      if (olMatch) {
        closeQuote();
        closePara();
        if (listTag !== 'ol') {
          listEl = el('ol');
          listTag = 'ol';
          container.appendChild(listEl);
        }
        const li = el('li');
        appendInlineMarkdown(li, olMatch[1]);
        listEl.appendChild(li);
        continue;
      }

      closeLists();
      closeQuote();
      if (!paraEl) {
        paraEl = el('p');
        container.appendChild(paraEl);
      } else {
        paraEl.appendChild(el('br'));
      }
      appendInlineMarkdown(paraEl, trimmed);
    }

    if (showCursor) {
      const target = container.lastElementChild || container;
      target.appendChild(el('span', 'stream-cursor'));
    }
  }

  function renderFormattedTranslation(container, text) {
    clearChildren(container);
    const str = String(text || '');
    let i = 0;
    let buf = '';

    const flushBuf = () => {
      if (buf) {
        container.appendChild(document.createTextNode(normalizePlainMathText(buf)));
        buf = '';
      }
    };

    while (i < str.length) {
      if (str[i] === '(') {
        let depth = 0;
        let j = i;
        while (j < str.length) {
          if (str[j] === '(') depth += 1;
          else if (str[j] === ')') {
            depth -= 1;
            if (depth === 0) break;
          }
          j += 1;
        }
        if (depth === 0 && j > i + 2) {
          const inner = str.slice(i + 1, j);
          const colonIdx = inner.indexOf(':');
          if (colonIdx > 0 && colonIdx < 60 && /[A-Za-z]/.test(inner.slice(0, colonIdx))) {
            const term = normalizePlainMathText(inner.slice(0, colonIdx).trim());
            const gloss = normalizePlainMathText(inner.slice(colonIdx + 1).trim());
            if (term && gloss) {
              flushBuf();
              const chip = el('span', 'note-inline');
              chip.appendChild(el('span', 'note-term', term));
              chip.appendChild(el('span', 'note-sep', ': '));
              chip.appendChild(el('span', 'note-gloss', gloss));
              container.appendChild(chip);
              i = j + 1;
              continue;
            }
          }
        }
      }
      buf += str[i];
      i += 1;
    }
    flushBuf();
  }

  globalThis.__AI_TRANSLATE_FORMAT__ = {
    normalizePlainMathText,
    appendInlineMarkdown,
    renderMarkdown,
    renderFormattedTranslation,
  };
})();
