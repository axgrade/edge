import { AxgradeHead } from '@axgrade/edge-next';
import type { Metadata } from 'next';
import { pageTitle, site } from '../site';

export const metadata: Metadata = {
  title: pageTitle('Privacy'),
  description: `What the ${site.name} site collects and what it does not.`,
  alternates: { canonical: '/privacy' },
};

// Describes only what this store's code and @axgrade/edge-next do; update it when either changes.
export default function Privacy() {
  return (
    <section>
      <AxgradeHead path={'/privacy'} />
      <h1>Privacy</h1>
      <p>
        This page describes what the code of this site does. The company that
        hosts the site may keep its own request logs, which this page does not
        cover.
      </p>
      <h2>What we do not collect</h2>
      <p>
        The site has no accounts, no checkout and no forms, so it never asks for
        your name, address or payment details. Its code sets no cookies and
        loads no analytics or advertising scripts.
      </p>
      {site.hasAgentFiles ? (
        <>
          <h2>Visits by AI agents</h2>
          <p>
            The site uses AxGrade to serve AI agents and to count their visits.
            A visit is counted when a request identifies itself as an AI agent
            or crawler, or asks for the markdown version of a page or for a file
            made for agents. A person reading the pages in a browser is not
            counted.
          </p>
          <p>
            Visits are added up per minute before they are sent to AxGrade. Each
            count carries the kind of agent and, when known, its name and
            operator; the page path without its query; the format served; the
            response status; the bytes sent; and the number of visits. It
            carries no IP address, User-Agent, cookie or query string.
          </p>
          <h2>Messages to the MCP server</h2>
          <p>
            What an agent sends to <code>/mcp</code> is relayed to AxGrade,
            which answers it: the message itself, the headers the protocol
            needs, the User-Agent that names the agent and, if the agent sends
            one, its Bearer token. Cookies are not relayed.
          </p>
        </>
      ) : null}
      <h2>Email</h2>
      <p>
        If you write to <a href={`mailto:${site.email}`}>{site.email}</a>, we
        receive your address and what you write. Use the same address for
        questions about this page.
      </p>
    </section>
  );
}
