#!/bin/sh
# PostToolUse(Edit|Write) adapter: formats the edited file so later edits match what verify expects.
# Fast path (~0.1 s): local prettier binary, single file, respects .prettierignore. Never blocks.
input="$(cat)"
file="$(printf '%s' "$input" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)"
case "$file" in
  *.ts|*.mts|*.mjs|*.cjs|*.js|*.json|*.md|*.yml|*.yaml) ;;
  *) exit 0 ;;
esac
root="$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0
[ -x "$root/node_modules/.bin/prettier" ] && [ -f "$file" ] || exit 0
"$root/node_modules/.bin/prettier" --write --log-level silent --ignore-path "$root/.prettierignore" "$file" >/dev/null 2>&1 || true
exit 0
