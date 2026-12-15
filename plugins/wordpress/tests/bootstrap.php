<?php
/**
 * PHPUnit bootstrap: WordPress fakes, then the plugin as WordPress loads it.
 *
 * @package AxGrade\Edge\Tests
 */

define( 'ABSPATH', __DIR__ . '/' );
define( 'DB_NAME', 'axgrade_edge_test' );
define( 'AXGRADE_EDGE_TEST_RESET', true );

require_once __DIR__ . '/../vendor/autoload.php';
require_once __DIR__ . '/support/wordpress-fake.php';
require_once __DIR__ . '/support/runtime-fake.php';
require_once __DIR__ . '/../axgrade-edge.php';
require_once __DIR__ . '/support/enum-gateway-fault.php';
require_once __DIR__ . '/support/class-fake-gateway.php';
require_once __DIR__ . '/support/class-memory-visit-buffer.php';
require_once __DIR__ . '/support/class-recording-wpdb.php';
require_once __DIR__ . '/support/class-edge-test-case.php';
