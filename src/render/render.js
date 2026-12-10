import * as THREE from 'three';
import { CFG } from '../config.js';
import { createFx } from './fx.js';

export function createRenderer(canvas, { test = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  function canvasTex(w, h, paint) { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
  scene.background = canvasTex(4, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#7cc4ee'); g.addColorStop(0.55, '#b6e3ef'); g.addColorStop(1, '#e4f6e4'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  scene.fog = new THREE.Fog(0xcdeedd, 30, 60);
  const camera = new THREE.PerspectiveCamera(CFG.camera.fov, 1, 1, 160);
  scene.add(new THREE.HemisphereLight(0xfffaf0, 0x5f8a4a, 1.2));
  const sun = new THREE.DirectionalLight(0xffedc4, 1.55); sun.position.set(-8, 14, 6); scene.add(sun);

  const mat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
  // wind: bends the top of grass, flowers and leaves with a slow wave that travels across the world
  const windTime = { value: 0 };
  function windy(material, amp, base) {
    material.onBeforeCompile = sh => { sh.uniforms.uTime = windTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 wOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #else
          vec4 wOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif
        float wH = max(0.0, position.y + ${base.toFixed(2)});
        float wPh = uTime * 1.6 + wOrigin.x * 0.35 + wOrigin.z * 0.27;
        transformed.x += sin(wPh) * ${amp.toFixed(3)} * wH;
        transformed.z += cos(wPh * 0.8) * ${(amp * 0.6).toFixed(3)} * wH;`); };
    material.customProgramCacheKey = () => `wind${amp}_${base}`;
    return material;
  }
  const G = {
    sphere: new THREE.IcosahedronGeometry(1, 1), cone: new THREE.ConeGeometry(1, 1, 6),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 6), small: new THREE.IcosahedronGeometry(1, 0),
    cap: new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2),
    shadow: new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2),
    blade: new THREE.ConeGeometry(0.06, 0.45, 3).translate(0, 0.225, 0),
    petal: new THREE.IcosahedronGeometry(0.085, 0).translate(0, 0.28, 0),
  };
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x0f3018, transparent: true, opacity: 0.22, depthWrite: false });
  const rnd = seed => { let a = seed | 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), qY = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v3 = new THREE.Vector3(), sc3 = new THREE.Vector3(), col = new THREE.Color();

  // ground: one mesh, painted per corner with soft light and dark patches
  { const S = CFG.world.size, geo = new THREE.PlaneGeometry(S, S, 56, 56), pos = geo.attributes.position, cols = new Float32Array(pos.count * 3);
    const h = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
    const noise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
      return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - w) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * w; };
    const a = new THREE.Color(0x6fbd60), b = new THREE.Color(0x93d77c), c = new THREE.Color(0xb4dc74);
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), n = noise(x * 0.11 + 5, y * 0.11 + 9) * 0.7 + noise(x * 0.37, y * 0.37) * 0.3, d = noise(x * 0.06 + 40, y * 0.06);
      col.copy(a).lerp(b, n); if (d > 0.62) col.lerp(c, (d - 0.62) * 1.6); cols[i * 3] = col.r; cols[i * 3 + 1] = col.g; cols[i * 3 + 2] = col.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
    const shore = new THREE.Mesh(new THREE.PlaneGeometry(S + 3, S + 3), mat(0xe9dca6)); shore.rotation.x = -Math.PI / 2; shore.position.y = -0.03; scene.add(shore);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat(0x58b4d6)); sea.rotation.x = -Math.PI / 2; sea.position.y = -0.08; scene.add(sea); }

  function textSprite(text, ink, bgc) { const tex = canvasTex(256, 80, (x, w) => { x.font = '800 40px ui-rounded, Trebuchet MS, sans-serif'; const tw = Math.min(w - 16, x.measureText(text).width + 36);
      x.fillStyle = ink; x.beginPath(); x.roundRect((w - tw) / 2 - 4, 10, tw + 8, 60, 30); x.fill(); x.fillStyle = bgc; x.beginPath(); x.roundRect((w - tw) / 2, 14, tw, 52, 26); x.fill();
      x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, 42, w - 40); });
    return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, fog: false })); }
  const glyph = (ch, colr) => canvasTex(96, 96, x => { x.fillStyle = '#fffdf6'; x.strokeStyle = '#1d2433'; x.lineWidth = 6; x.beginPath(); x.arc(48, 48, 40, 0, 7); x.fill(); x.stroke();
    x.fillStyle = colr; x.font = '900 52px ui-rounded, Trebuchet MS, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, 48, 52); });
  const bare = (ch, colr) => canvasTex(96, 96, x => { x.font = '900 76px ui-rounded, Trebuchet MS, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 8; x.strokeStyle = '#1d2433'; x.strokeText(ch, 48, 52); x.fillStyle = colr; x.fillText(ch, 48, 52); });
  const emoteTex = { heart: glyph('♥', '#ff4d7d'), z: glyph('z', '#4a6fd8'), bang: glyph('!', '#e0324f'), note: glyph('♪', '#2f9a5a') };
  const fx = createFx(scene, { heart: bare('♥', '#ff5c8a'), z: bare('z', '#7d9cff'), note: bare('♪', '#59d68a'), bang: bare('!', '#ffd447'), spark: bare('✦', '#fff3a8') });

  let built = null;
  const world = new THREE.Group(); scene.add(world);
  const shadowFor = (parent, r) => { const m = new THREE.Mesh(G.shadow, shadowMat); m.position.y = 0.035; m.scale.set(r, 1, r); parent.add(m); return m; };

  // the player
  const player = new THREE.Group(), pIn = new THREE.Group(); player.add(pIn); scene.add(player);
  const pParts = {};
  { const skin = mat(0xf2c9a0), blue = mat(0x2f5fd0), red = mat(0xd94848), dark = mat(0x2a2f45);
    const body = new THREE.Mesh(G.cyl, blue); body.scale.set(0.4, 0.78, 0.4); body.position.y = 0.72;
    const head = new THREE.Mesh(G.sphere, skin); head.scale.setScalar(0.36); head.position.y = 1.42;
    const hat = new THREE.Mesh(G.cone, red); hat.scale.set(0.42, 0.36, 0.42); hat.position.y = 1.82;
    const brim = new THREE.Mesh(G.cyl, red); brim.scale.set(0.5, 0.05, 0.5); brim.position.y = 1.64;
    const nose = new THREE.Mesh(G.small, red); nose.scale.setScalar(0.1); nose.position.set(0, 1.4, 0.36);
    const pack = new THREE.Mesh(G.sphere, mat(0xb98a55)); pack.scale.set(0.3, 0.36, 0.2); pack.position.set(0, 0.85, -0.4);
    const limb = (m, s, x, y) => { const l = new THREE.Mesh(G.small, m); l.scale.setScalar(s); l.position.set(x, y, 0); pIn.add(l); return l; };
    pParts.fl = limb(dark, 0.17, -0.2, 0.15); pParts.fr = limb(dark, 0.17, 0.2, 0.15); pParts.hl = limb(skin, 0.13, -0.5, 0.8); pParts.hr = limb(skin, 0.13, 0.5, 0.8);
    pIn.add(body, head, hat, brim, nose, pack); pParts.shadow = shadowFor(player, 0.55); }

  const cMeshes = new Map(), dMeshes = new Map(), bushes = [];
  const black = mat(0x15151a), white = mat(0xffffff), heartMat = new THREE.MeshBasicMaterial({ color: 0xff5c8a });
  const ringBg = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
  const ringFg = new THREE.MeshBasicMaterial({ color: 0xffd447, side: THREE.DoubleSide });
  const berryMat = mat(0xe0324f);

  function buildCreature(c, petMode = false) {
    const g = new THREE.Group(), cl = new THREE.Color().setHSL(c.hue, 0.68, 0.56), dark = new THREE.Color().setHSL(c.hue, 0.6, 0.36), belly = new THREE.Color().setHSL(c.hue, 0.5, 0.8);
    const m = mat(cl, c.shiny ? { emissive: cl, emissiveIntensity: 0.45 } : {}), m2 = mat(dark);
    const inner = new THREE.Group(); g.add(inner); const eyes = [];
    const body = new THREE.Mesh(G.sphere, m); body.scale.set(0.55, 0.5, 0.62); body.position.y = 0.52; inner.add(body);
    const tum = new THREE.Mesh(G.sphere, mat(belly)); tum.scale.set(0.4, 0.34, 0.3); tum.position.set(0, 0.42, 0.38); inner.add(tum);
    for (const [x, z] of [[-0.3, 0.25], [0.3, 0.25], [-0.3, -0.25], [0.3, -0.25]]) { const f = new THREE.Mesh(G.small, m2); f.scale.set(0.14, 0.1, 0.17); f.position.set(x, 0.09, z); inner.add(f); }
    const eye = (x, s = 0.1) => { const e = new THREE.Mesh(G.small, white); e.scale.setScalar(s); e.position.set(x, 0.68, 0.5);
      const p = new THREE.Mesh(G.small, black); p.scale.setScalar(s * 0.55); p.position.set(x, 0.68, 0.5 + s * 0.7); e.userData.s = s; p.userData.s = s * 0.55; eyes.push(e, p); inner.add(e, p); };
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
    const v = { g, inner, eyes, shadow: shadowFor(g, 0.62 * c.size), born: rt, rot: c.dir, blinkT: 1 + Math.random() * 3, blink: 0, t1: 0, t2: 0 };
    if (petMode) { v.label = textSprite(c.name, '#1d2433', '#fffdf6'); g.add(v.label);
      v.emote = new THREE.Sprite(new THREE.SpriteMaterial({ map: emoteTex.heart, depthTest: false, fog: false })); v.emote.visible = false; g.add(v.emote);
      outGroup.add(g); return v; }
    const bg = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 28), ringBg); bg.rotation.x = -Math.PI / 2; bg.position.y = 0.05; g.add(bg);
    v.fg = new THREE.Mesh(new THREE.BufferGeometry(), ringFg); v.fg.rotation.x = -Math.PI / 2; v.fg.position.y = 0.07; g.add(v.fg);
    v.heart = new THREE.Mesh(G.small, heartMat); v.heart.scale.setScalar(0.22); v.heart.visible = false; g.add(v.heart); v.trustShown = -1;
    world.add(g); return v;
  }
  // shared body language: smooth turning, blinking, breathing, squash and stretch, pop-in
  const backOut = u => { const k = 1.70158; u -= 1; return u * u * ((k + 1) * u + k) + 1; };
  function animate(v, c, dt, hop, opts = {}) {
    let d = c.dir - v.rot; d = Math.atan2(Math.sin(d), Math.cos(d)); v.rot += d * Math.min(1, dt * 11); v.inner.rotation.y = v.rot;
    v.blinkT -= dt; if (v.blinkT <= 0) { v.blinkT = 1.8 + Math.random() * 3.6; v.blink = 0.13; } if (v.blink > 0) v.blink -= dt;
    const shut = opts.asleep || v.blink > 0; for (const e of v.eyes) e.scale.y = e.userData.s * (shut ? 0.12 : 1);
    const breathe = 1 + Math.sin(rt * (opts.asleep ? 1.6 : 2.4) + c.seed) * (opts.asleep ? 0.05 : 0.022);
    const pop = backOut(Math.min(1, (rt - v.born) / 0.38)), sy = (1 + hop * 0.55) * breathe * (opts.squash ?? 1), sxz = (1 - hop * 0.22) / Math.sqrt(opts.squash ?? 1);
    v.inner.position.y = hop; v.inner.scale.set(c.size * sxz * pop, c.size * sy * pop, c.size * sxz * pop);
    const sh = 0.62 * c.size * (1 - Math.min(0.5, hop * 0.7)) * pop; v.shadow.scale.set(sh, 1, sh);
  }
  const every = (v, key, gap, dt) => { v[key] -= dt; if (v[key] <= 0) { v[key] = gap * (0.7 + Math.random() * 0.6); return true; } return false; };

  // the pen: a fenced clearing shown on its own screen
  const outGroup = new THREE.Group(); scene.add(outGroup);
  const penGroup = new THREE.Group(); penGroup.visible = false; scene.add(penGroup);
  const pond = { x: -3.2, z: -2.6 }, chimney = { x: CFG.pen.hut.x + 0.45, z: CFG.pen.hut.z - 0.2 };
  let ball;
  { const R0 = CFG.pen.radius + 0.4, r = rnd(77);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R0, 48), mat(0xa9e08a)); floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02; penGroup.add(floor);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(R0 * 0.55, 32), mat(0xb7e89a)); inner.rotation.x = -Math.PI / 2; inner.position.set(0.6, 0.025, 0.8); penGroup.add(inner);
    const wood = mat(0xb98a55), woodD = mat(0x8f6539);
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, post = new THREE.Mesh(G.cyl, i % 2 ? wood : woodD); post.scale.set(0.12, 0.9, 0.12); post.position.set(Math.cos(a) * R0, 0.45, Math.sin(a) * R0); penGroup.add(post);
      const sh = new THREE.Mesh(G.shadow, shadowMat); sh.position.set(Math.cos(a) * R0 + 0.22, 0.04, Math.sin(a) * R0 - 0.12); sh.scale.set(0.3, 1, 0.16); penGroup.add(sh); }
    for (const y of [0.35, 0.7]) { const rail = new THREE.Mesh(new THREE.TorusGeometry(R0, 0.05, 5, 52), wood); rail.rotation.x = Math.PI / 2; rail.position.y = y; penGroup.add(rail); }
    const bank = new THREE.Mesh(new THREE.CircleGeometry(1.5, 20), mat(0xe9dca6)); bank.rotation.x = -Math.PI / 2; bank.scale.set(1.36, 0.95, 1); bank.position.set(pond.x, 0.035, pond.z); penGroup.add(bank);
    const water = new THREE.Mesh(new THREE.CircleGeometry(1.5, 20), mat(0x5cb8e6)); water.rotation.x = -Math.PI / 2; water.scale.set(1.2, 0.8, 1); water.position.set(pond.x, 0.045, pond.z); penGroup.add(water);
    ball = new THREE.Mesh(G.sphere, mat(0xff8a3c)); ball.scale.setScalar(0.32); ball.position.set(2.6, 0.32, 2.2); penGroup.add(ball); shadowFor(penGroup, 0.36).position.set(2.72, 0.04, 2.14);
    const hx = CFG.pen.hut.x, hz = CFG.pen.hut.z; // the hut: extra creatures rest inside
    const hb = new THREE.Mesh(G.cyl, mat(0xd9b27a)); hb.scale.set(1.1, 1.1, 1.1); hb.position.set(hx, 0.55, hz);
    const hr = new THREE.Mesh(G.cone, mat(0xc0503c)); hr.scale.set(1.5, 1.1, 1.5); hr.position.set(hx, 1.65, hz);
    const hd = new THREE.Mesh(G.cyl, mat(0x4a3320)); hd.scale.set(0.42, 0.75, 0.42); hd.position.set(hx - 0.62, 0.38, hz + 0.62);
    const ch = new THREE.Mesh(G.cyl, mat(0x9aa3ad)); ch.scale.set(0.16, 0.7, 0.16); ch.position.set(chimney.x, 1.9, chimney.z); penGroup.add(hb, hr, hd, ch);
    const hs = new THREE.Mesh(G.shadow, shadowMat); hs.position.set(hx + 0.6, 0.04, hz - 0.3); hs.scale.set(1.7, 1, 1.3); penGroup.add(hs);
    const rock = new THREE.Mesh(G.small, mat(0x9aa3ad)); rock.scale.set(0.7, 0.45, 0.6); rock.position.set(-4.2, 0.2, -4.3); penGroup.add(rock);
    const grass = new THREE.InstancedMesh(G.blade, windy(mat(0xffffff), 0.3, 0), 170), fl = new THREE.InstancedMesh(G.petal, windy(mat(0xffffff), 0.16, 0), 26);
    const spot = () => { for (;;) { const a = r() * 6.283, d = Math.sqrt(r()) * (R0 - 0.5), x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.hypot((x - pond.x) / 1.9, (z - pond.z) / 1.3) > 1 && Math.hypot(x - hx, z - hz) > 1.5) return [x, z]; } };
    for (let i = 0; i < 170; i++) { const [x, z] = spot(), s = 0.7 + r() * 0.8; m4.compose(v3.set(x, 0.02, z), qY.setFromAxisAngle(up, r() * 6), sc3.set(s, s * (0.7 + r() * 0.7), s)); grass.setMatrixAt(i, m4); grass.setColorAt(i, col.setHSL(0.29 + r() * 0.06, 0.5, 0.42 + r() * 0.16)); }
    for (let i = 0; i < 26; i++) { const [x, z] = spot(); m4.compose(v3.set(x, 0.02, z), q0, sc3.set(1, 1, 1)); fl.setMatrixAt(i, m4); fl.setColorAt(i, col.setHSL([0.0, 0.13, 0.93, 0.75, 0.55][i % 5], 0.85, 0.72)); }
    grass.frustumCulled = fl.frustumCulled = false; penGroup.add(grass, fl); }
  const oMeshes = new Map();
  let hutLabel = null, hutN = -1;
  const selRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.12, 30), new THREE.MeshBasicMaterial({ color: 0xffd447, side: THREE.DoubleSide })); selRing.rotation.x = -Math.PI / 2; selRing.visible = false; scene.add(selRing);
  function toScreen(x, y, z) { v3.set(x, y, z).project(camera); return { x: (v3.x + 1) / 2 * window.innerWidth, y: (1 - v3.y) / 2 * window.innerHeight }; }
  function pick(cx, cy, s) { let best = null, bd = s.view === 'pen' ? 60 : 44;
    const far = (x, y, z) => { const p = toScreen(x, y, z); return Math.hypot(p.x - cx, p.y - cy); };
    for (const e of s.out) { if ((e.place === 'pen') !== (s.view === 'pen')) continue; const d = far(e.x, 0.6 * e.size, e.z); if (d < bd) { bd = d; best = e.id; } }
    if (!best && s.view === 'pen' && far(CFG.pen.hut.x, 0.8, CFG.pen.hut.z) < 60) return 'hut';
    return best; }

  function build(s) {
    world.clear(); cMeshes.clear(); dMeshes.clear(); bushes.length = 0; outGroup.clear(); oMeshes.clear();
    const r = rnd(s.seed + 9), half = CFG.world.size / 2 - 1.5, F = CFG.fx;
    const trunk = mat(0x7a5233), leaf = [0x2f8f4e, 0x3aa05a, 0x257a45].map(c => windy(mat(c), 0.07, 0.5)), leafTop = [0x3fae62, 0x4cba6a, 0x329656].map(c => windy(mat(c), 0.1, 0.5));
    const statics = [];
    s.trees.forEach((t, i) => { const a = new THREE.Mesh(G.cyl, trunk); a.scale.set(t.r * 0.26, 1.2, t.r * 0.26); a.position.set(t.x, 0.6, t.z);
      const b = new THREE.Mesh(G.cone, leaf[i % 3]); b.scale.set(t.r * 1.3, 1.7 * t.h, t.r * 1.3); b.position.set(t.x, 1.0 + 0.85 * t.h, t.z); b.rotation.y = i;
      const c = new THREE.Mesh(G.cone, leafTop[i % 3]); c.scale.set(t.r * 0.9, 1.5 * t.h, t.r * 0.9); c.position.set(t.x, 1.0 + 1.75 * t.h, t.z); c.rotation.y = i * 2;
      world.add(a, b, c); statics.push([t.x + t.r * 0.7, t.z - t.r * 0.35, t.r * 1.55, t.r * 1.15]); });
    s.bushes.forEach(b => { const g = new THREE.Group(); g.position.set(b.x, 0, b.z); const green = [0x4f9a3c, 0x5aa846, 0x468c36];
      [[0, 0.45, 0, 0.85], [0.5, 0.35, 0.2, 0.55], [-0.45, 0.32, -0.25, 0.6]].forEach(([x, y, z, k], i) => { const m = new THREE.Mesh(G.sphere, mat(green[i])); m.scale.set(k, k * 0.72, k); m.position.set(x, y, z); g.add(m); });
      const bs = []; for (let i = 0; i < 4; i++) { const k = new THREE.Mesh(G.small, berryMat); k.scale.setScalar(0.15); const a = i * 1.57 + 0.5;
        k.position.set(Math.cos(a) * 0.62, 0.72, Math.sin(a) * 0.62); g.add(k); bs.push(k); }
      world.add(g); bushes.push({ g, bs, wob: 0, x: b.x, z: b.z }); statics.push([b.x + 0.35, b.z - 0.18, 1.15, 0.85]); });
    const clear = (x, z) => s.trees.every(t => Math.hypot(x - t.x, z - t.z) > t.r + 0.5) && s.bushes.every(b => Math.hypot(x - b.x, z - b.z) > 1.3);
    const rocks = new THREE.InstancedMesh(G.small, mat(0xffffff), F.rocks);
    for (let i = 0; i < F.rocks; i++) { let x, z; do { x = (r() * 2 - 1) * half; z = (r() * 2 - 1) * half; } while (!clear(x, z) || Math.hypot(x, z) < 3); const k = 0.18 + r() * 0.3;
      m4.compose(v3.set(x, k * 0.45, z), qY.setFromAxisAngle(up, r() * 6), sc3.set(k * 1.3, k * 0.8, k)); rocks.setMatrixAt(i, m4); rocks.setColorAt(i, col.setHSL(0.58, 0.06, 0.58 + r() * 0.14)); statics.push([x + k * 0.5, z - k * 0.25, k * 1.4, k]); }
    const grass = new THREE.InstancedMesh(G.blade, windy(mat(0xffffff), 0.3, 0), F.grass);
    for (let i = 0; i < F.grass; i++) { const cx = (r() * 2 - 1) * half, cz = (r() * 2 - 1) * half, x = cx + (r() - 0.5) * 0.5, z = cz + (r() - 0.5) * 0.5, k = 0.7 + r() * 0.9;
      m4.compose(v3.set(x, 0, z), qY.setFromAxisAngle(up, r() * 6), sc3.set(k, k * (0.6 + r() * 0.8), k)); grass.setMatrixAt(i, m4); grass.setColorAt(i, col.setHSL(0.27 + r() * 0.07, 0.52, 0.36 + r() * 0.18)); }
    const flowers = new THREE.InstancedMesh(G.petal, windy(mat(0xffffff), 0.16, 0), F.flowers);
    for (let i = 0; i < F.flowers; i++) { const patch = i % 12, px = Math.sin(patch * 91.7 + s.seed) * half * 0.9, pz = Math.cos(patch * 47.3 + s.seed) * half * 0.9;
      m4.compose(v3.set(px + (r() - 0.5) * 5, 0, pz + (r() - 0.5) * 5), q0, sc3.set(1, 0.8 + r() * 0.5, 1)); flowers.setMatrixAt(i, m4); flowers.setColorAt(i, col.setHSL([0.0, 0.13, 0.93, 0.75, 0.55, 0.16][patch % 6], 0.85, 0.74)); }
    const shadows = new THREE.InstancedMesh(G.shadow, shadowMat, statics.length);
    statics.forEach(([x, z, sx, sz], i) => { m4.compose(v3.set(x, 0.03, z), q0, sc3.set(sx, 1, sz)); shadows.setMatrixAt(i, m4); });
    for (const m of [rocks, grass, flowers, shadows]) { m.frustumCulled = false; world.add(m); }
    camX = s.player.x; camZ = s.player.z; built = s;
  }

  function resize() { const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  window.addEventListener('resize', resize); resize();

  // ---- reactions to things that happen in the game ----
  const toCam = (x, z, k = 0.42) => [x + (camera.position.x - x) * k, 0.7 + (camera.position.y - 0.7) * k, z + (camera.position.z - z) * k];
  function event(e) {
    const { x, z } = e, sz = e.size ?? 1;
    switch (e.type) {
      case 'pick': { const b = bushes.find(q => Math.hypot(q.x - x, q.z - z) < 0.1); if (b) b.wob = 0.5;
        fx.emit(10, x, 0.6, z, { speed: 2.2, up: 3, g: 8, life: 0.7, size: 0.09, hue: 0.3, sat: 0.55, light: 0.45, radius: 0.5 }); fx.emit(e.n * 2, x, 0.8, z, { speed: 1.2, up: 4, g: 9, life: 0.6, size: 0.1, hue: 0.97, sat: 0.8, light: 0.55 }); break; }
      case 'ate': fx.float('heart', x, 1.3 * sz, z, { size: 0.55 }); fx.emit(8, x, 0.9 * sz, z, { speed: 1.4, up: 2.4, g: 5, life: 0.6, size: 0.07, hue: 0.14, sat: 0.95, light: 0.72 }); break;
      case 'scare': fx.float('bang', x, 1.5, z, { size: 0.7, vy: 1.8, life: 0.7 }); fx.emit(12, x, 0.15, z, { speed: 2.6, up: 1.4, g: 3, life: 0.55, size: 0.14, grow: 1, hue: 0.1, sat: 0.25, light: 0.8 }); break;
      case 'ready': fx.ring(x, z, 0xffd447, 2.6, 0.6); for (let i = 0; i < 4; i++) fx.float('heart', x, 1.0 + i * 0.25, z, { size: 0.5, spread: 1.1, vy: 1.1 + i * 0.2, life: 1.3 });
        fx.emit(18, x, 0.8, z, { speed: 2.4, up: 3.4, g: 6, life: 0.8, size: 0.08, hue: 0.13, sat: 1, light: 0.72, hueVar: 0.06 }); break;
      case 'caught': { fx.ring(x, z, 0xffffff, 4.2, 0.55); fx.ring(x, z, new THREE.Color().setHSL(e.hue, 0.9, 0.65), 2.8, 0.75);
        fx.emit(46, x, 0.8, z, { speed: 5.5, up: 6.5, g: 13, life: 1.1, size: 0.11, hue: e.hue, sat: 0.9, light: 0.66, hueVar: 0.5, drag: 1.1 });
        for (let i = 0; i < 5; i++) fx.float('spark', x, 0.8 + i * 0.3, z, { size: 0.55, spread: 2.2, vy: 1.6, life: 0.9 });
        fx.orb(x, 0.7, z, ...toCam(x, z), e.hue, 0.6); kick = 1; break; }
      case 'cardOut': fx.orb(...toCam(x, z, 0.3), x, 0.6, z, e.hue, 0.32, true); fx.ring(x, z, new THREE.Color().setHSL(e.hue, 0.9, 0.7), 2.2, 0.5);
        fx.emit(16, x, 0.3, z, { speed: 3, up: 3.2, g: 8, life: 0.7, size: 0.09, hue: e.hue, sat: 0.9, light: 0.72, hueVar: 0.12 }); fx.emit(8, x, 0.12, z, { speed: 2, up: 0.8, g: 2, life: 0.5, size: 0.14, grow: 1, hue: 0.1, sat: 0.2, light: 0.85 }); kick = 0.35; break;
      case 'cardIn': fx.orb(x, 0.7, z, ...toCam(x, z), e.hue, 0.5); fx.ring(x, z, 0xffffff, 1.8, 0.4); fx.emit(14, x, 0.6, z, { speed: 2.6, up: 2.6, g: 7, life: 0.6, size: 0.08, hue: e.hue, sat: 0.9, light: 0.78, hueVar: 0.1 }); break;
      case 'pet': for (let i = 0; i < 3; i++) fx.float('heart', x, 1.1 * sz + i * 0.2, z, { size: 0.45, spread: 0.9, vy: 1.2 + i * 0.25 }); break;
      case 'greet': fx.float('heart', x, 1.4, z, { size: 0.5 }); break;
      case 'tag': fx.float('note', x, 1.4, z, { size: 0.55 }); fx.emit(8, x, 0.12, z, { speed: 2.2, up: 1, g: 2.5, life: 0.45, size: 0.13, grow: 1, hue: 0.1, sat: 0.2, light: 0.85 }); break;
      case 'rotate': fx.emit(14, CFG.pen.hut.x - 0.8, 0.2, CFG.pen.hut.z + 0.8, { speed: 2.4, up: 1.5, g: 2.5, life: 0.6, size: 0.15, grow: 1, hue: 0.1, sat: 0.2, light: 0.88 }); break;
    }
  }

  let lastT = 0, lastNow = performance.now(), rt = 0, labelK = 1, camX = 0, camZ = 0, kick = 0, pStep = 0, pondT = 0, smokeT = 0, wasPen = false;
  const dust = (x, z, n = 1, o = {}) => fx.emit(n, x, 0.1, z, { speed: 0.9, up: 0.9, g: 1.2, life: 0.5, size: 0.12, grow: 1.2, hue: 0.11, sat: 0.22, light: 0.84, ...o });
  function draw(s) {
    if (built !== s) build(s);
    const now = performance.now(); let dt = test ? s.t - lastT : (now - lastNow) / 1000; lastT = s.t; lastNow = now; dt = Math.max(0, Math.min(0.1, dt)); rt += dt; windTime.value = rt;
    const p = s.player, penView = s.view === 'pen', moving = p.speed > 0.3, running = p.speed > CFG.player.speed * CFG.player.creepFrac;

    // player: bob, lean into the run, swinging hands and feet, dust when running
    const stride = rt * (running ? 13 : 8), sw = moving ? Math.sin(stride) : 0;
    player.position.set(p.x, 0, p.z); player.rotation.y = p.dir; pIn.position.y = moving ? Math.abs(sw) * (running ? 0.11 : 0.05) : Math.sin(rt * 2.2) * 0.012;
    pIn.rotation.x = running ? 0.2 : moving ? 0.07 : 0; pParts.fl.position.z = sw * 0.26; pParts.fr.position.z = -sw * 0.26; pParts.fl.position.y = 0.15 + Math.max(0, sw) * 0.12; pParts.fr.position.y = 0.15 + Math.max(0, -sw) * 0.12;
    pParts.hl.position.z = -sw * 0.22; pParts.hr.position.z = sw * 0.22;
    if (running && !penView) { pStep -= dt; if (pStep <= 0) { pStep = 0.14; dust(p.x - Math.sin(p.dir) * 0.3, p.z - Math.cos(p.dir) * 0.3, 2); } }

    world.visible = player.visible = !penView; penGroup.visible = penView;
    if (penView !== wasPen) { wasPen = penView; camX = p.x; camZ = p.z; }
    kick = Math.max(0, kick - dt * 3.2); const punch = 1 - 0.07 * Math.sin(kick * Math.PI) * kick;
    let cx, cz;
    if (penView) { // frame the whole pen whatever the screen shape
      const vt = Math.tan(CFG.camera.fov * Math.PI / 360), need = CFG.pen.radius + 1.2;
      const dist = Math.max(need * 0.98 / vt, need / (vt * camera.aspect)) * punch; labelK = 1 + Math.max(0, dist / 17 - 1) * 0.45; scene.fog.near = dist * 1.3; scene.fog.far = dist * 3;
      camera.position.set(Math.sin(rt * 0.12) * 0.5, dist * 0.8, dist * 0.6); camera.lookAt(0, 0, 0.4); cx = 0; cz = 0;
    } else { // follow with a soft lag; pull back on tall (portrait) screens so you can see to the sides
      const f = Math.min(1, dt * 7); camX += (p.x - camX) * f; camZ += (p.z - camZ) * f; if (Math.hypot(p.x - camX, p.z - camZ) > 8) { camX = p.x; camZ = p.z; }
      const k = (camera.aspect < 1 ? 1.55 : (camera.aspect > 2 ? 0.8 : 1)) * punch;
      camera.position.set(camX, CFG.camera.height * k, camZ + CFG.camera.back * k); camera.lookAt(camX, 0.5, camZ - 1); labelK = 1; scene.fog.near = 30 * k; scene.fog.far = 60 * k; cx = camX; cz = camZ; }

    // pen ambience: pond ripples, chimney smoke, the ball gets nudged
    if (penView) { pondT -= dt; if (pondT <= 0) { pondT = 1.5 + Math.random(); fx.ring(pond.x + (Math.random() - 0.5) * 1.6, pond.z + (Math.random() - 0.5) * 0.8, 0xdff4ff, 0.7, 1.5); }
      smokeT -= dt; if (smokeT <= 0) { smokeT = 0.45; fx.emit(1, chimney.x, 2.35, chimney.z, { speed: 0.12, up: 0.9, g: -0.5, life: 2.4, size: 0.15, grow: 1.6, sat: 0, light: 0.94, drag: 0.3, floor: -9, vx: 0.25 }); } }

    const seen = new Set();
    const nRest = penView ? Object.values(s.owned).filter(r => r.where === 'pen' && !r.active).length : 0;
    if (nRest !== hutN) { hutN = nRest; if (hutLabel) penGroup.remove(hutLabel); hutLabel = null;
      if (nRest > 0) { hutLabel = textSprite(`+${nRest} resting`, '#1d2433', '#ffd447'); hutLabel.position.set(CFG.pen.hut.x, 2.9, CFG.pen.hut.z); penGroup.add(hutLabel); } }
    if (hutLabel) hutLabel.scale.set(2.6 * labelK, 0.82 * labelK, 1);
    selRing.visible = false;
    for (const e of s.out) { seen.add(e.id);
      let v = oMeshes.get(e.id); if (!v) { v = buildCreature(e, true); oMeshes.set(e.id, v); }
      const here = (e.place === 'pen') === penView;
      if (e.id === s.selected && here) { selRing.visible = true; selRing.position.set(e.x, 0.09, e.z); selRing.scale.setScalar(e.size * (1 + Math.sin(rt * 6) * 0.06)); selRing.rotation.z = rt * 1.5; }
      v.g.visible = here; v.g.position.set(e.x, 0, e.z);
      const nap = e.state === 'nap', fast = e.state === 'chase' || e.state === 'run';
      const hop = e.hopT > 0 ? Math.abs(Math.sin(e.hopT * 12)) * 0.45 : (e.moving ? Math.abs(Math.sin(rt * (fast ? 13 : 8) + e.seed)) * (fast ? 0.2 : 0.12) : 0);
      animate(v, e, dt, hop, { asleep: nap, squash: nap ? 0.8 : 1 }); v.inner.rotation.z += ((nap ? 0.22 : 0) - v.inner.rotation.z) * Math.min(1, dt * 6);
      if (here) { if (fast && e.moving && every(v, 't1', 0.12, dt)) dust(e.x, e.z);
        if (nap && every(v, 't2', 1.1, dt)) fx.float('z', e.x + 0.4, 1.2 * e.size, e.z, { size: 0.36, vy: 0.7, life: 1.5, spread: 0.2 });
        if (e.shiny && every(v, 't2', 0.5, dt)) fx.float('spark', e.x, 0.9 * e.size, e.z, { size: 0.3, vy: 0.6, life: 0.7, spread: 1 });
        if (e.place === 'follow' && e.moving && running && every(v, 't1', 0.2, dt)) dust(e.x, e.z); }
      v.label.position.y = 1.75 * e.size + 0.25 * labelK; v.label.scale.set(1.9 * labelK, 0.6 * labelK, 1); v.emote.scale.setScalar(0.9 * labelK); v.emote.visible = !!e.emote; if (e.emote) { v.emote.material.map = emoteTex[e.emote]; v.emote.position.set(0.75, 1.6 * e.size + 0.2 + Math.sin(rt * 5) * 0.06, 0); } }
    for (const [id, v] of oMeshes) if (!seen.has(id)) { outGroup.remove(v.g); oMeshes.delete(id); }

    bushes.forEach((b, i) => { const src = s.bushes[i]; b.bs.forEach((k2, j) => { k2.visible = j < src.berries * 2; });
      if (b.wob > 0) { b.wob -= dt; const w = Math.sin(b.wob * 40) * b.wob * 0.5; b.g.scale.set(1 + w, 1 - w, 1 + w); if (b.wob <= 0) b.g.scale.set(1, 1, 1); } });

    const alive = new Set();
    for (const c of s.creatures) {
      alive.add(c.id);
      let v = cMeshes.get(c.id); if (!v) { v = buildCreature(c); cMeshes.set(c.id, v); if (s.t < 0.5) v.born = -9; }
      v.g.position.set(c.x, 0, c.z);
      const eat = c.state === 'eat', flee = c.state === 'flee', walk = flee || c.state === 'toBerry' || (c.state === 'wander' && c.moving) || (c.trust >= 1 && Math.hypot(c.x - p.x, c.z - p.z) > CFG.creature.followDist);
      const hop = eat ? 0 : walk ? Math.abs(Math.sin(rt * (flee ? 15 : 8) + c.id)) * (flee ? 0.22 : 0.12) : c.trust >= 1 ? Math.abs(Math.sin(rt * 5 + c.id)) * 0.1 : 0;
      animate(v, c, dt, hop); v.inner.rotation.x = eat ? 0.4 + Math.sin(rt * 18) * 0.14 : 0;
      if (eat && every(v, 't1', 0.13, dt)) fx.emit(2, c.x + Math.sin(c.dir) * 0.5 * c.size, 0.3, c.z + Math.cos(c.dir) * 0.5 * c.size, { speed: 1.2, up: 1.8, g: 9, life: 0.4, size: 0.05, hue: 0.97, sat: 0.8, light: 0.55 });
      if (flee && every(v, 't1', 0.09, dt)) dust(c.x, c.z, 1, { size: 0.15 });
      if (c.trust >= 1 && every(v, 't2', 0.45, dt)) fx.float('spark', c.x, 0.7 * c.size, c.z, { size: 0.3, vy: 0.9, life: 0.8, spread: 1.3 });
      const tr = +c.trust.toFixed(2);
      if (tr !== v.trustShown) { v.trustShown = tr; v.fg.geometry.dispose();
        v.fg.geometry = new THREE.RingGeometry(0.85, 1.05, 28, 1, Math.PI / 2, -Math.max(0.0001, tr) * Math.PI * 2); v.fg.visible = tr > 0; }
      v.heart.visible = c.trust >= 1; v.heart.position.y = 1.7 * c.size + Math.sin(rt * 4) * 0.12; v.heart.rotation.y = rt * 3;
    }
    for (const [id, v] of cMeshes) if (!alive.has(id)) { world.remove(v.g); cMeshes.delete(id); }

    const liveDrops = new Set(s.drops);
    for (const d of s.drops) { let q = dMeshes.get(d); if (!q) { q = { m: new THREE.Mesh(G.small, berryMat), landed: false }; q.m.scale.setScalar(0.2); world.add(q.m); dMeshes.set(d, q); }
      const u = Math.min(1, (s.t - d.t0) / 0.35); q.m.position.set(d.from.x + (d.x - d.from.x) * u, 0.2 + Math.sin(u * Math.PI) * 1.6 + (1 - u) * 0.9, d.from.z + (d.z - d.from.z) * u); q.m.rotation.x = rt * 9;
      if (u >= 1 && !q.landed) { q.landed = true; dust(d.x, d.z, 5, { speed: 1.5 }); } }
    for (const [d, q] of dMeshes) if (!liveDrops.has(d)) { world.remove(q.m); dMeshes.delete(d); }

    fx.update(dt, rt, cx, cz, penView);
    renderer.render(scene, camera);
  }
  const setScale = n => { renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, n)); resize(); };
  return { draw, pick, event, toScreen, fxCount: fx.count, setQuality: fx.setQuality, setScale };
}
