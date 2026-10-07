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
let session = { email: 'owner@snipextrade.com' };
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

export const mongo = await import(pathToFileURL(path.join(dir, 'stub-mongodb.mjs')).href);
export const middleware = await import(pathToFileURL(path.join(dir, 'stub-middleware.mjs')).href);
export const security = await import(pathToFileURL(path.join(dir, 'stub-security.mjs')).href);

let n = 0;
export async function loadRoute(rel) {
  const src = readFileSync(path.join(root, rel), 'utf8')
    .replace(/from '(?:\.\.\/)+lib\/mongodb'/g, "from './stub-mongodb.mjs'")
    .replace(/from '(?:\.\.\/)+lib\/middleware'/g, "from './stub-middleware.mjs'")
    .replace(/from '(?:\.\.\/)+lib\/security'/g, "from './stub-security.mjs'")
    .replace(/from 'mongodb'/g, "from './stub-oid.mjs'");
  const file = path.join(dir, `r-${++n}.mjs`);
  writeFileSync(file, src);
  return (await import(pathToFileURL(file).href)).default;
}
