import { argon2, randomBytes, timingSafeEqual, type Argon2Algorithm } from "node:crypto";

/**
 * Argon2id via Node's built-in `crypto.argon2` (OpenSSL, Node >= 24.7).
 *
 * Not a native addon on purpose. @node-rs/argon2's prebuilt arm64 binary uses
 * instructions a Cortex-A72 (Raspberry Pi 4) does not have, so on that node
 * every login killed the whole server with SIGILL — while every page, health
 * check and readiness probe kept passing. OpenSSL's implementation runs on any
 * CPU Node runs on.
 *
 * Hashes are standard PHC strings, the same format @node-rs/argon2 wrote, so
 * existing accounts keep their passwords (`tests/unit/auth.test.ts` checks one
 * it produced).
 *
 * Parameters are deliberately on the strong side: two users, and a login
 * happens rarely enough that ~100 ms is invisible. `scripts/seed-users.mjs`
 * repeats them; keep the two in step.
 */
const OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

const SALT_BYTES = 16;
const HASH_BYTES = 32;
const VERSION = 19; // 0x13, the only version OpenSSL implements

const ALGORITHMS = new Set<string>(["argon2d", "argon2i", "argon2id"]);

function derive(
  algorithm: Argon2Algorithm,
  password: string,
  salt: Buffer,
  params: { m: number; t: number; p: number },
  tagLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      algorithm,
      { message: password, nonce: salt, memory: params.m, passes: params.t, parallelism: params.p, tagLength },
      (err, key) => (err ? reject(err) : resolve(key)),
    );
  });
}

/** PHC strings use standard base64 without padding. */
const b64 = (buf: Buffer) => buf.toString("base64").replace(/=+$/, "");

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const params = { m: OPTIONS.memoryCost, t: OPTIONS.timeCost, p: OPTIONS.parallelism };
  const key = await derive("argon2id", password, salt, params, HASH_BYTES);
  return `$argon2id$v=${VERSION}$m=${params.m},t=${params.t},p=${params.p}$${b64(salt)}$${b64(key)}`;
}

/**
 * Verifies against the parameters stored in the digest, not the current ones,
 * so raising OPTIONS later does not lock anyone out.
 */
export async function verifyPassword(digest: string, password: string): Promise<boolean> {
  try {
    const [empty, algorithm, version, paramList, saltB64, hashB64, ...rest] = digest.split("$");
    if (empty !== "" || rest.length > 0 || !algorithm || !saltB64 || !hashB64) return false;
    if (!ALGORITHMS.has(algorithm)) return false;
    if (version !== `v=${VERSION}`) return false;

    const params = Object.fromEntries((paramList ?? "").split(",").map((kv) => kv.split("=")));
    const m = Number(params.m);
    const t = Number(params.t);
    const p = Number(params.p);
    if (![m, t, p].every((n) => Number.isSafeInteger(n) && n > 0)) return false;

    const salt = Buffer.from(saltB64, "base64");
    const expected = Buffer.from(hashB64, "base64");
    if (salt.length < 8 || expected.length < 4) return false;

    const actual = await derive(algorithm as Argon2Algorithm, password, salt, { m, t, p }, expected.length);
    return timingSafeEqual(actual, expected);
  } catch {
    // A malformed hash must read as "wrong password", never as a crash.
    return false;
  }
}
