<?php
/**
 * Uninstall: removes every option, transient and table the plugin created.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

require_once __DIR__ . '/includes/enum-gateway-access.php';
require_once __DIR__ . '/includes/enum-manifest-freshness.php';
require_once __DIR__ . '/includes/class-contract.php';
require_once __DIR__ . '/includes/gateway-input.php';
require_once __DIR__ . '/includes/runtime.php';
require_once __DIR__ . '/includes/class-gateway-client.php';
require_once __DIR__ . '/includes/class-step-aside.php';
require_once __DIR__ . '/includes/class-manifest-store.php';
require_once __DIR__ . '/includes/class-visit-buffer.php';
require_once __DIR__ . '/includes/class-visit-telemetry.php';
require_once __DIR__ . '/includes/class-key-vault.php';
require_once __DIR__ . '/includes/class-settings-page.php';
require_once __DIR__ . '/includes/class-state-cleaner.php';
require_once __DIR__ . '/includes/class-plugin.php';

for_each_site( ( new State_Cleaner() )->drop_everything( ... ) );
