<?php
/**
 * Closed set of wire values.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

// Constraint: the backend's AgentVisitRepresentation values; `ask` is never served by the edge.
enum Agent_Visit_Representation: string {
	case Markdown = 'markdown';
	case Origin   = 'origin';
	case File     = 'file';
}
