// ============================================================
// Giant Omnibar – Options Script
// ============================================================
(() => {
  'use strict';

  let settings = null;
  let saveTimeout = null;

  const $ = (sel) => document.querySelector(sel);

  // ── Load ────────────────────────────────────────────────
  async function load() {
    const stored = await chrome.storage.sync.get('settings');
    settings = stored.settings || getDefaults();
    render();
  }

  function getDefaults() {
    return {
      titlePosition: 'right',
      candidateCount: 7,
      titleMaxLength: 40,
      initialValue: 'currentUrl',
      uiSize: 'medium',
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
  }

  // ── Render ──────────────────────────────────────────────
  function render() {
    $('#titlePosition').value = settings.titlePosition;
    $('#candidateCount').value = String(settings.candidateCount);
    $('#titleMaxLength').value = String(settings.titleMaxLength === Infinity ? 'unlimited' : settings.titleMaxLength);
    $('#uiSize').value = settings.uiSize || 'medium';
    $('#initialValue').value = settings.initialValue;
    $('#sourceHistory').checked = settings.sourceHistory;
    $('#sourceBookmarks').checked = settings.sourceBookmarks;
    $('#sourceTabs').checked = settings.sourceTabs;
    renderEngines();
  }

  function renderEngines() {
    const tbody = $('#enginesBody');
    tbody.innerHTML = settings.searchEngines.map((e, i) => `
      <tr data-index="${i}">
        <td><input type="text" class="eng-shortcut" value="${esc(e.shortcut)}" data-field="shortcut" /></td>
        <td><input type="text" class="eng-name" value="${esc(e.name)}" data-field="name" /></td>
        <td><input type="text" class="eng-template" value="${esc(e.urlTemplate)}" data-field="urlTemplate" /></td>
        <td style="text-align:center"><input type="checkbox" class="eng-enabled" ${e.enabled ? 'checked' : ''} data-field="enabled" /></td>
        <td><button class="btn-icon eng-delete" title="Delete">×</button></td>
      </tr>
    `).join('');

    // Bind engine field changes
    tbody.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('change', onEngineChange);
      inp.addEventListener('input', onEngineChange);
    });

    // Delete buttons
    tbody.querySelectorAll('.eng-delete').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const row = e.target.closest('tr');
        const idx = parseInt(row.dataset.index, 10);
        settings.searchEngines.splice(idx, 1);
        renderEngines();
        scheduleSave();
      });
    });
  }

  function onEngineChange(e) {
    const row = e.target.closest('tr');
    const idx = parseInt(row.dataset.index, 10);
    const field = e.target.dataset.field;
    if (!field) return;
    if (field === 'enabled') {
      settings.searchEngines[idx].enabled = e.target.checked;
    } else {
      settings.searchEngines[idx][field] = e.target.value;
    }
    scheduleSave();
  }

  // ── Field change handlers ───────────────────────────────
  function bindFields() {
    $('#titlePosition').addEventListener('change', (e) => {
      settings.titlePosition = e.target.value;
      scheduleSave();
    });
    $('#candidateCount').addEventListener('change', (e) => {
      settings.candidateCount = parseInt(e.target.value, 10);
      scheduleSave();
    });
    $('#titleMaxLength').addEventListener('change', (e) => {
      const val = e.target.value;
      settings.titleMaxLength = val === 'unlimited' ? Infinity : parseInt(val, 10);
      scheduleSave();
    });
    $('#uiSize').addEventListener('change', (e) => {
      settings.uiSize = e.target.value;
      scheduleSave();
    });
    $('#initialValue').addEventListener('change', (e) => {
      settings.initialValue = e.target.value;
      scheduleSave();
    });
    $('#sourceHistory').addEventListener('change', (e) => {
      settings.sourceHistory = e.target.checked;
      scheduleSave();
    });
    $('#sourceBookmarks').addEventListener('change', (e) => {
      settings.sourceBookmarks = e.target.checked;
      scheduleSave();
    });
    $('#sourceTabs').addEventListener('change', (e) => {
      settings.sourceTabs = e.target.checked;
      scheduleSave();
    });

    // Add engine
    $('#addEngine').addEventListener('click', () => {
      settings.searchEngines.push({
        id: `custom-${Date.now()}`,
        name: '',
        shortcut: '',
        urlTemplate: 'https://example.com/search?q=%s',
        enabled: true,
      });
      renderEngines();
      scheduleSave();
    });
  }

  // ── Save ────────────────────────────────────────────────
  function scheduleSave() {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(save, 400);
  }

  async function save() {
    // Serialise Infinity → 'unlimited' for storage
    const toStore = { ...settings };
    if (toStore.titleMaxLength === Infinity) {
      toStore.titleMaxLength = 'unlimited';
    }
    await chrome.storage.sync.set({ settings: toStore });
    showToast();
  }

  function showToast() {
    const toast = $('#toast');
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 1500);
  }

  // ── Utils ───────────────────────────────────────────────
  function esc(str) {
    return (str || '').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ── Init ────────────────────────────────────────────────
  load();
  bindFields();
})();
