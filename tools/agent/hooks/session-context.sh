#!/bin/sh
# SessionStart adapter: re-injects the task progress note for the current branch
# (written by the agent in .agent-state/<branch>.md) after startup, resume or compaction.
cat >/dev/null
root="$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0
branch="$(git -C "$root" branch --show-current 2>/dev/null | tr '/' '-')"
note="$root/.agent-state/${branch:-detached}.md"
[ -f "$note" ] || exit 0
limit=3500
size="$(wc -c <"$note" | tr -d ' ')"
content="$(head -c "$limit" "$note")"
oversize=""
if [ "$size" -gt "$limit" ]; then
  oversize="WARNING: this note is ${size} chars; only the first ${limit} were injected, so later state is lost. Before other work, move finished history to .agent-state/${branch:-detached}-archive-$(date +%Y-%m-%d).md and rewrite the note to current state only (under ${limit} chars)."
fi
if command -v node >/dev/null 2>&1; then
  NOTE_PATH=".agent-state/${branch:-detached}.md" NOTE="$content" OVERSIZE="$oversize" node -e '
    const warning = process.env.OVERSIZE ? `${process.env.OVERSIZE}\n` : "";
    const text = `${warning}Task progress note (${process.env.NOTE_PATH}); continue from it and keep it updated:\n${process.env.NOTE}`;
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text } }));'
fi
exit 0
