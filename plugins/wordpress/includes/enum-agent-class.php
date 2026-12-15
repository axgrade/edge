<?php
/**
 * Closed set of wire values.
 *
 * @package AxGrade\Edge
 */

namespace AxGrade\Edge;

// Constraint: the backend's AgentOperatorClass values, also used by manifest.classifiedAgentOptIn.
enum Agent_Class: string {
	case TrainingCrawler = 'training_crawler';
	case SearchCrawler   = 'search_crawler';
	case AssistantUser   = 'assistant_user';
	case Other           = 'other';
}
