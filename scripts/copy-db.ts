/**
 * One-time copy of every row from an old database into a freshly migrated one
 * (used to move the hosted database to another region without losing data).
 *
 * - Runs only into a target without real users (the demo account aside), so it can
 *   never overwrite live data.
 * - Copies tables of the `public` and `app` schemas in foreign-key order, as text,
 *   so dates, JSON, arrays and binary values round-trip exactly.
 * - Moves sequences past the copied ids. All in one transaction: all or nothing.
 */
import { Pool } from "pg";
import { DEMO_EMAIL } from "../src/db/seed-demo";

const SCHEMAS = ["public", "app"];
const asText = { getTypeParser: () => (v: string) => v };

export async function copyDatabase(sourceUrl: string, targetUrl: string): Promise<{ tables: number; rows: number } | null> {
  const src = new Pool({ connectionString: sourceUrl, max: 1, types: asText });
  const dst = new Pool({ connectionString: targetUrl, max: 1, types: asText });
  const client = await dst.connect();
  try {
    // The public demo account may already be seeded there; any other user means live data.
    const { rows: [u] } = await client.query<{ n: string }>("select count(*) as n from public.users where lower(email) <> $1", [DEMO_EMAIL]);
    if (Number(u.n) > 0) {
      console.log("copy-db: target already has real users, nothing copied");
      return null;
    }
    const { rows: tables } = await src.query<{ name: string }>(
      `select format('%I.%I', n.nspname, c.relname) as name
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where c.relkind = 'r' and n.nspname = any($1) order by 1`,
      [SCHEMAS],
    );
    const { rows: fks } = await src.query<{ child: string; parent: string }>(
      `select format('%I.%I', cn.nspname, c.relname) as child, format('%I.%I', pn.nspname, p.relname) as parent
         from pg_constraint k
         join pg_class c on c.oid = k.conrelid join pg_namespace cn on cn.oid = c.relnamespace
         join pg_class p on p.oid = k.confrelid join pg_namespace pn on pn.oid = p.relnamespace
        where k.contype = 'f' and k.conrelid <> k.confrelid`,
    );
    // Parents before children.
    const names = tables.map((t) => t.name);
    const order: string[] = [];
    const seen = new Set<string>();
    const visit = (t: string, path: Set<string>) => {
      if (seen.has(t) || path.has(t)) return;
      path.add(t);
      for (const f of fks) if (f.child === t && names.includes(f.parent)) visit(f.parent, path);
      path.delete(t);
      seen.add(t);
      order.push(t);
    };
    for (const t of names) visit(t, new Set());

    await client.query("begin");
    // Rows the migrations themselves add (singleton settings and the like) give way
    // to the old database's values: the target holds nothing else yet.
    for (const table of [...order].reverse()) await client.query(`delete from ${table}`);
    let total = 0;
    for (const table of order) {
      const { rows: cols } = await client.query<{ col: string }>(
        `select quote_ident(attname) as col from pg_attribute
          where attrelid = $1::regclass and attnum > 0 and not attisdropped and attgenerated = ''
          order by attnum`,
        [table],
      );
      if (!cols.length) continue;
      const list = cols.map((c) => c.col).join(", ");
      const { rows } = await src.query(`select ${list} from ${table}`);
      const keys = cols.map((c) => c.col.replace(/^"|"$/g, "").replace(/""/g, '"'));
      for (let i = 0; i < rows.length; i += 200) {
        const batch = rows.slice(i, i + 200);
        const params: unknown[] = [];
        const values = batch.map((r) => `(${keys.map((k) => `$${params.push((r as Record<string, unknown>)[k])}`).join(", ")})`);
        await client.query(`insert into ${table} (${list}) overriding system value values ${values.join(", ")}`, params);
      }
      total += rows.length;
    }
    // Serial and identity columns continue after the copied ids.
    const { rows: seqs } = await client.query<{ seq: string; tbl: string; col: string }>(
      `select format('%I.%I', sn.nspname, s.relname) as seq, format('%I.%I', tn.nspname, t.relname) as tbl, quote_ident(a.attname) as col
         from pg_depend d
         join pg_class s on s.oid = d.objid and s.relkind = 'S' join pg_namespace sn on sn.oid = s.relnamespace
         join pg_class t on t.oid = d.refobjid join pg_namespace tn on tn.oid = t.relnamespace
         join pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid
        where tn.nspname = any($1)`,
      [SCHEMAS],
    );
    for (const s of seqs) {
      await client.query(`select setval('${s.seq}', coalesce((select max(${s.col}) from ${s.tbl}), 0) + 1, false)`);
    }
    await client.query("commit");
    return { tables: order.length, rows: total };
  } catch (e) {
    await client.query("rollback").catch(() => undefined);
    throw e;
  } finally {
    client.release();
    await Promise.all([src.end(), dst.end()]);
  }
}
