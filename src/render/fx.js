// Everything small that makes the world feel alive: particles, floating icons, shock rings,
// light orbs, drifting motes, butterflies and cloud shadows. All pooled, nothing allocated per frame.
import * as THREE from 'three';
import { CFG } from '../config.js';

export function createFx(scene, tex) {
  const F = CFG.fx;
  let quality = 1;
  const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

  // ---- chunky particles (dust, confetti, crumbs, sparkles) ----
  const N = F.maxParticles;
  const pMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
  pMesh.frustumCulled = false; pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(pMesh);
  const P = Array.from({ length: N }, () => ({ life: 0 })); let cursor = 0, live = 0;
  for (let i = 0; i < N; i++) { pMesh.setMatrixAt(i, HIDE); pMesh.setColorAt(i, col.set(0xffffff)); }
  function emit(n, x, y, z, o = {}) {
    n = Math.max(1, Math.round(n * quality));
    for (let k = 0; k < n; k++) {
      const p = P[cursor], i = cursor; cursor = (cursor + 1) % N;
      const a = Math.random() * 6.283, sp = (o.speed ?? 2) * (0.4 + Math.random() * 0.6), r = (o.radius ?? 0.15) * Math.random();
      p.x = x + Math.cos(a) * r; p.y = y + (o.yVar ?? 0) * Math.random(); p.z = z + Math.sin(a) * r;
      p.vx = Math.cos(a) * sp + (o.vx ?? 0); p.vz = Math.sin(a) * sp + (o.vz ?? 0); p.vy = (o.up ?? 2) * (0.5 + Math.random() * 0.5);
      p.g = o.g ?? 9; p.drag = o.drag ?? 1.5; p.max = p.life = (o.life ?? 0.6) * (0.7 + Math.random() * 0.6); p.size = (o.size ?? 0.1) * (0.6 + Math.random() * 0.8);
      p.floor = o.floor ?? 0.04; p.grow = o.grow ?? 0;
      col.setHSL(((o.hue ?? 0.1) + (Math.random() - 0.5) * (o.hueVar ?? 0.04) + 1) % 1, o.sat ?? 0.5, (o.light ?? 0.7) + (Math.random() - 0.5) * 0.12);
      pMesh.setColorAt(i, col);
    }
    pMesh.instanceColor.needsUpdate = true;
  }

  // ---- floating icons (hearts, z, notes, sparks) ----
  const sprites = Array.from({ length: F.maxSprites }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.heart, transparent: true, depthTest: false })); s.visible = false; scene.add(s); return { s, life: 0 }; });
  let sCur = 0;
  function float(kind, x, y, z, o = {}) {
    const f = sprites[sCur]; sCur = (sCur + 1) % sprites.length;
    f.s.material.map = tex[kind]; f.s.position.set(x + (Math.random() - 0.5) * (o.spread ?? 0.5), y, z + (Math.random() - 0.5) * (o.spread ?? 0.5));
    f.vy = o.vy ?? 1.3; f.max = f.life = o.life ?? 1.1; f.size = o.size ?? 0.5; f.sway = Math.random() * 6; f.s.visible = true;
  }

  // ---- shock rings on the ground ----
  const ringGeo = new THREE.RingGeometry(0.86, 1, 40);
  const rings = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); return { m, life: 0 }; });
  let rCur = 0;
  function ring(x, z, color, maxR = 3, life = 0.5) { const r = rings[rCur]; rCur = (rCur + 1) % rings.length; r.m.position.set(x, 0.08, z); r.m.material.color.set(color); r.maxR = maxR; r.max = r.life = life; r.m.visible = true; }

  // ---- light orbs: a creature turning into light and flying to / from its card ----
  const orbs = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff })); m.visible = false; scene.add(m); return { m, life: 0, a: new THREE.Vector3(), b: new THREE.Vector3() }; });
  let oCur = 0;
  function orb(ax, ay, az, bx, by, bz, hue, life = 0.55, grow = false) { const o = orbs[oCur]; oCur = (oCur + 1) % orbs.length; o.a.set(ax, ay, az); o.b.set(bx, by, bz); o.hue = hue; o.max = o.life = life; o.grow = grow; o.m.material.color.setHSL(hue, 0.9, 0.78); o.m.visible = true; }

  // ---- ambience: drifting motes, butterflies, cloud shadows (all follow the camera centre) ----
  const moteMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xfffbe0, transparent: true, opacity: 0.85 }), F.motes);
  moteMesh.frustumCulled = false; scene.add(moteMesh);
  const motes = Array.from({ length: F.motes }, () => ({ x: (Math.random() - 0.5) * F.moteBox, z: (Math.random() - 0.5) * F.moteBox, y: 0.6 + Math.random() * 3.2, ph: Math.random() * 6.283, sp: 0.3 + Math.random() * 0.5 }));
  const wingGeo = new THREE.PlaneGeometry(0.22, 0.3); wingGeo.translate(0.11, 0, 0);
  const flies = Array.from({ length: F.butterflies }, (_, i) => { const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL([0.12, 0.58, 0.95, 0.08, 0.75][i % 5], 0.9, 0.68), side: THREE.DoubleSide });
    const a = new THREE.Mesh(wingGeo, mat), b = new THREE.Mesh(wingGeo, mat); b.scale.x = -1; a.rotation.x = b.rotation.x = -Math.PI / 2; g.add(a, b); scene.add(g);
    return { g, a, b, x: (Math.random() - 0.5) * 16, z: (Math.random() - 0.5) * 16, dir: Math.random() * 6.283, turn: 0, ph: Math.random() * 6 }; });
  const cloudCv = document.createElement('canvas'); cloudCv.width = cloudCv.height = 128; { const x = cloudCv.getContext('2d'), g = x.createRadialGradient(64, 64, 6, 64, 64, 64); g.addColorStop(0, 'rgba(11,42,18,1)'); g.addColorStop(0.55, 'rgba(11,42,18,0.7)'); g.addColorStop(1, 'rgba(11,42,18,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
  const cloudMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cloudCv), transparent: true, opacity: F.cloudShade, depthWrite: false });
  const clouds = Array.from({ length: F.clouds }, (_, i) => { const m = new THREE.Mesh(new THREE.CircleGeometry(1, 24), cloudMat); m.rotation.x = -Math.PI / 2; m.position.y = 0.06; m.scale.set(11 + i * 4, 8 + i * 3, 1); scene.add(m);
    return { m, x: (i - 1) * 22, z: (i * 13) % 30 - 15, sp: 0.7 + i * 0.25 }; });

  const wrap = (d, box) => ((d % box) + box * 1.5) % box - box / 2;
  function update(dt, t, cx, cz, penView) {
    live = 0;
    for (let i = 0; i < N; i++) { const p = P[i]; if (p.life <= 0) continue;
      p.life -= dt; if (p.life <= 0) { pMesh.setMatrixAt(i, HIDE); continue; }
      const dr = Math.max(0, 1 - p.drag * dt); p.vx *= dr; p.vz *= dr; p.vy -= p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < p.floor) { p.y = p.floor; p.vy *= -0.35; }
      const u = p.life / p.max, s = p.size * (p.grow ? (1 + (1 - u) * p.grow) * Math.min(1, u * 2.5) : Math.min(1, u * 2.2));
      m4.compose(v.set(p.x, p.y, p.z), q0, sc.set(s, s, s)); pMesh.setMatrixAt(i, m4); live++; }
    pMesh.instanceMatrix.needsUpdate = true;

    for (const f of sprites) { if (f.life <= 0) continue; f.life -= dt; if (f.life <= 0) { f.s.visible = false; continue; }
      const u = f.life / f.max; f.s.position.y += f.vy * dt; f.s.position.x += Math.sin(t * 4 + f.sway) * 0.25 * dt;
      const k = f.size * Math.min(1, (1 - u) * 6 + 0.3); f.s.scale.set(k, k, 1); f.s.material.opacity = Math.min(1, u * 2.2); }

    for (const r of rings) { if (r.life <= 0) continue; r.life -= dt; if (r.life <= 0) { r.m.visible = false; continue; }
      const u = 1 - r.life / r.max, e = 1 - (1 - u) * (1 - u); r.m.scale.setScalar(0.2 + r.maxR * e); r.m.material.opacity = (1 - u) * 0.9; }

    for (const o of orbs) { if (o.life <= 0) continue; o.life -= dt;
      const u = Math.min(1, 1 - o.life / o.max), e = u * u * (3 - 2 * u);
      o.m.position.lerpVectors(o.a, o.b, e); o.m.position.y += Math.sin(u * Math.PI) * 1.2;
      const s = (o.grow ? 0.15 + e * 0.4 : 0.55 - e * 0.4) * (1 + Math.sin(t * 40) * 0.08); o.m.scale.setScalar(s);
      emit(2, o.m.position.x, o.m.position.y, o.m.position.z, { speed: 0.6, up: 0.4, g: 1.5, life: 0.45, size: 0.09, hue: o.hue, sat: 0.9, light: 0.8, hueVar: 0.08 });
      if (o.life <= 0) { o.m.visible = false; emit(10, o.b.x, o.b.y, o.b.z, { speed: 2.5, up: 1.5, g: 3, life: 0.5, size: 0.1, hue: o.hue, sat: 0.9, light: 0.82, hueVar: 0.1 }); } }

    const box = F.moteBox;
    motes.forEach((mo, i) => { const x = cx + wrap(mo.x + t * mo.sp * 0.6 - cx, box), z = cz + wrap(mo.z + Math.sin(t * 0.3 + mo.ph) * 2 - cz, box);
      const y = mo.y + Math.sin(t * mo.sp + mo.ph) * 0.5, s = (0.035 + 0.02 * Math.sin(t * 2 + mo.ph)) * (i < F.motes * quality ? 1 : 0);
      m4.compose(v.set(x, y, z), q0, sc.set(s, s, s)); moteMesh.setMatrixAt(i, m4); });
    moteMesh.instanceMatrix.needsUpdate = true;

    const range = penView ? CFG.pen.radius - 1 : 11;
    for (const b of flies) { b.turn -= dt; if (b.turn <= 0) { b.turn = 0.6 + Math.random() * 1.6; b.dir += (Math.random() - 0.5) * 2.4; }
      const dx = b.x - cx, dz = b.z - cz, far = Math.hypot(dx, dz); if (far > range) { b.dir = Math.atan2(-dx, -dz) + (Math.random() - 0.5); if (far > range + 14) { b.x = cx + (Math.random() - 0.5) * range; b.z = cz + (Math.random() - 0.5) * range; } }
      b.x += Math.sin(b.dir) * 1.6 * dt; b.z += Math.cos(b.dir) * 1.6 * dt;
      b.g.position.set(b.x, 1.1 + Math.sin(t * 2.3 + b.ph) * 0.35, b.z); b.g.rotation.y = b.dir; const flap = Math.sin(t * 22 + b.ph) * 1.0; b.a.rotation.y = flap; b.b.rotation.y = -flap; }

    for (const c of clouds) { c.x += c.sp * dt; c.m.visible = !penView; c.m.position.x = cx + wrap(c.x - cx, 70); c.m.position.z = cz + wrap(c.z - cz, 50); }
  }
  return { emit, float, ring, orb, update, count: () => live, setQuality: q => { quality = q; } };
}
