// Creates the scores table (server/schema.sql) in the database named by DATABASE_URL.
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) throw new Error('Put DATABASE_URL in server/.env.local');
const sql = neon(process.env.DATABASE_URL);
const ddl = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
  .replace(/--.*$/gm, '')
  .split(';')
  .map((s) => s.trim())
  .filter(Boolean);
for (const q of ddl) await sql.query(q);
const [{ n }] = await sql.query('select count(*)::int as n from scores');
console.log(`scores table ready (${n} rows)`);
