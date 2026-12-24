#!/usr/bin/env bash
set -euo pipefail

REPO="${HERDR_SYNC_REPO:-$HOME/oh_my_herdr}"
APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
BIN_DIR="$HOME/.local/bin"
LINKS_ONLY=0
[[ "${1:-}" == "--links-only" ]] && LINKS_ONLY=1

BACKUP="$HOME/.config/herdr-app-backup-sync-$(date '+%Y%m%d_%H%M%S')"
backed_up=0

backup_path() {
  local target="$1"
  local rel="${target#$APP_HOME/}"
  if [[ "$LINKS_ONLY" -eq 1 ]]; then
    return
  fi
  mkdir -p "$BACKUP/$(dirname "$rel")"
  mv "$target" "$BACKUP/$rel"
  backed_up=1
}

link_item() {
  local src="$1"
  local dst="$2"
  mkdir -p "$(dirname "$dst")"
  if [[ -L "$dst" ]]; then
    if [[ "$(readlink "$dst")" == "$src" ]]; then
      return
    fi
    ln -sfn "$src" "$dst"
    return
  fi
  if [[ -e "$dst" ]]; then
    if [[ "$LINKS_ONLY" -eq 1 ]]; then
      echo "WARN: skipping existing non-symlink: $dst" >&2
      return
    fi
    backup_path "$dst"
  fi
  ln -s "$src" "$dst"
}

# Link top-level config files
for f in keys.json settings.json; do
  [[ -f "$REPO/$f" ]] && link_item "$REPO/$f" "$APP_HOME/$f"
done

# Link layouts
for f in "$REPO"/layouts/*.json; do
  [[ -f "$f" ]] || continue
  link_item "$f" "$APP_HOME/layouts/$(basename "$f")"
done

# Link custom mods
for d in "$REPO"/mods/*; do
  [[ -d "$d" ]] || continue
  link_item "$d" "$APP_HOME/mods/$(basename "$d")"
done

# Link CLI helpers
mkdir -p "$BIN_DIR"
ln -sfn "$REPO/scripts/herdr-sync" "$BIN_DIR/herdr-sync"
ln -sfn "$REPO/scripts/herdr-open-terminal" "$BIN_DIR/herdr-open-terminal"

if [[ "$backed_up" -eq 1 ]]; then
  echo "Backup saved to: $BACKUP"
fi
echo "Linked $REPO -> $APP_HOME"
