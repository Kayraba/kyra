import crypto from "node:crypto";
import type { Queryable } from "./db-core";
import { AppError, invalid } from "./errors";

const PARAMS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_DAYS = 30;

function scrypt(pw: string, salt: Buffer, len: number, opts: crypto.ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => crypto.scrypt(pw, salt, len, opts, (err, key) => (err ? reject(err) : resolve(key))));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password.normalize("NFKC"), salt, 32, PARAMS);
  return `scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, saltB64, keyB64] = stored.split("$");
  if (alg !== "scrypt" || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, "base64");
  const key = await scrypt(password.normalize("NFKC"), Buffer.from(saltB64, "base64"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: PARAMS.maxmem,
  });
  return crypto.timingSafeEqual(key, expected);
}

export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export const newToken = () => crypto.randomBytes(32).toString("base64url");
export const normalizeEmail = (e: string) => e.trim().toLowerCase();

export function checkSignup(input: { name: string; email: string; password: string }) {
  const name = input.name.trim();
  const email = normalizeEmail(input.email);
  if (!name || name.length > 100) throw invalid("Please enter your name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw invalid("Please enter a valid email address.");
  if (input.password.length < 10) throw invalid("Password must be at least 10 characters.");
  if (input.password.length > 200) throw invalid("Password is too long.");
  return { name, email, password: input.password };
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

export async function createUser(db: Queryable, input: { name: string; email: string; password: string }): Promise<SessionUser> {
  const { name, email, password } = checkSignup(input);
  const existing = await db.query(`SELECT 1 FROM users WHERE email = $1`, [email]);
  if (existing.rows.length) throw new AppError("conflict", "An account with this email already exists. Try signing in instead.");
  const hash = await hashPassword(password);
  const r = await db.query<SessionUser>(`INSERT INTO users (email, name, password_hash) VALUES ($1,$2,$3) RETURNING id, email, name`, [email, name, hash]);
  return r.rows[0]!;
}

// Unknown emails take as long as wrong passwords, so accounts can't be probed.
let dummyHash: Promise<string> | null = null;

export async function authenticate(db: Queryable, emailIn: string, password: string): Promise<SessionUser | null> {
  const email = normalizeEmail(emailIn);
  const r = await db.query<SessionUser & { password_hash: string }>(`SELECT id, email, name, password_hash FROM users WHERE email = $1`, [email]);
  const u = r.rows[0];
  if (!u) {
    dummyHash ??= hashPassword("dummy-password-for-timing");
    await verifyPassword(password, await dummyHash);
    return null;
  }
  return (await verifyPassword(password, u.password_hash)) ? { id: u.id, email: u.email, name: u.name } : null;
}

export async function changePassword(db: Queryable, userId: string, current: string, next: string) {
  const r = await db.query<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = $1`, [userId]);
  if (!r.rows[0] || !(await verifyPassword(current, r.rows[0].password_hash))) throw invalid("Your current password is not right.");
  if (next.length < 10) throw invalid("New password must be at least 10 characters.");
  await db.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [userId, await hashPassword(next)]);
}

export async function createSession(db: Queryable, userId: string): Promise<{ token: string; expires: Date }> {
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.query(`INSERT INTO sessions (id, user_id, expires_at) VALUES ($1,$2,$3)`, [sha256(token), userId, expires.toISOString()]);
  await db.query(`DELETE FROM sessions WHERE expires_at < now()`);
  return { token, expires };
}

export async function userForSession(db: Queryable, token: string | undefined | null): Promise<SessionUser | null> {
  if (!token || token.length > 200) return null;
  const r = await db.query<SessionUser>(
    `SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
  return r.rows[0] ?? null;
}

export async function deleteSession(db: Queryable, token: string) {
  await db.query(`DELETE FROM sessions WHERE id = $1`, [sha256(token)]);
}

// In-memory limiter for sign-in attempts (per email+IP, per server process).
const attempts = new Map<string, { count: number; reset: number }>();
export function rateLimit(key: string, max = 8, windowMs = 15 * 60_000) {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.reset < now) {
    attempts.set(key, { count: 1, reset: now + windowMs });
    return;
  }
  a.count++;
  if (a.count > max) throw new AppError("rate_limited", "Too many attempts. Please wait 15 minutes and try again.");
}
export function clearRateLimit(key: string) {
  attempts.delete(key);
}
