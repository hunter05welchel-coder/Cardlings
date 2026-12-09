// npm run check — build, rule tests, browser scenarios on 3 screen sizes. Exits non-zero on any failure.
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import * as SIM from '../src/sim/sim.js';
import { CFG } from '../src/config.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0;
const test = (name, fn) => { try { fn(); console.log('  ok  ' + name); } catch (e) { fails++; console.log('  FAIL ' + name + '\n       ' + e.message); } };
const run = (s, secs, input = { mx: 0, mz: 0 }) => { for (let i = 0; i < secs * 60; i++) SIM.update(s, 1 / 60, { ...input }); };
const lone = (s, over) => { const c = s.creatures[0]; s.creatures.length = 1; s.trees.length = 0; s.bushes.length = 0; Object.assign(c, { x: 4, z: 0, trust: 0, state: 'wander', timer: 99, moving: false }, over); s.player.x = 0; s.player.z = 0; return c; };

console.log('Rule tests');
test('a seed always makes the same creature', () => assert.deepEqual(SIM.makeTraits(777), SIM.makeTraits(777)));
test('different seeds give different creatures', () => { const set = new Set(); for (let i = 1; i < 60; i++) { const t = SIM.makeTraits(i * 7919); set.add(t.species + t.hue.toFixed(3) + t.size + t.name); } assert.ok(set.size > 55); });
test('full chain: berry -> walks over -> eats -> trust -> ready -> card catch -> card remembers', () => {
  const s = SIM.newGame(42); const c = lone(s, { personality: 'bold' }); s.berries = 5; const ev = [];
  const drain = () => { ev.push(...s.events.map(e => e.type)); s.events.length = 0; };
  assert.equal(SIM.tapCard(s, 'CARD-A').result, 'blank', 'no trust yet, card stays blank');
  assert.equal(SIM.throwBerry(s), true); assert.equal(s.drops.length, 1); assert.equal(s.berries, 4);
  run(s, 0.2); assert.equal(c.state, 'toBerry'); run(s, 3); drain();
  assert.ok(ev.includes('eatStart') && ev.includes('ate'), 'ate the berry'); assert.ok(c.trust > 0.5 && c.trust < 1);
  SIM.throwBerry(s); run(s, 4); drain(); assert.equal(c.trust, 1); assert.ok(ev.includes('ready'));
  const r = SIM.tapCard(s, 'CARD-A'); assert.equal(r.result, 'caught'); assert.equal(s.creatures.length, 0);
  assert.equal(s.cards['CARD-A'].seed, c.seed); assert.equal(s.cards['CARD-A'].name, c.name);
  assert.equal(SIM.tapCard(s, 'CARD-A').result, 'held'); assert.equal(Object.keys(s.cards).length, 1);
});
test('running near a shy creature scares it and costs trust', () => {
  const s = SIM.newGame(3); const c = lone(s, { personality: 'shy', trust: 0.5, x: 5 });
  run(s, 0.3, { mx: 1, mz: 0 }); assert.equal(c.state, 'flee'); assert.ok(c.trust < 0.5); const d0 = c.x - s.player.x; run(s, 1, { mx: 0, mz: 0 }); assert.ok(c.x - s.player.x > d0);
});
test('creeping near a shy creature does not scare it', () => { const s = SIM.newGame(3); const c = lone(s, { personality: 'shy', x: 5 }); run(s, 1.5, { mx: 0.4, mz: 0 }); assert.notEqual(c.state, 'flee'); });
test('bold creatures are never scared', () => { const s = SIM.newGame(3); const c = lone(s, { personality: 'bold', x: 3 }); run(s, 0.3, { mx: 1, mz: 0 }); assert.notEqual(c.state, 'flee'); });
test('walking into a bush picks berries and it regrows', () => {
  const s = SIM.newGame(5); s.creatures.length = 0; s.berries = 0; const b = s.bushes[0]; s.player.x = b.x; s.player.z = b.z; run(s, 0.1);
  assert.equal(s.berries, CFG.berry.perBush); assert.equal(b.berries, 0); s.player.x += 20; run(s, CFG.berry.regrow + 1); assert.equal(b.berries, CFG.berry.perBush);
});
test('no berries means no throw', () => { const s = SIM.newGame(5); s.berries = 0; assert.equal(SIM.throwBerry(s), false); assert.equal(s.drops.length, 0); });
test('save keeps cards and berries', () => { const s = SIM.newGame(9); lone(s, { trust: 1, x: 2 }); SIM.tapCard(s, 'X1'); s.berries = 7;
  const s2 = SIM.newGame(10, JSON.parse(JSON.stringify(SIM.saveData(s)))); assert.equal(s2.berries, 7); assert.equal(s2.cards.X1.cardId, 'X1'); });
test('player cannot leave the world or walk through trees', () => { const s = SIM.newGame(11); s.creatures.length = 0; run(s, 20, { mx: 1, mz: 0 }); assert.ok(s.player.x <= CFG.world.size / 2 - 1 + 1e-6);
  for (const t of s.trees) assert.ok(Math.hypot(s.player.x - t.x, s.player.z - t.z) >= CFG.player.radius + t.r * 0.55 - 1e-6); });

console.log('Build'); execSync('npx vite build', { cwd: root, stdio: 'pipe' });

console.log('Browser scenarios');
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const url = pathToFileURL(path.join(root, 'dist/index.html')).href;
for (const vp of [{ n: 'chromebook', w: 1366, h: 768 }, { n: 'phone-app', w: 590, h: 262, t: true }, { n: 'phone-portrait', w: 412, h: 915, t: true }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, hasTouch: !!vp.t, isMobile: !!vp.t });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const txt = async () => JSON.parse(await page.evaluate(() => render_game_to_text()));
  const press = async sel => vp.t ? page.locator(sel).tap({ force: true }) : page.locator(sel).click({ force: true });
  try {
    await page.goto(url + '?test'); await page.evaluate(() => advanceTime(100));
    await page.screenshot({ path: `${root}/shots/${vp.n}-1-start.png` });
    const fits = await page.evaluate(() => { const r = document.getElementById('btnPlay').getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0; });
    assert.ok(fits, 'Play button is on screen');
    await press('#btnPlay'); await page.evaluate(() => { __test.newGame(42); });
    // move with real input: keyboard, then a drag
    const a = await txt(); await page.keyboard.down('ArrowRight'); await page.evaluate(() => advanceTime(500)); await page.keyboard.up('ArrowRight');
    const b = await txt(); assert.ok(b.player.x > a.player.x + 2, 'arrow key moves the player');
    await page.mouse.move(120, vp.h / 2); await page.mouse.down(); await page.mouse.move(120, vp.h / 2 - 60, { steps: 3 });
    await page.evaluate(() => advanceTime(400)); const c = await txt(); await page.mouse.up(); assert.ok(c.player.z < b.player.z - 1, 'dragging up moves the player up');
    // bring a bold creature close, then feed it with the real button until it trusts
    await page.evaluate(() => { const s = __test.state, k = __test.nearest(); k.personality = 'bold'; k.x = s.player.x + 2.5; k.z = s.player.z - 2.5; k.trust = 0; k.state = 'wander'; k.timer = 99; k.moving = false; s.berries = 4; });
    await press('#btnCard'); await page.evaluate(() => advanceTime(50)); assert.equal((await txt()).cards, 0, 'card does nothing before trust');
    await press('#btnBerry'); await page.evaluate(() => advanceTime(300)); const d = await txt(); assert.equal(d.drops, 1); assert.equal(d.berries, 3);
    await page.evaluate(() => advanceTime(1700)); await page.screenshot({ path: `${root}/shots/${vp.n}-2-feeding.png` });
    await page.evaluate(() => advanceTime(1500)); await press('#btnBerry'); await page.evaluate(() => advanceTime(3500));
    const e = await txt(); assert.equal(e.ready, 1, 'creature is ready after two berries'); assert.ok(/Tap a card/.test(e.toast || ''), 'ready message shows');
    await page.evaluate(() => advanceTime(600)); await page.screenshot({ path: `${root}/shots/${vp.n}-3-ready.png` });
    const wild = e.wild; await press('#btnCard'); await page.evaluate(() => advanceTime(200));
    const f = await txt(); assert.equal(f.cards, 1, 'card caught it'); assert.equal(f.wild, wild - 1); assert.ok(/Caught/.test(f.toast || ''));
    await page.screenshot({ path: `${root}/shots/${vp.n}-4-caught.png` });
    await press('#btnCol'); await page.evaluate(() => advanceTime(50));
    assert.equal(await page.locator('#colList .row').count(), 1, 'collection lists the creature'); await page.screenshot({ path: `${root}/shots/${vp.n}-5-cards.png` });
    await press('#btnColClose');
    if (errors.length) throw new Error('console: ' + errors.join(' | '));
    console.log('  ok  ' + vp.n);
  } catch (err) { fails++; console.log('  FAIL ' + vp.n + '\n       ' + err.message.split('\n')[0]); await page.screenshot({ path: `${root}/shots/${vp.n}-FAIL.png` }).catch(() => {}); }
  await ctx.close();
}
// frame time sample (software rendering here, so this is a floor check, not real phone speed)
{ const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } }); const page = await ctx.newPage(); await page.goto(url); await page.locator('#btnPlay').click();
  const r = await page.evaluate(() => new Promise(res => { const ts = []; let l = performance.now(); const f = n => { ts.push(n - l); l = n; ts.length < 180 ? requestAnimationFrame(f) : res(ts); }; requestAnimationFrame(f); }));
  r.sort((x, y) => x - y); console.log(`  frame time (software GPU): avg ${(r.reduce((x, y) => x + y) / r.length).toFixed(1)} ms, p95 ${r[Math.floor(r.length * 0.95)].toFixed(1)} ms`); await ctx.close(); }
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL CHECKS PASSED'); process.exit(fails ? 1 : 0);
