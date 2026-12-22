import { beforeEach, describe, expect, it } from 'vitest';
import { HEADER, MARKDOWN_CONTENT_TYPE } from '../contract.js';
import { GENERATION, INSTALLATION, PAGE, sha256Hex } from '../defaults.js';
import { AgentClass } from '../enums/agent-class.enum.js';
import { ConformanceProfile } from '../enums/conformance-profile.enum.js';
import { OptedInAgent } from '../enums/opted-in-agent.enum.js';
import { representationBody } from '../fixture-text.js';
import {
  agentMarkdownRequest,
  htmlRequest,
  type VisitorRequest,
} from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

const VARIES_ON_ACCEPT = /\baccept\b/i;
const VARIES_ON_USER_AGENT = /\buser-agent\b/i;

function assistantHtmlRequest(path: string): VisitorRequest {
  const request = htmlRequest(path);

  return {
    ...request,
    headers: {
      ...request.headers,
      [HEADER.accept]: OptedInAgent.Accept,
      [HEADER.userAgent]: OptedInAgent.UserAgent,
    },
  };
}

export function describeOptedInAgents({
  gateway,
  adapter,
  profile,
}: ConformanceSuite): void {
  const body = representationBody({
    pathHash: sha256Hex(OptedInAgent.Path),
    installationId: INSTALLATION.own,
    generationId: GENERATION.current,
  });

  describe('classified agents the manifest opts in (by User-Agent)', () => {
    beforeEach(async () => {
      gateway.serveManifest({
        classifiedAgentOptIn: [AgentClass.AssistantUser],
      });

      await adapter.prepareManifest();
    });

    it('answers an assistant whose Accept does not name text/markdown with the markdown as text/plain, varying on Accept and User-Agent', async () => {
      const response = await adapter.send(
        assistantHtmlRequest(OptedInAgent.Path),
      );

      expect(response.status).toBe(200);

      expect(response.headers.get(HEADER.contentType)).toBe(
        OptedInAgent.ContentType,
      );

      expect(response.headers.get(HEADER.vary)).toMatch(VARIES_ON_ACCEPT);
      expect(response.headers.get(HEADER.vary)).toMatch(VARIES_ON_USER_AGENT);
      expect(await response.text()).toBe(body);
    });

    it('keeps text/markdown for an assistant that names it in Accept', async () => {
      const response = await adapter.send(
        agentMarkdownRequest(OptedInAgent.Path, OptedInAgent.UserAgent),
      );

      expect(response.headers.get(HEADER.contentType)).toBe(
        MARKDOWN_CONTENT_TYPE,
      );

      expect(response.headers.get(HEADER.vary)).toMatch(VARIES_ON_USER_AGENT);
      expect(await response.text()).toBe(body);
    });

    // Constraint: Next.js sets the Vary of every App Router page after the middleware's headers (see the home section).
    if (profile !== ConformanceProfile.Middleware) {
      it("adds Accept and User-Agent to the Vary of an approved page's html for a person", async () => {
        const response = await adapter.send(htmlRequest(PAGE.html));

        expect(response.headers.get(HEADER.vary)).toMatch(VARIES_ON_ACCEPT);
        expect(response.headers.get(HEADER.vary)).toMatch(VARIES_ON_USER_AGENT);
      });
    }
  });
}
