// The optional login of the server: one password for everyone who uses it. Plain Node, no dependencies.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const COOKIE = 'tinker-shape-login';
const SECOND = 1000;
const LASTS = 30 * 24 * 60 * 60 * SECOND;
/** Wrong passwords in a row before the next try has to wait, each time twice as long, up to the longest wait. */
const FREE_TRIES = 5;
const LONGEST_WAIT = 60 * SECOND;
/** After this long without another try, earlier wrong ones are forgotten. */
const FORGET_AFTER = 15 * 60 * SECOND;

const hash = (text) => createHash('sha256').update(text).digest();
const isSame = (a, b) => timingSafeEqual(hash(a), hash(b));

/** A random key that is kept with the data, so that logins outlive a restart. */
async function secretIn(dataDir) {
  await mkdir(dataDir, { recursive: true });
  const file = join(dataDir, 'login-secret');
  // Only the first start writes it.
  await writeFile(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 }).catch((error) => {
    if (error.code !== 'EEXIST') throw error;
  });
  return readFile(file, 'utf8');
}

export async function createLogin({ password, dataDir, now = Date.now }) {
  // Made from the password too, so that a new password ends every login.
  const key = createHmac('sha256', await secretIn(dataDir)).update(password).digest();
  const sign = (expires) => createHmac('sha256', key).update(expires).digest('hex');
  /** Wrong tries by address: how many, and when the last one was. */
  const wrong = new Map();

  const cookie = (request, value, maxAge) => {
    // Behind a proxy that adds HTTPS, the browser must never send it without.
    const secure = request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
  };

  const waitFor = (address) => {
    for (const [other, { at }] of wrong) if (now() - at > FORGET_AFTER) wrong.delete(other);
    const { count, at } = wrong.get(address) ?? { count: 0, at: 0 };
    if (count < FREE_TRIES) return 0;
    return Math.max(0, at + Math.min(2 ** (count - FREE_TRIES) * SECOND, LONGEST_WAIT) - now());
  };

  return {
    isLoggedIn(request) {
      const value = new RegExp(`(?:^|; )${COOKIE}=([^;]*)`).exec(request.headers.cookie ?? '')?.[1];
      const [expires, signature] = (value ?? '').split('.');
      return !!signature && isSame(signature, sign(expires)) && Number(expires) > now();
    },

    /** Checks a password. Gives the cookie to set if it is right, or the seconds until the next try counts. */
    tryPassword(request, typed) {
      const address = request.socket.remoteAddress;
      const wait = waitFor(address);
      // Refused without a look at it, or waiting would not slow anyone down.
      if (wait) return { wait: Math.ceil(wait / SECOND) };
      if (typeof typed !== 'string' || !isSame(typed, password)) {
        wrong.set(address, { count: (wrong.get(address)?.count ?? 0) + 1, at: now() });
        console.warn(`Wrong password from ${address}`);
        return {};
      }
      wrong.delete(address);
      const expires = String(now() + LASTS);
      return { cookie: cookie(request, `${expires}.${sign(expires)}`, LASTS / SECOND) };
    },

    /** The cookie that ends a login in this browser. */
    logOut: (request) => cookie(request, '', 0),
  };
}
