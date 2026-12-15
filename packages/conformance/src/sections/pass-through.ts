import { beforeEach, describe, it } from 'vitest';
import { GUIDE_PATH, ORIGIN_PATH } from '../defaults.js';
import { HttpMethod } from '../enums/http-method.enum.js';
import {
  formRequest,
  htmlRequest,
  markdownRequest,
} from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

const WRITE_METHODS = [
  HttpMethod.Post,
  HttpMethod.Put,
  HttpMethod.Patch,
  HttpMethod.Delete,
];

const ORIGIN_STATUS_PATHS = [
  ORIGIN_PATH.redirect,
  ORIGIN_PATH.notFound,
  ORIGIN_PATH.serverError,
];

export function describePassThrough({
  adapter,
  checks,
}: ConformanceSuite): void {
  describe('pass-through outside the manifest', () => {
    beforeEach(() => adapter.prepareManifest());

    it('passes POST, PUT, PATCH and DELETE through unchanged, even on an approved path asking for markdown', async () => {
      await checks.passesThrough(
        WRITE_METHODS.map((method) => formRequest(method, GUIDE_PATH)),
      );
    });

    it('passes a GET outside the manifest through unchanged, query string included', async () => {
      await checks.passesThrough([markdownRequest(ORIGIN_PATH.outside)]);
    });

    it('passes redirects, client errors and server errors through with their status', async () => {
      await checks.passesThrough(ORIGIN_STATUS_PATHS.map(markdownRequest));
    });

    it('passes a binary asset through byte for byte', async () => {
      await checks.passesThrough([htmlRequest(ORIGIN_PATH.asset)]);
    });
  });
}
