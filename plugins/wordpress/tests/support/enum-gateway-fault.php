<?php
/**
 * Faults the fake gateway can play.
 *
 * @package AxGrade\Edge\Tests
 */

namespace AxGrade\Edge\Tests;

enum Gateway_Fault {
	case Down;
	case ServerError;
	case RateLimited;
	case BadRequest;
	case Garbage;
	case Revoked;
	case ForeignTenant;
	case ForeignGeneration;
	case ManifestUnavailable;
	case NotModified;
}
