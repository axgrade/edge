#!/bin/sh
# Runs the edge conformance suite over HTTP against the Node host on real Node, once per framework (Express, Koa,
# Fastify), each with its own server; fails if any run fails.
# Usage (from the repository root): sh e2e/node/run.sh
set -eu

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
control=http://127.0.0.1:8788

pnpm --dir "$root" --filter '@axgrade/e2e-node^...' build

server=
stop() {
	if [ -n "$server" ]; then
		kill "$server" 2>/dev/null && wait "$server" || true
		server=
	fi
}

trap stop EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

for framework in express koa fastify; do
	echo "== $framework =="
	node "$here/serve.mjs" "$framework" &
	server=$!

	# The control server listens once the site does; any HTTP answer means ready.
	attempt=1
	until curl -s -o /dev/null "$control/"; do
		if [ "$attempt" -ge 30 ]; then
			exit 1
		fi
		attempt=$((attempt + 1))
		sleep 1
	done

	node "$root/packages/conformance/dist/cli.js" http://127.0.0.1:8787 "$control/_axgrade/test/reset"
	stop
done
