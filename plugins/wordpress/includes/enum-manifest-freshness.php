<?php
/**
 * Closed set of wire values.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

enum Manifest_Freshness: string {
	case Fresh   = 'fresh';
	case Stale   = 'stale';
	case Expired = 'expired';
}
