# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Giant Omnibar is a Chrome extension (Manifest V3) that provides an Alfred-style keyboard-driven omnibar overlay. Toggle with `Cmd+Shift+L` (Mac) / `Ctrl+Shift+L`. It searches across browser history, bookmarks, open tabs, and configurable search engines.

## Development

No build step — plain JS/CSS loaded directly by Chrome. To develop:
1. Go to `chrome://extensions`, enable Developer Mode
2. "Load unpacked" → select the `giant-omnibar/` subdirectory
3. After code changes, click the reload button on the extension card

No tests, no linter, no package manager.

## Architecture

All source lives in `giant-omnibar/`:

- **`background.js`** — Service worker. Handles settings persistence (`chrome.storage.sync`), candidate search/scoring (history, bookmarks, tabs, URL detection, search engine shortcuts), and action execution (open URL, switch tab, new tab).
- **`content.js`** — Injected into all pages. Builds the overlay DOM, handles keyboard navigation (arrow keys, Tab, Escape, modifier+Enter), debounced search via messages to background, and candidate rendering. Self-contained IIFE.
- **`content.css`** — All overlay styling.
- **`options.html` / `options.js`** — Settings page for title position, candidate count, data sources, and search engine management.
- **`manifest.json`** — Permissions: `activeTab`, `history`, `bookmarks`, `tabs`, `storage`.

## Key Patterns

- Content↔Background communication is message-based (`chrome.runtime.sendMessage`). Message types: `GET_SETTINGS`, `SAVE_SETTINGS`, `SEARCH_CANDIDATES`, `EXECUTE_ACTION`, `GET_CURRENT_TAB`.
- URL detection and normalization logic (`looksLikeUrl`, `normaliseUrl`) is duplicated in both `background.js` and `content.js` — keep them in sync.
- Candidate scoring happens in `background.js:scoreCandidate()`. Sort order: input-url → search-shortcut → scored results → search-default.
- Enter key alone is disabled; actions require modifier keys (Shift/Cmd/Option + Enter).
