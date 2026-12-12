/**
 * Bootstraps the first platform admin: pnpm admin:grant someone@example.com
 * Runs with the owner connection and writes an audit entry.
 */
import { Pool } from "pg";

const email = process.argv[2]?.trim().toLowerCase();
const url = process.env.DATABASE_OWNER_URL;
if (!email) throw new Error("Usage: pnpm admin:grant <email>");
if (!url) throw new Error("DATABASE_OWNER_URL is not set");

const pool = new Pool({ connectionString: url, max: 1 });
try {
  const user = await pool.query<{ id: string }>("select id from users where lower(email) = $1", [email]);
  if (!user.rows[0]) throw new Error(`No account with email ${email}. Sign up first.`);
  const userId = user.rows[0].id;
  await pool.query(
    `insert into role_assignments (id, user_id, role) values (gen_random_uuid(), $1, 'platform_admin')
     on conflict do nothing`,
    [userId],
  );
  await pool.query(
    `insert into audit_logs (id, actor_id, action, target_type, target_id, metadata)
     values (gen_random_uuid(), null, 'role.grant', 'user', $1, '{"role":"platform_admin","via":"cli"}')`,
    [userId],
  );
  console.log(`platform_admin granted to ${email}`);
} finally {
  await pool.end();
}
