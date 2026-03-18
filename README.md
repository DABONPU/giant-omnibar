# Giant Omnibar

Alfred-style omnibar overlay for Chrome. Big text, keyboard-driven, URL-first.

Chrome's default omnibar is small and hard to read. Giant Omnibar gives you a large, centered overlay that puts URL editing front and center — with history, bookmarks, open tabs, and search engine shortcuts all in one place.

## Why

- Chrome's address bar text is tiny
- Editing URLs by hand is awkward in a small bar
- Switching between history, bookmarks, and tabs requires different UIs
- Japanese IME users suffer from accidental Enter key navigation

Giant Omnibar solves all of these.

## Features

- **Large overlay** — center-fixed, Alfred-dark aesthetic, big monospace text
- **URL-first design** — URL is the primary display; titles are secondary
- **Unified search** — history, bookmarks, open tabs, and custom search engines in one list
- **Smart matching** — URL prefix > host prefix > URL contains > title prefix > title contains
- **Safe execution** — Enter alone does nothing (IME-safe); requires modifier keys
- **Search engine shortcuts** — `g query`, `yt query`, `gh query`, etc.
- **Tab switching** — select an open tab candidate to jump to it directly
- **Configurable** — title position, candidate count, data sources, custom search engines

## Keyboard

| Key | Action |
|---|---|
| `Cmd+Shift+L` | Toggle omnibar (configurable in `chrome://extensions/shortcuts`) |
| `Shift+Enter` | Open in new tab (active) / Switch to tab |
| `Cmd+Enter` | Open in current tab |
| `Option+Enter` | Open in background tab |
| `Arrow Up/Down` | Navigate candidates |
| `Tab` / `Shift+Tab` | Navigate candidates |
| `Escape` | Close |

> `Enter` alone is intentionally disabled to prevent accidental navigation during IME composition.

## Install

1. Clone this repo
2. Open `chrome://extensions`
3. Enable **Developer mode**
4. Click **Load unpacked** → select the `giant-omnibar/` subdirectory
5. (Optional) Set your preferred shortcut at `chrome://extensions/shortcuts`

## Default Search Engines

| Shortcut | Engine |
|---|---|
| `g` | Google |
| `yt` | YouTube |
| `gh` | GitHub |
| `am` | Amazon |
| `w` | Wikipedia |

Add, edit, or remove engines in the extension's **Settings** page.

## Settings

Right-click the extension icon → **Options**, or go to `chrome://extensions` → Giant Omnibar → **Details** → **Extension options**.

- **Title position** — right, left, or hidden
- **Candidate count** — 5, 7, or 9
- **Title max length** — 20, 40, 60, or unlimited
- **Initial value** — current URL, empty, or last input
- **Candidate sources** — toggle history, bookmarks, tabs independently

## Permissions

| Permission | Why |
|---|---|
| `activeTab` | Read current tab URL on activation |
| `history` | Search browser history for candidates |
| `bookmarks` | Search bookmarks for candidates |
| `tabs` | List open tabs for switching and candidates |
| `storage` | Persist user settings |

## License

MIT
