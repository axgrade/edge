#!/bin/sh
# Runs the edge conformance suite against the plugin in a WordPress container, then removes the containers.
# Usage (from the repository root): sh plugins/wordpress/tests/conformance/run.sh
set -eu

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../../.." && pwd)
compose() {
	docker compose -f "$here/docker-compose.yml" "$@"
}

pnpm --dir "$root" --filter '@axgrade/edge-conformance...' build

if [ "$(uname -s)" = Linux ]; then
	# Docker Engine maps host.docker.internal to its default bridge, not the host's loopback.
	EDGE_CONFORMANCE_FIXTURE_BIND=$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}')
	: "${EDGE_CONFORMANCE_FIXTURE_BIND:?Docker bridge has no gateway address}"
	export EDGE_CONFORMANCE_FIXTURE_BIND
fi

trap 'compose --profile setup down --volumes --remove-orphans' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

compose up -d --wait --wait-timeout 90 db
compose up -d wordpress caddy

attempt=1
until compose --profile setup run --rm cli wp core is-installed >/dev/null 2>&1 \
	|| compose --profile setup run --rm cli wp core install --url=http://127.0.0.1:8080 --title=Conformance \
		--admin_user=admin --admin_password=conformance --admin_email=admin@example.test --skip-email; do
	if [ "$attempt" -ge 15 ]; then
		exit 1
	fi
	attempt=$((attempt + 1))
	sleep 2
done

compose --profile setup run --rm cli sh -c '
	wp rewrite structure "/%postname%/" --hard >/dev/null &&
	wp plugin activate axgrade-edge &&
	wp eval "if ( ! ( new AxGrade\Edge\Key_Vault() )->save( \"axge_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa_Y29uZm9ybWFuY2UtYQ\", \"http://127.0.0.1:4802\" ) ) { WP_CLI::error( \"Could not configure the conformance gateway.\" ); }"'

node "$root/packages/conformance/dist/cli.js" --profile no-event-stream http://127.0.0.1:8080 \
	http://127.0.0.1:8080/_axgrade/test/reset http://127.0.0.1:8080/_axgrade/test/refresh-manifest
