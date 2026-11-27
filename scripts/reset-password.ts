// Sets a new password for an account. Stop Kyra first when using the built-in database.
// Usage: npm run reset-password -- someone@example.com "new long password"
import "./env";
import { getDb } from "../src/server/db-core";
import { hashPassword, normalizeEmail } from "../src/server/auth-core";

const [email, password] = process.argv.slice(2);
if (!email || !password) {
  console.error('Usage: npm run reset-password -- someone@example.com "new long password"');
  process.exit(1);
}
if (password.length < 10) {
  console.error("The new password must be at least 10 characters.");
  process.exit(1);
}
getDb()
  .then(async (db) => {
    const r = await db.query(`UPDATE users SET password_hash=$2 WHERE email=$1 RETURNING id`, [normalizeEmail(email), await hashPassword(password)]);
    if (!r.rows.length) {
      console.error(`No account found for ${email}.`);
      process.exitCode = 1;
    } else {
      await db.query(`DELETE FROM sessions WHERE user_id=$1`, [(r.rows[0] as { id: string }).id]);
      console.log(`Password changed for ${email}. They can sign in with the new password now.`);
    }
    await db.close();
  })
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
