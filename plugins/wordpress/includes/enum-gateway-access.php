<?php
/**
 * Closed set of internal states.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

enum Gateway_Access {
	// Constraint: only manifest and representation 401s revoke; any visitor can hit the probe path.
	case Revocable;
	case Credential;
	// Constraint: discovery files come from public backend URLs; the key never goes to them.
	case Public;
}
