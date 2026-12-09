import * as THREE from 'three';
import { CFG } from '../config.js';

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd8e8);
  scene.fog = new THREE.Fog(0x9fd8e8, 30, 60);
  const camera = new THREE.PerspectiveCamera(CFG.camera.fov, 1, 0.1, 120);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a8f4e, 1.15));
  const sun = new THREE.DirectionalLight(0xfff2d0, 1.5); sun.position.set(-8, 14, 6); scene.add(sun);

  const mat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
  const G = {
    sphere: new THREE.IcosahedronGeometry(1, 1), cone: new THREE.ConeGeometry(1, 1, 6),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 6), small: new THREE.IcosahedronGeometry(1, 0),
    cap: new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2),
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(CFG.world.size, CFG.world.size), mat(0x7cc46a));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const rim = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), mat(0x5aa7c4)); rim.rotation.x = -Math.PI / 2; rim.position.y = -0.05; scene.add(rim);

  let built = null;
  const world = new THREE.Group(); scene.add(world);
  const player = new THREE.Group();
  { const body = new THREE.Mesh(G.cyl, mat(0x2f5fd0)); body.scale.set(0.42, 0.9, 0.42); body.position.y = 0.55;
    const head = new THREE.Mesh(G.sphere, mat(0xf2c9a0)); head.scale.setScalar(0.36); head.position.y = 1.3;
    const hat = new THREE.Mesh(G.cone, mat(0xd94848)); hat.scale.set(0.42, 0.35, 0.42); hat.position.y = 1.7;
    const nose = new THREE.Mesh(G.small, mat(0xd94848)); nose.scale.setScalar(0.12); nose.position.set(0, 1.3, 0.36);
    player.add(body, head, hat, nose); scene.add(player); }

  const cMeshes = new Map(), dMeshes = new Map(), bushMeshes = [];
  const black = mat(0x15151a), white = mat(0xffffff), heartMat = new THREE.MeshBasicMaterial({ color: 0xff5c8a });
  const ringBg = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, side: THREE.DoubleSide });
  const ringFg = new THREE.MeshBasicMaterial({ color: 0xffd447, side: THREE.DoubleSide });
  const berryMat = mat(0xe0324f);

  function buildCreature(c, petMode = false) {
    const g = new THREE.Group(), col = new THREE.Color().setHSL(c.hue, 0.68, 0.56);
    const dark = new THREE.Color().setHSL(c.hue, 0.6, 0.36);
    const m = mat(col, c.shiny ? { emissive: col, emissiveIntensity: 0.45 } : {}), m2 = mat(dark);
    const inner = new THREE.Group(); g.add(inner);
    const body = new THREE.Mesh(G.sphere, m); body.scale.set(0.55, 0.5, 0.62); body.position.y = 0.52; inner.add(body);
    const eye = (x, s = 0.1) => { const e = new THREE.Mesh(G.small, white); e.scale.setScalar(s); e.position.set(x, 0.68, 0.5);
      const p = new THREE.Mesh(G.small, black); p.scale.setScalar(s * 0.55); p.position.set(x, 0.68, 0.5 + s * 0.7); inner.add(e, p); };
    if (c.family === 'alien') { eye(0, 0.2);
      const a = new THREE.Mesh(G.cyl, m2); a.scale.set(0.03, 0.5, 0.03); a.position.y = 1.2;
      const b = new THREE.Mesh(G.small, mat(0x7dffb0, { emissive: 0x7dffb0, emissiveIntensity: 0.8 })); b.scale.setScalar(0.11); b.position.y = 1.48; inner.add(a, b);
    } else { eye(-0.2); eye(0.2); }
    if (c.family === 'elemental') { for (const [x, s] of [[0, 0.5], [-0.22, 0.3], [0.22, 0.3]]) {
      const f = new THREE.Mesh(G.cone, m2); f.scale.set(0.16, s, 0.16); f.position.set(x, 1.0 + s / 2, -0.05); inner.add(f); } }
    if (c.family === 'critter') { for (const x of [-0.25, 0.25]) { const e = new THREE.Mesh(G.cone, m2); e.scale.set(0.14, 0.5, 0.08); e.position.set(x, 1.18, 0); e.rotation.z = -x * 1.2; inner.add(e); }
      const t = new THREE.Mesh(G.sphere, white); t.scale.setScalar(0.18); t.position.set(0, 0.5, -0.62); inner.add(t); }
    if (c.family === 'fungus') { const cap = new THREE.Mesh(G.cap, m2); cap.scale.set(0.8, 0.55, 0.8); cap.position.y = 0.85; inner.add(cap);
      for (let i = 0; i < 5; i++) { const d = new THREE.Mesh(G.small, white); d.scale.setScalar(0.08); const a = i * 1.26;
        d.position.set(Math.cos(a) * 0.5, 1.12, Math.sin(a) * 0.5); inner.add(d); } }
    inner.scale.setScalar(c.size);
    if (petMode) { const label = textSprite(c.name, '#1d2433', '#fffdf6'); label.scale.set(1.9, 0.6, 1); g.add(label);
      const emote = new THREE.Sprite(new THREE.SpriteMaterial({ map: emoteTex.heart, depthTest: false })); emote.scale.setScalar(0.9); emote.visible = false; g.add(emote);
      outGroup.add(g); return { g, inner, label, emote }; }
    const bg = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 28), ringBg); bg.rotation.x = -Math.PI / 2; bg.position.y = 0.04; g.add(bg);
    const fg = new THREE.Mesh(new THREE.BufferGeometry(), ringFg); fg.rotation.x = -Math.PI / 2; fg.position.y = 0.06; g.add(fg);
    const heart = new THREE.Mesh(G.small, heartMat); heart.scale.setScalar(0.22); heart.visible = false; g.add(heart);
    world.add(g);
    return { g, inner, fg, heart, trustShown: -1 };
  }

  // text + emote sprites
  function canvasTex(w, h, paint) { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
  function textSprite(text, ink, bgc) { const tex = canvasTex(256, 80, (x, w, h) => { x.font = '800 40px ui-rounded, Trebuchet MS, sans-serif'; const tw = Math.min(w - 16, x.measureText(text).width + 36);
      x.fillStyle = ink; x.beginPath(); x.roundRect((w - tw) / 2 - 4, 10, tw + 8, 60, 30); x.fill(); x.fillStyle = bgc; x.beginPath(); x.roundRect((w - tw) / 2, 14, tw, 52, 26); x.fill();
      x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, 42, w - 40); });
    return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false })); }
  const glyph = (ch, col) => canvasTex(96, 96, (x) => { x.fillStyle = '#fffdf6'; x.strokeStyle = '#1d2433'; x.lineWidth = 6; x.beginPath(); x.arc(48, 48, 40, 0, 7); x.fill(); x.stroke();
    x.fillStyle = col; x.font = '900 52px ui-rounded, Trebuchet MS, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, 48, 52); });
  const emoteTex = { heart: glyph('\u2665', '#ff4d7d'), z: glyph('z', '#4a6fd8'), bang: glyph('!', '#e0324f'), note: glyph('\u266a', '#2f9a5a') };

  // the pen: a fenced clearing shown on its own screen
  const outGroup = new THREE.Group(); scene.add(outGroup);
  const penGroup = new THREE.Group(); penGroup.visible = false; scene.add(penGroup);
  { const R0 = CFG.pen.radius + 0.4;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R0, 40), mat(0xa9e08a)); floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02; penGroup.add(floor);
    const wood = mat(0xb98a55), woodD = mat(0x8f6539);
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, post = new THREE.Mesh(G.cyl, i % 2 ? wood : woodD); post.scale.set(0.12, 0.9, 0.12); post.position.set(Math.cos(a) * R0, 0.45, Math.sin(a) * R0); penGroup.add(post); }
    for (const y of [0.35, 0.7]) { const rail = new THREE.Mesh(new THREE.TorusGeometry(R0, 0.05, 5, 52), wood); rail.rotation.x = Math.PI / 2; rail.position.y = y; penGroup.add(rail); }
    const pond = new THREE.Mesh(new THREE.CircleGeometry(1.5, 20), mat(0x5cb8e6)); pond.rotation.x = -Math.PI / 2; pond.scale.set(1.2, 0.8, 1); pond.position.set(-3.2, 0.04, -2.6); penGroup.add(pond);
    const ball = new THREE.Mesh(G.sphere, mat(0xff8a3c)); ball.scale.setScalar(0.32); ball.position.set(2.6, 0.32, 2.2); penGroup.add(ball);
    [[3.6, -3.2, 0xf2f2f2], [-1.2, 4.3, 0xffd447], [4.6, 0.6, 0xff8fa3], [-4.6, 1.8, 0xc79bff], [0.8, -4.8, 0xf2f2f2]].forEach(([x, z, col]) => {
      const st = new THREE.Mesh(G.cyl, mat(0x3f9a4a)); st.scale.set(0.03, 0.3, 0.03); st.position.set(x, 0.15, z); const f = new THREE.Mesh(G.small, mat(col)); f.scale.setScalar(0.13); f.position.set(x, 0.34, z); penGroup.add(st, f); });
    const hx = CFG.pen.hut.x, hz = CFG.pen.hut.z; // the hut: extra creatures rest inside
    const hb = new THREE.Mesh(G.cyl, mat(0xd9b27a)); hb.scale.set(1.1, 1.1, 1.1); hb.position.set(hx, 0.55, hz);
    const hr = new THREE.Mesh(G.cone, mat(0xc0503c)); hr.scale.set(1.5, 1.1, 1.5); hr.position.set(hx, 1.65, hz);
    const hd = new THREE.Mesh(G.cyl, mat(0x4a3320)); hd.scale.set(0.42, 0.75, 0.42); hd.position.set(hx - 0.62, 0.38, hz + 0.62); penGroup.add(hb, hr, hd);
    const rock = new THREE.Mesh(G.small, mat(0x9aa3ad)); rock.scale.set(0.7, 0.45, 0.6); rock.position.set(-4.2, 0.2, -4.3); penGroup.add(rock); }
  const oMeshes = new Map();
  let hutLabel = null, hutN = -1;
  const selRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.12, 30), new THREE.MeshBasicMaterial({ color: 0xffd447, side: THREE.DoubleSide })); selRing.rotation.x = -Math.PI / 2; selRing.visible = false; scene.add(selRing);
  const v3 = new THREE.Vector3();
  function pick(cx, cy, s) { let best = null, bd = 60;
    const far = (x, y, z) => { v3.set(x, y, z).project(camera); return Math.hypot((v3.x + 1) / 2 * window.innerWidth - cx, (1 - v3.y) / 2 * window.innerHeight - cy); };
    if (s.view !== 'pen') bd = 44;
    for (const e of s.out) { if ((e.place === 'pen') !== (s.view === 'pen')) continue; const d = far(e.x, 0.6 * e.size, e.z); if (d < bd) { bd = d; best = e.id; } }
    if (!best && s.view === 'pen' && far(CFG.pen.hut.x, 0.8, CFG.pen.hut.z) < 60) return 'hut';
    return best; }

  function build(s) {
    world.clear(); cMeshes.clear(); dMeshes.clear(); bushMeshes.length = 0; outGroup.clear(); oMeshes.clear();
    const trunk = mat(0x7a5233), leaf = [mat(0x2f8f4e), mat(0x3aa05a), mat(0x257a45)];
    s.trees.forEach((t, i) => { const a = new THREE.Mesh(G.cyl, trunk); a.scale.set(t.r * 0.28, 1.2, t.r * 0.28); a.position.set(t.x, 0.6, t.z);
      const b = new THREE.Mesh(G.cone, leaf[i % 3]); b.scale.set(t.r * 1.25, 2.1 * t.h, t.r * 1.25); b.position.set(t.x, 1.0 + 1.05 * t.h, t.z); world.add(a, b); });
    s.bushes.forEach(b => { const g = new THREE.Group(); g.position.set(b.x, 0, b.z);
      const m = new THREE.Mesh(G.sphere, mat(0x4f9a3c)); m.scale.set(0.9, 0.6, 0.9); m.position.y = 0.45; g.add(m);
      const bs = []; for (let i = 0; i < 4; i++) { const k = new THREE.Mesh(G.small, berryMat); k.scale.setScalar(0.16); const a = i * 1.57 + 0.5;
        k.position.set(Math.cos(a) * 0.6, 0.75, Math.sin(a) * 0.6); g.add(k); bs.push(k); }
      world.add(g); bushMeshes.push(bs); });
    built = s;
  }

  // catch burst
  const parts = [];
  for (let i = 0; i < 28; i++) { const m = new THREE.Mesh(G.small, new THREE.MeshBasicMaterial({ color: 0xffffff })); m.visible = false; m.scale.setScalar(0.14); scene.add(m); parts.push({ m, life: 0 }); }
  function burst(x, z, hue) { parts.forEach((p, i) => { const a = i / parts.length * 6.283, sp = 3 + (i % 5);
    p.m.position.set(x, 0.7, z); p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 4 + (i % 4) * 1.5; p.life = 0.9;
    p.m.material.color.setHSL((hue + (i % 3) * 0.05) % 1, 0.9, 0.65); p.m.visible = true; }); }

  function resize() { const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  window.addEventListener('resize', resize); resize();

  let lastT = 0, labelK = 1;
  function draw(s) {
    if (built !== s) build(s);
    const dt = Math.max(0, Math.min(0.1, s.t - lastT)); lastT = s.t;
    const p = s.player;
    player.position.set(p.x, Math.abs(Math.sin(s.t * 9)) * (p.speed > 0.3 ? 0.08 : 0), p.z); player.rotation.y = p.dir;
    const penView = s.view === 'pen';
    world.visible = player.visible = !penView; penGroup.visible = penView;
    if (penView) { // frame the whole pen whatever the screen shape
      const vt = Math.tan(CFG.camera.fov * Math.PI / 360), need = CFG.pen.radius + 1.2;
      const dist = Math.max(need * 0.98 / vt, need / (vt * camera.aspect)); labelK = 1 + Math.max(0, dist / 17 - 1) * 0.45; scene.fog.near = dist * 1.3; scene.fog.far = dist * 3;
      camera.position.set(0, dist * 0.8, dist * 0.6); camera.lookAt(0, 0, 0.4);
    } else { // pull the camera back on tall (portrait) screens so you can see to the sides
      const k = camera.aspect < 1 ? 1.55 : (camera.aspect > 2 ? 0.8 : 1);
      camera.position.set(p.x, CFG.camera.height * k, p.z + CFG.camera.back * k); camera.lookAt(p.x, 0.5, p.z - 1); labelK = 1; scene.fog.near = 30 * k; scene.fog.far = 60 * k; }
    const seen = new Set();
    const nRest = penView ? Object.values(s.owned).filter(r => r.where === 'pen' && !r.active).length : 0;
    if (nRest !== hutN) { hutN = nRest; if (hutLabel) penGroup.remove(hutLabel); hutLabel = null;
      if (nRest > 0) { hutLabel = textSprite(`+${nRest} resting`, '#1d2433', '#ffd447'); hutLabel.position.set(CFG.pen.hut.x, 2.9, CFG.pen.hut.z); penGroup.add(hutLabel); } }
    if (hutLabel) hutLabel.scale.set(2.6 * labelK, 0.82 * labelK, 1);
    selRing.visible = false;
    for (const e of s.out) { seen.add(e.id);
      let v = oMeshes.get(e.id); if (!v) { v = buildCreature(e, true); oMeshes.set(e.id, v); }
      if (e.id === s.selected && (e.place === 'pen') === penView) { selRing.visible = true; selRing.position.set(e.x, 0.07, e.z); selRing.scale.setScalar(e.size * (1 + Math.sin(s.t * 6) * 0.06)); }
      v.g.visible = (e.place === 'pen') === penView; v.g.position.set(e.x, 0, e.z); v.inner.rotation.y = e.dir;
      const nap = e.state === 'nap';
      v.inner.position.y = e.hopT > 0 ? Math.abs(Math.sin(e.hopT * 12)) * 0.45 : (e.moving ? Math.abs(Math.sin(s.t * (e.state === 'chase' || e.state === 'run' ? 13 : 8) + e.seed)) * 0.13 : 0);
      v.inner.rotation.z = nap ? 1.2 : 0; v.inner.scale.setScalar(e.size * (nap ? 1 + Math.sin(s.t * 2) * 0.03 : 1));
      v.label.position.y = 1.75 * e.size + 0.25 * labelK; v.label.scale.set(1.9 * labelK, 0.6 * labelK, 1); v.emote.scale.setScalar(0.9 * labelK); v.emote.visible = !!e.emote; if (e.emote) { v.emote.material.map = emoteTex[e.emote]; v.emote.position.set(0.75, 1.6 * e.size + 0.2 + Math.sin(s.t * 5) * 0.06, 0); } }
    for (const [id, v] of oMeshes) if (!seen.has(id)) { outGroup.remove(v.g); oMeshes.delete(id); }

    s.bushes.forEach((b, i) => bushMeshes[i].forEach((k2, j) => { k2.visible = j < b.berries * 2; }));

    const alive = new Set();
    for (const c of s.creatures) {
      alive.add(c.id);
      let v = cMeshes.get(c.id); if (!v) { v = buildCreature(c); cMeshes.set(c.id, v); }
      v.g.position.set(c.x, 0, c.z); v.inner.rotation.y = c.dir;
      const hop = c.state === 'flee' ? 14 : c.state === 'eat' ? 0 : 6;
      v.inner.position.y = Math.abs(Math.sin(s.t * hop + c.id)) * (c.state === 'eat' ? 0 : 0.12);
      v.inner.rotation.x = c.state === 'eat' ? 0.35 + Math.sin(s.t * 16) * 0.12 : 0;
      const tr = +c.trust.toFixed(2);
      if (tr !== v.trustShown) { v.trustShown = tr; v.fg.geometry.dispose();
        v.fg.geometry = new THREE.RingGeometry(0.85, 1.05, 28, 1, Math.PI / 2, -Math.max(0.0001, tr) * Math.PI * 2); v.fg.visible = tr > 0; }
      ringFg.color.setHex(0xffd447);
      v.heart.visible = c.trust >= 1; v.heart.position.y = 1.7 * c.size + Math.sin(s.t * 4) * 0.12; v.heart.rotation.y = s.t * 3;
    }
    for (const [id, v] of cMeshes) if (!alive.has(id)) { world.remove(v.g); cMeshes.delete(id); }

    const live = new Set(s.drops);
    for (const d of s.drops) { let m = dMeshes.get(d); if (!m) { m = new THREE.Mesh(G.small, berryMat); m.scale.setScalar(0.2); world.add(m); dMeshes.set(d, m); }
      const u = Math.min(1, (s.t - d.t0) / 0.35); m.position.set(d.from.x + (d.x - d.from.x) * u, 0.2 + Math.sin(u * Math.PI) * 1.6 + (1 - u) * 0.9, d.from.z + (d.z - d.from.z) * u); }
    for (const [d, m] of dMeshes) if (!live.has(d)) { world.remove(m); dMeshes.delete(d); }

    for (const q of parts) { if (q.life <= 0) continue; q.life -= dt; q.vy -= 14 * dt;
      q.m.position.x += q.vx * dt; q.m.position.y = Math.max(0.1, q.m.position.y + q.vy * dt); q.m.position.z += q.vz * dt; if (q.life <= 0) q.m.visible = false; }
    renderer.render(scene, camera);
  }
  return { draw, burst, pick };
}
