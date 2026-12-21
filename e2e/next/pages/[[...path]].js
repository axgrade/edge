// The customer's own pages and files, as a fixture: an SSR page writes what the suite's origin answers, so Next
// handles it as one of the site's pages (middleware headers included). A Pages Router page, because Next adds
// `Vary: rsc, next-router-state-tree, …` to every App Router answer. The discovery routes are more specific.
import { Readable } from 'node:stream';

const BODYLESS = ['GET', 'HEAD'];

export async function getServerSideProps({ req, res }) {
  // Constraint: the request target is origin-form (/path?query); the ORIGIN_URL/ prefix pins the host.
  const answer = await fetch(`${process.env.ORIGIN_URL}/${req.url.slice(1)}`, {
    method: req.method,
    headers: Object.entries(req.headers).flatMap(([name, values]) =>
      [values].flat().map((value) => [name, value]),
    ),
    body: BODYLESS.includes(req.method) ? undefined : Readable.toWeb(req),
    redirect: 'manual',
    duplex: 'half',
  });

  res.statusCode = answer.status;

  for (const [name, value] of answer.headers) {
    if (name !== 'set-cookie') {
      res.setHeader(name, value);
    }
  }

  res.setHeader('set-cookie', answer.headers.getSetCookie());
  res.end(Buffer.from(await answer.arrayBuffer()));

  return { props: {} };
}

export default function Page() {
  return null;
}
