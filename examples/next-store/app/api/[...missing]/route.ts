// An unknown /api URL answers the JSON error of the other routes, not the HTML 404 of the pages.
import { apiError } from '../api-error';

export function GET(): Response {
  return apiError(404, 'Unknown API route');
}
