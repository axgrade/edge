#!/bin/sh
# Stop adapter: before the agent finishes, run the static gate on its changes.
# `stop-verify.sh snapshot` (SessionStart) records the tree the session started from, so a stop is skipped
# when the session changed nothing since then or since its last stop, even over someone else's uncommitted work.
# Also skips when nothing in packages, tools or contracts changed or when the same diff already passed (cache in .agent-state/).
# On failure, blocks the stop once per diff and returns the failure tail as the reason.
session_id="$(node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(String(JSON.parse(s).session_id??""))}catch{}})' 2>/dev/null | tr -cd 'A-Za-z0-9_-')"
root="$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0
cd "$root" || exit 0
[ "${AGENT_STOP_VERIFY:-1}" = "0" ] && exit 0
mkdir -p .agent-state
fingerprint() { { git diff HEAD; git ls-files --others --exclude-standard | xargs cat 2>/dev/null; } | git hash-object --stdin; }
seen=".agent-state/.verify-seen-${session_id:-none}"

if [ "$1" = "snapshot" ]; then
  find .agent-state -name '.verify-seen-*' -mtime +7 -delete 2>/dev/null
  [ -n "$session_id" ] && [ ! -f "$seen" ] && fingerprint > "$seen"
  exit 0
fi

current="$(fingerprint)"
[ -n "$session_id" ] && [ "$(cat "$seen" 2>/dev/null)" = "$current" ] && exit 0
remember() { [ -n "$session_id" ] && fingerprint > "$seen"; fingerprint > "$1"; }
changes="$( { git diff HEAD --name-only; git ls-files --others --exclude-standard; } 2>/dev/null | grep -E '^(packages|tools|contracts)/' )"
[ -n "$changes" ] || exit 0
[ "$(cat .agent-state/.verify-ok 2>/dev/null)" = "$current" ] && exit 0
[ "$(cat .agent-state/.verify-blocked 2>/dev/null)" = "$current" ] && exit 0
# verify may reformat files, so fingerprints are taken after it runs.
# Scope = this session's uncommitted work (same as the change detection above), not the whole branch.
started="$(date +%s)"
if output="$(AGENT_BASE_REF="${AGENT_BASE_REF:-HEAD}" node tools/agent/verify.mjs 2>&1)"; then
  # Constraint: one line per run, to size the hook timeout from measured durations.
  echo "$(date -u +%FT%TZ) pass $(( $(date +%s) - started ))s" >> .agent-state/verify-timings.log
  remember .agent-state/.verify-ok
  exit 0
fi
echo "$(date -u +%FT%TZ) fail $(( $(date +%s) - started ))s" >> .agent-state/verify-timings.log
remember .agent-state/.verify-blocked
REASON="pnpm verify failed on your changes. Fix what you can; a protected-file integrity failure needs a human (AGENT_ALLOW_PROTECTED=1): report it and stop, never work around it.
$(printf '%s' "$output" | tail -n 30)" node -e 'process.stdout.write(JSON.stringify({ decision: "block", reason: process.env.REASON }))'
exit 0
