// Loads a route file for testing. The routes import the app's own lib files with extensionless paths,
// which plain Node can't resolve, so those imports are pointed at small stand-ins. The route code is
// otherwise tested exactly as written.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(path.join(tmpdir(), 'fm-'));

writeFileSync(path.join(dir, 'stub-mongodb.mjs'), `
let current = null;
export function __setDb(db) { current = db; }
export async function connectToDatabase() { if (!current) throw new Error('no db set'); return { db: current }; }
`);
writeFileSync(path.join(dir, 'stub-middleware.mjs'), `
let session = { email: 'owner@bitwayfxmarkets.com' };
export function __setSession(s) { session = s; }
export async function requireAdmin(req, res) { if (!session) { res.status(401).json({ error: 'Unauthorized' }); return null; } return session; }
`);
writeFileSync(path.join(dir, 'stub-security.mjs'), `
export const encrypt = t => 'enc:' + Buffer.from(String(t)).toString('base64');
let limited = false;
export function __setLimited(v) { limited = v; }
export function isRateLimited(req, res) { if (limited) { res.status(429).json({ error: 'Too many requests' }); return true; } return false; }
`);
// Returning a primitive from a constructor is ignored in JS, so return a String OBJECT:
// it compares equal to a plain string once serialised, which is what the fake database does.
writeFileSync(path.join(dir, 'stub-oid.mjs'), `export function ObjectId(id) { return new String(id); }\n`);
// The logged-in account: a request can carry its own (req.sessionWallet), otherwise the default.
writeFileSync(path.join(dir, 'stub-userAuth.mjs'), `
let wallet = null;
export function __setSessionWallet(w) { wallet = w; }
export async function getSessionWallet(req) { return req && req.sessionWallet !== undefined ? req.sessionWallet : wallet; }
`);

export const mongo = await import(pathToFileURL(path.join(dir, 'stub-mongodb.mjs')).href);
export const middleware = await import(pathToFileURL(path.join(dir, 'stub-middleware.mjs')).href);
export const security = await import(pathToFileURL(path.join(dir, 'stub-security.mjs')).href);
export const userAuth = await import(pathToFileURL(path.join(dir, 'stub-userAuth.mjs')).href);

// Every other relative import (settleTrade, prices, platformConfig, ...) is the app's REAL file,
// copied next to the stubs with its own imports rewritten the same way.
const STUBS = { mongodb: 'stub-mongodb.mjs', middleware: 'stub-middleware.mjs', security: 'stub-security.mjs', userAuth: 'stub-userAuth.mjs' };
const made = new Map();
function rewrite(src, fileAbs) {
  return src
    .replace(/from '(\.{1,2}\/[^']+)'/g, (m, rel) => {
      const stub = STUBS[path.basename(rel)];
      return `from './${stub || materialize(path.resolve(path.dirname(fileAbs), rel + '.js'))}'`;
    })
    .replace(/from 'mongodb'/g, "from './stub-oid.mjs'");
}
function materialize(abs) {
  if (!made.has(abs)) {
    const name = `lib-${made.size + 1}-${path.basename(abs, '.js')}.mjs`;
    made.set(abs, name);
    writeFileSync(path.join(dir, name), rewrite(readFileSync(abs, 'utf8'), abs));
  }
  return made.get(abs);
}

let n = 0;
export async function loadRoute(rel) {
  const abs = path.join(root, rel);
  const file = path.join(dir, `r-${++n}.mjs`);
  writeFileSync(file, rewrite(readFileSync(abs, 'utf8'), abs));
  return (await import(pathToFileURL(file).href)).default;
}
