import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { inOrder, SUPABASE } from './schema.js';

const HOSTED = readFileSync(new URL('./hosted.sql', import.meta.url), 'utf8');
const FINANCIAL = '202612250001_financial_records.sql';
const MIGRATIONS = fileURLToPath(new URL('../migrations/', import.meta.url));

/** A PostgreSQL in memory. Applies migrations in README order, up to but not including `before`.
 * With HOSTED_LAYOUT set, the financial migrations meet the function layout of the hosted project. */
export async function openDatabase({ before } = {}) {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(SUPABASE);
  const files = inOrder(readdirSync(MIGRATIONS));
  const apply = async name => { await db.exec(readFileSync(MIGRATIONS + name, 'utf8')); };
  const stop = before ? files.indexOf(before) : files.length;
  for (const [index, name] of files.entries()) {
    if (name === FINANCIAL && index <= stop && process.env.HOSTED_LAYOUT) await db.exec(HOSTED);
    if (index < stop) await apply(name);
  }

  const rows = async (sql, params) => (await db.query(sql, params)).rows;
  /** Runs a statement as a signed-in user, the way the Supabase API does. */
  const as = async (userId, sql, params) => {
    await db.exec(`select set_config('request.jwt.sub', '${userId}', false); set role authenticated`);
    try { return await rows(sql, params); } finally { await db.exec('reset role'); }
  };
  const rpc = async (userId, name, args) => {
    const keys = Object.keys(args);
    const list = keys.map((key, index) => `${key} => $${index + 1}`).join(', ');
    // The clock here counts milliseconds, not microseconds. Keep events before and after the opening apart.
    const settle = () => (name === 'activate_financial_report' ? new Promise(done => { setTimeout(done, 3); }) : undefined);
    await settle();
    try { return (await as(userId, `select public.${name}(${list}) as result`, Object.values(args)))[0].result; } finally { await settle(); }
  };
  return { db, rows, as, rpc, apply };
}
