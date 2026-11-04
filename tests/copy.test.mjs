import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
// Load siteCopy in a fresh process with a given env value (it reads the env at import time, like the build does).
function load(envValue) {
  const env = { ...process.env }; delete env.NEXT_PUBLIC_LIVE_EXECUTION;
  if (envValue !== undefined) env.NEXT_PUBLIC_LIVE_EXECUTION = envValue;
  const r = spawnSync(process.execPath, ['-e',
    `import(${JSON.stringify(path.join(dir, 'siteCopy.mjs'))}).then(m => console.log(JSON.stringify({ live: m.LIVE_EXECUTION, copy: m.COPY })))`], { env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
const text = c => JSON.stringify(c).toLowerCase();
let n = 0; const t = (name, fn) => { fn(); n++; console.log('  ok  ', name); };

const internal = load(undefined);
const live = load('true');

t('default (unset) = internal model, and says so plainly', () => {
  assert.equal(internal.live, false);
  assert.match(internal.copy.termsExecution, /Bitway FX Markets is the counterparty to those trades/);
  assert.match(internal.copy.riskExecBody, /takes the opposite side of your trade/);
  assert.ok(internal.copy.riskExecBullets.some(b => /direct financial interest/.test(b)));
});
t('default also tells the truth about AlgoBot (it IS routed to Binance) in all three places', () => {
  assert.match(internal.copy.termsExecution, /AlgoBot.*Binance.*not the counterparty/);
  assert.match(internal.copy.riskExecAlgobot, /Binance.*not the counterparty/);
  assert.match(internal.copy.homeExecBody, /AlgoBot.*real exchange/);
});
t('strict switch: only the exact string "true" enables live wording', () => {
  for (const v of ['TRUE', 'True', '1', 'yes', 'on', ' true', 'false', '']) assert.equal(load(v).live, false, JSON.stringify(v));
  assert.equal(live.live, true);
});
t('live mode: says Binance + not the counterparty, mentions slippage and partial fills', () => {
  assert.match(live.copy.termsExecution, /routed .* to the Binance exchange/);
  assert.match(live.copy.termsExecution, /not the counterparty/);
  assert.match(live.copy.riskExecBody, /not the counterparty/);
  assert.ok(live.copy.riskExecBullets.some(b => /slippage/i.test(b)));
  assert.ok(live.copy.riskExecBullets.some(b => /partially or not at all/i.test(b)));
  assert.match(live.copy.homeExecBody, /slippage is possible/);
});
t('live mode contains NONE of the old internal-book claims', () => {
  const s = text(live.copy);
  for (const phrase of ['opposite side', 'pooled funds', 'direct financial interest', 'no slippage', 'take the other side', 'against bitway fx markets', 'instant execution', 'not routed to an external'])
    assert.ok(!s.includes(phrase), `live copy still contains: ${phrase}`);
});
t('internal mode contains none of the live claims (no premature "real market" claim)', () => {
  const s = text({ ...internal.copy, riskExecAlgobot: null, termsExecution: internal.copy.termsExecution.split('The exception')[0], homeExecBody: internal.copy.homeExecBody.split('AlgoBot trades')[0] });
  assert.ok(!s.includes('binance'), 'internal manual-trade wording must not claim Binance execution');
  assert.ok(!s.includes('real-market') && !s.includes('real market'));
});
t('the word OTC appears in no copy, in either mode', () => {
  assert.ok(!/\botc\b/i.test(JSON.stringify(internal.copy)));
  assert.ok(!/\botc\b/i.test(JSON.stringify(live.copy)));
});
t('no leverage claims in either mode', () => {
  for (const c of [internal.copy, live.copy]) assert.ok(!/leverage|10x/i.test(JSON.stringify(c)));
});
t('shape is identical in both modes (pages never get undefined)', () => {
  assert.deepEqual(Object.keys(internal.copy).sort(), Object.keys(live.copy).sort());
  for (const c of [internal.copy, live.copy]) { assert.ok(Array.isArray(c.riskExecBullets) && c.riskExecBullets.length); assert.ok(c.homeBadge && c.homeHero && c.homeExecTitle); }
});
console.log(`\n${n} copy tests passed`);
