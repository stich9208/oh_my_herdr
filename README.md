# oh_my_herdr

Herdr desktop app (`herdr-app`) shared layouts, custom mods, keybindings, and settings.

## What is synced
- `layouts/*.json` (e.g. `my-main.json`)
- `mods/*` (custom mods)
- `keys.json`
- `settings.json`

Machine-specific files (`view.json`, `window.json`, `shared.json`, `data/`, `telemetry/`, `herdr-app.sock`, `layouts/.state/`) are intentionally **not** synced.

## Setup on a new Mac
```bash
git clone git@github-personal:stich9208/oh_my_herdr.git ~/oh_my_herdr
~/oh_my_herdr/scripts/install.sh
```

## Bidirectional sync
Click the **Sync** button in the bottom-left sidebar footer, or run:
```bash
herdr-sync --all
```
This syncs this Mac with GitHub, then runs the same sync on every other Mac connected in Herdr.
`herdr-sync` alone syncs only this Mac.

## Open workspace in standalone terminal
Right-click any workspace in the sidebar:
- **Open in Terminal** — opens the workspace's active terminal via `hc attach` in a standalone terminal window.
- **Terminal app** — choose the per-machine terminal app (`Auto`, `Ghostty`, `iTerm2`, `WezTerm`, `Kitty`, `Alacritty`, `Terminal`; auto-detects installed apps on each Mac).
