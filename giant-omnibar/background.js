// ============================================================
// Giant Omnibar – Background Service Worker
// ============================================================

const DEFAULT_SETTINGS = {
  titlePosition: 'right',
  candidateCount: 7,
  titleMaxLength: 40,
  initialValue: 'currentUrl',
  sourceHistory: true,
  sourceBookmarks: true,
  sourceTabs: true,
  searchEngines: [
    { id: 'g',  name: 'Google',    shortcut: 'g',  urlTemplate: 'https://www.google.com/search?q=%s',                enabled: true },
    { id: 'yt', name: 'YouTube',   shortcut: 'yt', urlTemplate: 'https://www.youtube.com/results?search_query=%s',  enabled: true },
    { id: 'gh', name: 'GitHub',    shortcut: 'gh', urlTemplate: 'https://github.com/search?q=%s',                   enabled: true },
    { id: 'am', name: 'Amazon',    shortcut: 'am', urlTemplate: 'https://www.amazon.co.jp/s?k=%s',                  enabled: true },
    { id: 'w',  name: 'Wikipedia', shortcut: 'w',  urlTemplate: 'https://en.wikipedia.org/w/index.php?search=%s',   enabled: true },
  ],
};

// ── Initialise settings on install ──────────────────────────
chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.sync.get('settings');
  if (!stored.settings) {
    await chrome.storage.sync.set({ settings: DEFAULT_SETTINGS });
  }
});

// ── Keyboard command listener ───────────────────────────────
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-omnibar') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  // Don't inject into chrome:// or edge:// pages
  if (tab.url?.startsWith('chrome://') || tab.url?.startsWith('edge://') || tab.url?.startsWith('chrome-extension://')) {
    return;
  }
  chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_OMNIBAR', url: tab.url });
});

// ── Message handler from content script ─────────────────────
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  switch (msg.type) {
    case 'GET_SETTINGS':
      handleGetSettings().then(sendResponse);
      return true;

    case 'SAVE_SETTINGS':
      handleSaveSettings(msg.settings).then(sendResponse);
      return true;

    case 'SEARCH_CANDIDATES':
      handleSearchCandidates(msg.query, msg.settings).then(sendResponse);
      return true;

    case 'EXECUTE_ACTION':
      handleExecuteAction(msg.action, msg.tabId).then(sendResponse);
      return true;

    case 'GET_CURRENT_TAB':
      handleGetCurrentTab().then(sendResponse);
      return true;
  }
});

// ── Settings ────────────────────────────────────────────────
async function handleGetSettings() {
  const stored = await chrome.storage.sync.get('settings');
  return stored.settings || DEFAULT_SETTINGS;
}

async function handleSaveSettings(settings) {
  await chrome.storage.sync.set({ settings });
  return { ok: true };
}

// ── Current tab ─────────────────────────────────────────────
async function handleGetCurrentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return { url: tab?.url || '', title: tab?.title || '' };
}

// ── Candidate search ────────────────────────────────────────
async function handleSearchCandidates(query, settings) {
  if (!query) return [];
  const q = query.trim();
  if (!q) return [];

  const candidates = [];
  let idCounter = 0;
  const nextId = () => `c-${++idCounter}`;

  // 1. URL action (always first)
  const urlAction = buildUrlAction(q, nextId);
  if (urlAction) candidates.push(urlAction);

  // 2. Search engine shortcut
  const searchShortcut = buildSearchShortcut(q, settings, nextId);
  if (searchShortcut) candidates.push(searchShortcut);

  // 3. History
  if (settings.sourceHistory !== false) {
    const history = await searchHistory(q);
    for (const h of history) {
      const matchMeta = scoreCandidate(q, h.url, h.title);
      // Auxiliary scoring: visit frequency and recency (§12.3)
      matchMeta.score += Math.min(h.visitCount || 0, 50) * 0.5;
      if (h.lastVisitTime) {
        const age = Date.now() - h.lastVisitTime;
        if (age < 86400000) matchMeta.score += 20;
        else if (age < 604800000) matchMeta.score += 10;
        else if (age < 2592000000) matchMeta.score += 5;
      }
      candidates.push({
        id: nextId(),
        type: 'history',
        displayUrl: h.url,
        displayTitle: h.title || '',
        rawValue: h.url,
        targetUrl: h.url,
        sourceMeta: { visitCount: h.visitCount, lastVisitTime: h.lastVisitTime },
        matchMeta,
        actionKind: 'open-url',
      });
    }
  }

  // 4. Bookmarks
  if (settings.sourceBookmarks !== false) {
    const bookmarks = await searchBookmarks(q);
    for (const b of bookmarks) {
      if (!b.url) continue;
      const matchMeta = scoreCandidate(q, b.url, b.title);
      matchMeta.score += 15;
      matchMeta.isBookmark = true;
      candidates.push({
        id: nextId(),
        type: 'bookmark',
        displayUrl: b.url,
        displayTitle: b.title || '',
        rawValue: b.url,
        targetUrl: b.url,
        sourceMeta: {},
        matchMeta,
        actionKind: 'open-url',
      });
    }
  }

  // 5. Open tabs
  if (settings.sourceTabs !== false) {
    const tabs = await searchTabs(q);
    for (const t of tabs) {
      const matchMeta = scoreCandidate(q, t.url, t.title);
      matchMeta.score += 10;
      matchMeta.isTab = true;
      candidates.push({
        id: nextId(),
        type: 'tab',
        displayUrl: t.url,
        displayTitle: t.title || '',
        rawValue: t.url,
        targetUrl: t.url,
        sourceMeta: { tabId: t.id, windowId: t.windowId },
        matchMeta,
        actionKind: 'switch-tab',
      });
    }
  }

  // 6. Default search (always last)
  const defaultSearch = buildDefaultSearch(q, settings, nextId);
  if (defaultSearch) candidates.push(defaultSearch);

  // Deduplicate by targetUrl, preserving tab candidates for switch-tab action
  const seen = new Map();
  const deduped = [];
  for (const c of candidates) {
    const key = c.targetUrl;
    if (c.type === 'input-url' || c.type === 'search-shortcut' || c.type === 'search-default') {
      deduped.push(c);
      continue;
    }
    if (seen.has(key)) {
      // If new candidate is a tab, replace existing to preserve switch-tab
      if (c.type === 'tab') {
        const idx = seen.get(key);
        const existing = deduped[idx];
        c.matchMeta.score = Math.max(c.matchMeta?.score ?? 0, existing.matchMeta?.score ?? 0);
        deduped[idx] = c;
      }
      continue;
    }
    seen.set(key, deduped.length);
    deduped.push(c);
  }

  // Sort: input-url first, then search-shortcut, then by match score, then search-default last
  deduped.sort((a, b) => {
    const typeOrder = { 'input-url': 0, 'search-shortcut': 1, 'history': 2, 'bookmark': 2, 'tab': 2, 'search-default': 9 };
    const ta = typeOrder[a.type] ?? 5;
    const tb = typeOrder[b.type] ?? 5;
    if (ta !== tb) return ta - tb;
    // Within same tier, sort by match score desc
    const sa = a.matchMeta?.score ?? 0;
    const sb = b.matchMeta?.score ?? 0;
    return sb - sa;
  });

  return deduped;
}

// ── URL detection ───────────────────────────────────────────
function looksLikeUrl(input) {
  const s = input.trim();
  if (/^https?:\/\//i.test(s)) return true;
  if (/^chrome:\/\//i.test(s)) return true;
  if (/^file:\/\//i.test(s)) return true;
  if (/^localhost(:\d+)?/i.test(s)) return true;
  if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?/.test(s)) return true;
  // domain-like: word.word with optional port/path
  if (/^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(:\d+)?(\/.*)?$/.test(s)) return true;
  // Editing a URL (contains :// somewhere after start)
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

function buildUrlAction(query, nextId) {
  if (!looksLikeUrl(query)) return null;
  const targetUrl = normaliseUrl(query);
  return {
    id: nextId(),
    type: 'input-url',
    displayUrl: targetUrl,
    displayTitle: 'Open URL',
    rawValue: query,
    targetUrl,
    sourceMeta: {},
    matchMeta: { score: 10000, matchType: 'exact-url' },
    actionKind: 'open-url',
  };
}

// ── Search engine shortcuts ─────────────────────────────────
function buildSearchShortcut(query, settings, nextId) {
  const engines = settings.searchEngines || [];
  const parts = query.split(/\s+/);
  if (parts.length < 2) return null;
  const prefix = parts[0].toLowerCase();
  const engine = engines.find(e => e.enabled && e.shortcut.toLowerCase() === prefix);
  if (!engine) return null;
  const searchQuery = parts.slice(1).join(' ');
  const targetUrl = engine.urlTemplate.replace('%s', encodeURIComponent(searchQuery));
  return {
    id: nextId(),
    type: 'search-shortcut',
    displayUrl: targetUrl,
    displayTitle: `${engine.name}: ${searchQuery}`,
    rawValue: query,
    targetUrl,
    sourceMeta: { engineId: engine.id },
    matchMeta: { score: 9000, matchType: 'search-shortcut' },
    actionKind: 'search',
  };
}

// ── Default search ──────────────────────────────────────────
function buildDefaultSearch(query, settings, nextId) {
  const engines = settings.searchEngines || [];
  const google = engines.find(e => e.shortcut === 'g' && e.enabled);
  const template = google ? google.urlTemplate : 'https://www.google.com/search?q=%s';
  const targetUrl = template.replace('%s', encodeURIComponent(query));
  return {
    id: nextId(),
    type: 'search-default',
    displayUrl: targetUrl,
    displayTitle: `Search: ${query}`,
    rawValue: query,
    targetUrl,
    sourceMeta: {},
    matchMeta: { score: 0, matchType: 'search-default' },
    actionKind: 'search',
  };
}

// ── History search ──────────────────────────────────────────
async function searchHistory(query) {
  try {
    const results = await chrome.history.search({ text: query, maxResults: 50, startTime: 0 });
    return results || [];
  } catch { return []; }
}

// ── Bookmark search ─────────────────────────────────────────
async function searchBookmarks(query) {
  try {
    const results = await chrome.bookmarks.search(query);
    return results || [];
  } catch { return []; }
}

// ── Tab search ──────────────────────────────────────────────
async function searchTabs(query) {
  try {
    const allTabs = await chrome.tabs.query({});
    const q = query.toLowerCase();
    return allTabs.filter(t => {
      const url = (t.url || '').toLowerCase();
      const title = (t.title || '').toLowerCase();
      return url.includes(q) || title.includes(q);
    });
  } catch { return []; }
}

// ── Scoring ─────────────────────────────────────────────────
function scoreCandidate(query, url, title) {
  const q = query.toLowerCase();
  const u = (url || '').toLowerCase();
  const t = (title || '').toLowerCase();
  let score = 0;
  let matchType = 'none';

  // URL prefix match (strongest)
  if (u.startsWith(q) || u.replace(/^https?:\/\/(www\.)?/, '').startsWith(q)) {
    score += 500;
    matchType = 'url-prefix';
  }
  // Host prefix match
  else {
    try {
      const host = new URL(u.startsWith('http') ? u : `https://${u}`).hostname;
      if (host.startsWith(q) || host.replace(/^www\./, '').startsWith(q)) {
        score += 400;
        matchType = 'host-prefix';
      }
    } catch {}
  }

  // URL contains
  if (matchType === 'none' && u.includes(q)) {
    score += 300;
    matchType = 'url-contains';
  }

  // Title prefix
  if (matchType === 'none' && t.startsWith(q)) {
    score += 150;
    matchType = 'title-prefix';
  }

  // Title contains
  if (matchType === 'none' && t.includes(q)) {
    score += 100;
    matchType = 'title-contains';
  }

  return { score, matchType };
}

// ── Execute action ──────────────────────────────────────────
async function handleExecuteAction(action, currentTabId) {
  const { targetUrl, actionKind, modifier, sourceMeta } = action;

  // Tab candidate: Shift+Enter (or no modifier) → switch to existing tab
  // Cmd/Option+Enter → fall through to URL-based open (§15.3)
  if (actionKind === 'switch-tab' && (!modifier || modifier === 'shift') && sourceMeta?.tabId) {
    await chrome.tabs.update(sourceMeta.tabId, { active: true });
    if (sourceMeta.windowId) {
      await chrome.windows.update(sourceMeta.windowId, { focused: true });
    }
    return { ok: true };
  }

  // For chrome:// URLs, we need to use chrome.tabs API
  switch (modifier) {
    case 'shift': // New tab, active
      await chrome.tabs.create({ url: targetUrl, active: true });
      break;
    case 'cmd': // Current tab
      if (currentTabId) {
        await chrome.tabs.update(currentTabId, { url: targetUrl });
      } else {
        await chrome.tabs.create({ url: targetUrl, active: true });
      }
      break;
    case 'option': // New tab, background
      await chrome.tabs.create({ url: targetUrl, active: false });
      break;
    default:
      await chrome.tabs.create({ url: targetUrl, active: true });
      break;
  }

  return { ok: true };
}
