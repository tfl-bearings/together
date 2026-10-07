import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const dir = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
for (const f of readdirSync(dir).filter(f => /^t-.*\.mjs$/.test(f)).sort()) {
  const { tests } = await import(pathToFileURL(path.join(dir, f)).href);
  console.log(`\n== ${f.replace(/^t-|\.mjs$/g, '')} ==`);
  for (const [name, fn] of tests) {
    const e = console.error; console.error = () => {};
    try { await fn(); pass++; console.log('  ok  ', name); }
    catch (err) { fail++; console.log('  FAIL', name, '\n      ', String(err.message).split('\n')[0]); }
    finally { console.error = e; }
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
