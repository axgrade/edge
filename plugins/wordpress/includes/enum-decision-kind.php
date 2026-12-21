<?php
/**
 * Closed set of wire values.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

enum Decision_Kind: string {
	case PassThrough = 'passthrough';
	case Respond     = 'respond';
	case Alternate   = 'alternate';
	// Order: a discovery file is decided once WordPress has answered 404 for its path.
	case File = 'file';
	// Order: /mcp is relayed once WordPress has answered 404 for it.
	case Mcp = 'mcp';
}
