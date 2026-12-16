#!/bin/sh
# Runs the edge conformance suite over HTTP against the Netlify edge function on Deno, then stops Deno.
# Usage (from the repository root): sh e2e/netlify/run.sh
set -eu

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
control=http://127.0.0.1:8889

pnpm --dir "$root" --filter '@axgrade/e2e-netlify^...' build

node "$here/serve.mjs" &
server=$!

trap 'kill "$server" 2>/dev/null && wait "$server" || true' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# The control server listens once Deno serves the edge function; any HTTP answer means ready.
attempt=1
until curl -s -o /dev/null "$control/"; do
	if [ "$attempt" -ge 30 ]; then
		exit 1
	fi
	attempt=$((attempt + 1))
	sleep 1
done

node "$root/packages/conformance/dist/cli.js" http://127.0.0.1:8888 "$control/_axgrade/test/reset"
