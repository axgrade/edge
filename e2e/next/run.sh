#!/bin/sh
# Runs the edge conformance suite over HTTP against a sample Next.js app on `next start`, then stops it.
# Usage (from the repository root): sh e2e/next/run.sh
set -eu

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
control=http://127.0.0.1:8788

# The values the conformance CLI prints; the build and the server both read them.
export AXGRADE_EDGE_KEY=axge_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa_Y29uZm9ybWFuY2UtYQ
export AXGRADE_EDGE_GATEWAY_URL=http://127.0.0.1:4802
export ORIGIN_URL=http://127.0.0.1:4801
export NEXT_TELEMETRY_DISABLED=1

pnpm --dir "$root" --filter '@axgrade/e2e-next^...' build
(cd "$here" && pnpm exec next build)

node "$here/serve.mjs" &
server=$!

trap 'kill "$server" 2>/dev/null && wait "$server" || true' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# The control server listens once `next start` is ready; any HTTP answer means ready.
attempt=1
until curl -s -o /dev/null "$control/"; do
	if [ "$attempt" -ge 30 ]; then
		exit 1
	fi
	attempt=$((attempt + 1))
	sleep 1
done

node "$root/packages/conformance/dist/cli.js" http://127.0.0.1:8787 "$control/_axgrade/test/reset" --profile middleware-origin-link
