// ============================================================
// Giant Omnibar – Content Script
// ============================================================
(() => {
  'use strict';

  const ROOT_ID = 'giant-omnibar-root';
  let root = null;
  let inputEl = null;
  let listEl = null;
  let settings = null;
  let candidates = [];
  let selectedIndex = -1;
  let userTypedValue = '';
  let debounceTimer = null;
  let isVisible = false;
  let isComposing = false;
  let currentTabId = null;

  // ── Type badges ─────────────────────────────────────────
  const TYPE_BADGES = {
    'input-url':       '→',
    'history':         'H',
    'bookmark':        '★',
    'tab':             'T',
    'search-shortcut': 'S',
    'search-default':  '?',
  };

  // ── Listen for toggle command from background ───────────
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'TOGGLE_OMNIBAR') {
      if (isVisible) {
        close();
      } else {
        open(msg.url);
      }
    }
  });

  // ── Open ────────────────────────────────────────────────
  async function open(currentUrl) {
    if (isVisible) return;
    settings = await sendMessage({ type: 'GET_SETTINGS' });

    // Determine initial value
    let initialValue = '';
    if (settings.initialValue === 'currentUrl') {
      initialValue = currentUrl || '';
    } else if (settings.initialValue === 'lastInput') {
      initialValue = sessionStorage.getItem('go-last-input') || '';
    }
    // 'empty' → stays ''

    buildUI();
    isVisible = true;
    root.style.display = '';

    const scaleMap = { small: 0.8, medium: 1, large: 1.25, xlarge: 1.5 };
    root.style.setProperty('--go-scale', scaleMap[settings.uiSize] || 1);

    inputEl.value = initialValue;
    userTypedValue = initialValue;
    inputEl.focus();
    inputEl.select();
    searchCandidates(initialValue);
  }

  // ── Close ───────────────────────────────────────────────
  function close() {
    if (!isVisible) return;
    if (inputEl) {
      sessionStorage.setItem('go-last-input', inputEl.value);
    }
    isVisible = false;
    if (root) {
      root.classList.add('go-closing');
      setTimeout(() => {
        root.style.display = 'none';
        root.classList.remove('go-closing');
      }, 100);
    }
  }

  // ── Build UI ────────────────────────────────────────────
  function buildUI() {
    if (document.getElementById(ROOT_ID)) {
      root = document.getElementById(ROOT_ID);
      inputEl = root.querySelector('.go-input');
      listEl = root.querySelector('.go-candidates');
      return;
    }

    root = document.createElement('div');
    root.id = ROOT_ID;
    root.style.display = 'none';

    const titlePosClass = settings.titlePosition === 'left'
      ? 'go-title-left'
      : settings.titlePosition === 'hidden'
        ? 'go-title-hidden'
        : '';

    root.innerHTML = `
      <div class="go-backdrop"></div>
      <div class="go-container">
        <div class="go-input-wrap">
          <svg class="go-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input class="go-input" type="text" placeholder="URL, search, or shortcut…" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" />
        </div>
        <div class="go-hint-bar">
          <span class="go-hint-key"><kbd>⇧↩</kbd> New tab</span>
          <span class="go-hint-key"><kbd>⌘↩</kbd> This tab</span>
          <span class="go-hint-key"><kbd>⌥↩</kbd> Background</span>
          <span class="go-hint-key"><kbd>Esc</kbd> Close</span>
        </div>
        <ul class="go-candidates ${titlePosClass}"></ul>
      </div>
    `;

    inputEl = root.querySelector('.go-input');
    listEl = root.querySelector('.go-candidates');

    // Events
    root.querySelector('.go-backdrop').addEventListener('click', close);
    inputEl.addEventListener('input', onInput);
    inputEl.addEventListener('compositionstart', () => { isComposing = true; });
    inputEl.addEventListener('compositionend', () => {
      isComposing = false;
      onInput();
    });
    inputEl.addEventListener('keydown', onKeyDown);

    // Capture-phase Escape to close even when the page intercepts keydown
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isVisible) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }, true);

    document.body.appendChild(root);
  }

  // ── Input handler ───────────────────────────────────────
  function onInput() {
    if (isComposing) return;
    const val = inputEl.value;
    userTypedValue = val;
    selectedIndex = -1;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => searchCandidates(val), 60);
  }

  // ── Key handler ─────────────────────────────────────────
  function onKeyDown(e) {
    // Escape
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }

    // Arrow navigation
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      moveSelection(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      moveSelection(-1);
      return;
    }

    // Tab → ArrowDown behavior
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      moveSelection(1);
      return;
    }
    if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      moveSelection(-1);
      return;
    }

    // Enter family
    if (e.key === 'Enter') {
      // Block during IME composition
      if (isComposing) {
        e.preventDefault();
        return;
      }

      // Plain Enter → disabled
      if (!e.shiftKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      let modifier = 'shift';
      if (e.metaKey) modifier = 'cmd';
      if (e.altKey) modifier = 'option';

      execute(modifier);
      return;
    }
  }

  // ── Selection navigation ────────────────────────────────
  function moveSelection(delta) {
    const len = candidates.length;
    if (len === 0) return;

    if (selectedIndex === -1 && delta === -1) {
      // Up from no selection → go to last
      selectedIndex = len - 1;
    } else if (selectedIndex === -1 && delta === 1) {
      selectedIndex = 0;
    } else {
      selectedIndex += delta;
      if (selectedIndex < -1) selectedIndex = len - 1;
      if (selectedIndex >= len) selectedIndex = -1;
    }

    // Update input
    if (selectedIndex === -1) {
      inputEl.value = userTypedValue;
    } else {
      const c = candidates[selectedIndex];
      inputEl.value = c.rawValue || c.displayUrl;
    }

    renderCandidates();
  }

  // ── Execute action ──────────────────────────────────────
  async function execute(modifier) {
    let targetCandidate = null;
    if (selectedIndex >= 0 && selectedIndex < candidates.length) {
      targetCandidate = candidates[selectedIndex];
    } else {
      // Use current input value
      const val = inputEl.value.trim();
      if (!val) return;
      // Build an ad-hoc candidate
      targetCandidate = {
        targetUrl: looksLikeUrl(val) ? normaliseUrl(val) : `https://www.google.com/search?q=${encodeURIComponent(val)}`,
        actionKind: looksLikeUrl(val) ? 'open-url' : 'search',
        sourceMeta: {},
      };
    }

    // For tab candidates with Shift+Enter → switch tab
    if (targetCandidate.actionKind === 'switch-tab' && modifier === 'shift') {
      await sendMessage({
        type: 'EXECUTE_ACTION',
        action: { ...targetCandidate, modifier: 'shift' },
      });
      close();
      return;
    }

    // For other modifiers on tab candidates, treat as open-url
    await sendMessage({
      type: 'EXECUTE_ACTION',
      action: { ...targetCandidate, modifier },
    });
    close();
  }

  // ── URL helpers (mirrored from background for execute) ──
  function looksLikeUrl(input) {
    const s = input.trim();
    if (/^https?:\/\//i.test(s)) return true;
    if (/^chrome:\/\//i.test(s)) return true;
    if (/^file:\/\//i.test(s)) return true;
    if (/^localhost(:\d+)?/i.test(s)) return true;
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?/.test(s)) return true;
    if (/^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(:\d+)?(\/.*)?$/.test(s)) return true;
    if (s.includes('://') && s.indexOf('://') < 10) return true;
    return false;
  }

  function normaliseUrl(input) {
    const s = input.trim();
    if (/^https?:\/\//i.test(s) || /^chrome:\/\//i.test(s) || /^file:\/\//i.test(s)) return s;
    if (/^localhost/i.test(s)) return `http://${s}`;
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(s)) return `http://${s}`;
    return `https://${s}`;
  }

  // ── Search candidates ───────────────────────────────────
  async function searchCandidates(query) {
    if (!settings) return;
    const results = await sendMessage({
      type: 'SEARCH_CANDIDATES',
      query,
      settings,
    });
    candidates = results || [];
    selectedIndex = -1;
    renderCandidates();
  }

  // ── Render candidates ───────────────────────────────────
  function renderCandidates() {
    if (!listEl) return;
    const maxCount = settings?.candidateCount || 7;
    const maxTitleLen = settings?.titleMaxLength;
    const titlePos = settings?.titlePosition || 'right';

    // Update title position class
    listEl.className = 'go-candidates';
    if (titlePos === 'left') listEl.classList.add('go-title-left');
    if (titlePos === 'hidden') listEl.classList.add('go-title-hidden');

    const visible = candidates.slice(0, maxCount);

    if (visible.length === 0) {
      listEl.innerHTML = '<li class="go-empty">Type to search URLs, history, bookmarks, and tabs</li>';
      return;
    }

    listEl.innerHTML = visible.map((c, i) => {
      const selected = i === selectedIndex ? 'go-selected' : '';
      const typeClass = `go-type-${c.type}`;
      const badge = TYPE_BADGES[c.type] || '·';
      let title = c.displayTitle || '';
      if (maxTitleLen && maxTitleLen !== 'unlimited' && title.length > maxTitleLen) {
        title = title.slice(0, maxTitleLen) + '…';
      }
      const escapedUrl = escapeHtml(c.displayUrl || '');
      const escapedTitle = escapeHtml(title);
      return `
        <li class="go-candidate ${selected} ${typeClass}" data-index="${i}">
          <span class="go-candidate-type">${badge}</span>
          <span class="go-candidate-url">${escapedUrl}</span>
          <span class="go-candidate-title">${escapedTitle}</span>
        </li>
      `;
    }).join('');

    // Click handlers
    listEl.querySelectorAll('.go-candidate').forEach((el) => {
      el.addEventListener('mouseenter', () => {
        const idx = parseInt(el.dataset.index, 10);
        if (!isNaN(idx)) {
          selectedIndex = idx;
          renderCandidates();
        }
      });
      el.addEventListener('click', (e) => {
        const idx = parseInt(el.dataset.index, 10);
        if (!isNaN(idx)) {
          selectedIndex = idx;
          const c = candidates[idx];
          inputEl.value = c.rawValue || c.displayUrl;
          execute('shift');
        }
      });
    });

    // Scroll selected into view
    if (selectedIndex >= 0) {
      const selectedEl = listEl.querySelector('.go-selected');
      if (selectedEl) selectedEl.scrollIntoView({ block: 'nearest' });
    }
  }

  // ── Utilities ───────────────────────────────────────────
  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function sendMessage(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (response) => {
        resolve(response);
      });
    });
  }
})();
