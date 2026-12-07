<div align="center">

<img src="static/images/icons/icon-128x128.png" alt="The Scroll Gambit" width="64">

# The Scroll Gambit

[![Chrome Web Store](https://img.shields.io/badge/Chrome-Web%20Store-blue?logo=google-chrome)](https://chromewebstore.google.com/detail/chess-instead-of-posts/jaagjgijdgnpfmmjnkdeianmmhebfglf)
[![Firefox Add-ons](https://img.shields.io/badge/Firefox-Add%20ons-orange?logo=firefox)](https://addons.mozilla.org/en-US/firefox/addon/chess-instead-of-posts)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

*Sacrifice your feed. Sharpen your mind.*

</div>

---

## What it does

**The Scroll Gambit** replaces distracting social media home feeds with a daily chess tactic matched to your Glicko-2 rating—while keeping messages, profiles, search, and direct links untouched.

## Supported Platforms

| Platform | Blocked Feed | Left Untouched |
|----------|--------------|----------------|
| **LinkedIn** | `/feed` | Profiles, jobs, messaging, single post links |
| **X (Twitter)** | `/home` | Profiles, bookmarks, DMs, search, threads |
| **Facebook** | `/` | Groups, messages, marketplace, profiles |
| **Instagram** | `/` | Direct messages, profiles, individual posts |
| **Reddit** | `/`, `/r/popular`, `/r/all`, `/hot`, `/best` | Subreddits (`/r/...`), post threads, search |
| **YouTube** | `/` | Videos (`/watch`), search, channels, playlists |

Every platform can be toggled on or off individually—and live without reloading—from the extension popup.

## Features

- **Adaptive & Shared Puzzles:** Match tactics to your live Glicko-2 rating or play the same daily puzzle as everyone else, plus unrated bonus puzzles after you finish.
- **Click-to-Move & Drag-and-Drop:** Play smoothly on trackpad or mouse, with hints, board flip, and 3 live board themes (*Club Green*, *Walnut*, *Editorial*).
- **Zero-Flash, React-Safe Blocking:** Feeds, sidebars, Shorts/Stories, and sort/composer clutter are hidden immediately at `document_start` via attribute-gated CSS—never mutating React/Polymer DOM trees, and restoring instantaneously when paused.
- **Analytics Popup:** Interactive hover-scrubbing rating curve, 8 progression tiers (*Beginner* → *Grandmaster*), streak tracking, 18-week activity heatmap, and solve-speed breakdown in light & dark modes.
- **Zen Mode:** Full-screen distraction-free dark board (`Esc` to exit).
- **100% Local & Free:** Zero telemetry, no account required, all stats stay in `chrome.storage.local`.

## Installation

- **[Chrome Web Store](https://chromewebstore.google.com/detail/chess-instead-of-posts/jaagjgijdgnpfmmjnkdeianmmhebfglf)**
- **[Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/chess-instead-of-posts)**

<details>
<summary><strong>Install from source</strong></summary>

1. Clone this repository
2. Open `chrome://extensions/` and enable **Developer mode**
3. Click **Load unpacked** and select this folder

</details>

## Contributing

Issues and pull requests are welcome. Licensed under [MIT](./LICENSE).
