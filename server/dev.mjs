// Local run of the Worker on http://localhost:8787 (Node 23.6+ strips the TypeScript types).
import { createServer } from 'node:http';
import worker from './src/index.ts';

const env = { DATABASE_URL: process.env.DATABASE_URL, ALLOWED_ORIGINS: '*' };
createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const r = await worker.fetch(new Request(`http://localhost:8787${req.url}`, { method: req.method, headers: req.headers, body }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(8787, () => console.log('scores API on http://localhost:8787'));
