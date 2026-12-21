#!/bin/sh
# Runs the edge conformance suite over HTTP against the Worker release bundle on workerd, then stops workerd.
# Usage (from the repository root): sh e2e/cloudflare/run.sh
set -eu

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
control=http://127.0.0.1:8788

pnpm --dir "$root" --filter '@axgrade/e2e-cloudflare^...' build

node "$here/serve.mjs" &
server=$!

trap 'kill "$server" 2>/dev/null && wait "$server" || true' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# The control server listens once workerd serves the Worker; any HTTP answer means ready.
attempt=1
until curl -s -o /dev/null "$control/"; do
	if [ "$attempt" -ge 30 ]; then
		exit 1
	fi
	attempt=$((attempt + 1))
	sleep 1
done

node "$root/packages/conformance/dist/cli.js" --profile html-rewriter http://127.0.0.1:8787 "$control/_axgrade/test/reset"
