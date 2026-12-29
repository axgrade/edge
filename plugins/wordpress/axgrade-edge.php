<?php
/**
 * Plugin Name:       AxGrade Edge
 * Description:       Serves the AxGrade agent-ready version of your site (negotiated markdown and discovery files) on your own domain. Any failure falls back to your normal pages.
 * Version:           0.1.0
 * Requires at least: 6.2
 * Requires PHP:      8.1
 * Author:            AxGrade
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       axgrade-edge
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

require_once __DIR__ . '/includes/enum-agent-class.php';
require_once __DIR__ . '/includes/enum-agent-level.php';
require_once __DIR__ . '/includes/enum-agent-visit-representation.php';
require_once __DIR__ . '/includes/enum-representation-format.php';
require_once __DIR__ . '/includes/enum-gateway-access.php';
require_once __DIR__ . '/includes/enum-manifest-freshness.php';
require_once __DIR__ . '/includes/enum-decision-kind.php';
require_once __DIR__ . '/includes/class-contract.php';
require_once __DIR__ . '/includes/gateway-input.php';
require_once __DIR__ . '/includes/request-path.php';
require_once __DIR__ . '/includes/agent-signals.php';
require_once __DIR__ . '/includes/runtime.php';
require_once __DIR__ . '/includes/class-config.php';
require_once __DIR__ . '/includes/class-edge-request.php';
require_once __DIR__ . '/includes/class-edge-response.php';
require_once __DIR__ . '/includes/class-visit.php';
require_once __DIR__ . '/includes/class-decision.php';
require_once __DIR__ . '/includes/class-gateway-reply.php';
require_once __DIR__ . '/includes/class-gateway-client.php';
require_once __DIR__ . '/includes/class-discovery-file.php';
require_once __DIR__ . '/includes/class-step-aside-signal.php';
require_once __DIR__ . '/includes/class-step-aside.php';
require_once __DIR__ . '/includes/class-manifest.php';
require_once __DIR__ . '/includes/head-links.php';
require_once __DIR__ . '/includes/class-operator-directory.php';
require_once __DIR__ . '/includes/class-manifest-store.php';
require_once __DIR__ . '/includes/class-negotiation.php';
require_once __DIR__ . '/includes/class-loaded-representation.php';
require_once __DIR__ . '/includes/class-representation-loader.php';
require_once __DIR__ . '/includes/class-visit-aggregate.php';
require_once __DIR__ . '/includes/class-visit-buffer.php';
require_once __DIR__ . '/includes/class-visit-telemetry.php';
require_once __DIR__ . '/includes/class-markdown-responder.php';
require_once __DIR__ . '/includes/class-probe-responder.php';
require_once __DIR__ . '/includes/class-discovery-responder.php';
require_once __DIR__ . '/includes/class-mcp-relay.php';
require_once __DIR__ . '/includes/class-origin-reporter.php';
require_once __DIR__ . '/includes/class-mcp-origin-reporter.php';
require_once __DIR__ . '/includes/class-discovery-origin-reporter.php';
require_once __DIR__ . '/includes/class-edge-handler.php';
require_once __DIR__ . '/includes/class-cache-compatibility.php';
require_once __DIR__ . '/includes/class-automatic-mode.php';
require_once __DIR__ . '/includes/class-key-vault.php';
require_once __DIR__ . '/includes/class-state-cleaner.php';
require_once __DIR__ . '/includes/class-settings-page.php';
require_once __DIR__ . '/includes/class-plugin.php';

Plugin::boot( __FILE__ );
