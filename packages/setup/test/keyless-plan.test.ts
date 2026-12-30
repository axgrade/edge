import { describe, expect, it } from 'vitest';
import { planSetup, type SetupRefusal } from '../src/index.js';
import {
  afterApplying,
  contentIn,
  filesOf,
  HOST,
  middlewareWith,
  nextSite,
  planOf,
  vercelSite,
} from './support/repositories.js';

const FILE = 'middleware.ts';
const KEYLESS = { installation: 'inst_1', domainProof: 'axgrade-domain=abc' };
const WRITTEN = `{ hosts: ['${HOST}'], installation: 'inst_1', domainProof: 'axgrade-domain=abc' }`;
const KEY_VARIABLE = { name: 'AXGRADE_EDGE_KEY', isSecret: true };

function refusalWith(installation?: string): SetupRefusal {
  const outcome = planSetup({
    files: filesOf({ 'package.json': '{}' }),
    hosts: [HOST],
    installation,
  });

  if (!('reason' in outcome)) {
    throw new Error('Planned');
  }

  return outcome;
}

describe('a plan with an installation', () => {
  it('writes it in a new Next.js middleware and asks for no variable', () => {
    const plan = planOf(nextSite(), KEYLESS);

    expect(contentIn(plan, FILE)).toContain(
      `withAxgrade(undefined, ${WRITTEN})`,
    );

    expect(plan.variables).toEqual([]);
  });

  it('writes it around the middleware the site has', () => {
    const site = middlewareWith("'/:path*'");

    const plan = planOf(site, KEYLESS);

    expect(contentIn(plan, FILE)).toContain(`, ${WRITTEN})`);
    expect(plan.variables).toEqual([]);
  });

  it('writes it in the Vercel middleware', () => {
    const plan = planOf(vercelSite(), KEYLESS);

    expect(contentIn(plan, FILE)).toContain(
      `createVercelMiddleware(process.env, ${WRITTEN});`,
    );

    expect(plan.variables).toEqual([]);
  });

  it.each([nextSite(), vercelSite()])(
    'does not change once installed',
    (site) => {
      const installed = afterApplying(site, planOf(site, KEYLESS));

      const again = planOf(installed, KEYLESS);

      expect(again.files).toEqual([]);
      expect(again.variables).toEqual([]);
    },
  );

  it('still asks for the key when the installed file was written for one', () => {
    const site = nextSite();
    const installed = afterApplying(site, planOf(site));

    const plan = planOf(installed, KEYLESS);

    expect(plan.files).toEqual([]);
    expect(plan.variables).toEqual([KEY_VARIABLE]);
  });

  it('names no key in the manual steps of a refusal', () => {
    const keyless = refusalWith('inst_1').manualSteps.join(' ');

    expect(keyless).not.toContain(KEY_VARIABLE.name);
    expect(keyless).toContain('installation');
    expect(refusalWith().manualSteps.join(' ')).toContain(KEY_VARIABLE.name);
  });
});

describe('a plan with the domain proof alone', () => {
  it('writes the proof and still asks for the key', () => {
    const plan = planOf(vercelSite(), { domainProof: 'proof' });

    expect(contentIn(plan, FILE)).toContain(
      `{ hosts: ['${HOST}'], domainProof: 'proof' }`,
    );

    expect(plan.variables).toEqual([KEY_VARIABLE]);
  });
});

describe('security', () => {
  it('keeps a value inside its string, whatever it contains', () => {
    const plan = planOf(vercelSite(), {
      installation: 'inst_1',
      domainProof: "a'\\\r\n; alert(1)",
    });

    expect(contentIn(plan, FILE)).toContain(
      String.raw`domainProof: 'a\'\\\r\n; alert(1)' }`,
    );
  });
});
