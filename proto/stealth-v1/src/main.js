// [MINE] 잠입 로봇 시험장 시제품 — 시험실 하나에서 핵심 규칙과 그래픽을 함께 확인한다.
//  · 움직일 때만 시간이 흐른다 (멈추면 감시 카메라 회전·드론·노출도가 모두 멈춤)
//  · 감시 빛(원뿔)에 몸이 드러나면 노출도가 오르고, 가득 차면 발각 → 시험 재시작
//  · 감시 카메라를 조준해 [E] 해킹 → 그 카메라 화면으로 전환, [Q] 잠시 끄기, [Tab] 다음 카메라
//  · 단말기 T-1 [E] 해킹 → 출구 레이저 해제 → 출구 복도로 나가면 통과
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Pipeline, LAYER } from './render.js';
import * as LV from './level.js';
import { exposure } from './detect.js';

const $ = (id) => document.getElementById(id);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------- 렌더러·장면 ----------------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.autoClear = false;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const pipe = new Pipeline(renderer, scene);
const M = pipe.worldMat;

const staticMesh = new THREE.Mesh(LV.buildStatic(), M);
scene.add(staticMesh);
const mesh = (geo, mat, layer = LAYER.WORLD) => { const m = new THREE.Mesh(LV.withMat(geo, mat), M); m.layers.set(layer); return m; };

// ---------------- 감시 카메라 ----------------
const cams = LV.CAMERAS.map((def, i) => {
  const g = new THREE.Group();
  const body = mesh(new RoundedBoxGeometry(0.3, 0.24, 0.42, 2, 0.04), LV.MAT.BLACK);
  const lens = mesh(new THREE.BoxGeometry(0.12, 0.09, 0.02), def.kind === 'spot' ? LV.MAT.RED_GLOW : LV.MAT.CYAN);
  lens.position.z = 0.22;
  g.add(body, lens); g.position.copy(def.pos); scene.add(g);
  body.userData.hack = { type: 'cam', idx: i };
  const baseDir = def.aim.clone().sub(def.pos).normalize();
  const view = new THREE.PerspectiveCamera(74, 1, 0.1, 50); view.layers.enable(LAYER.BODY);
  return { def, g, body, lens, baseDir, dir: baseDir.clone(), view, offUntil: -1 };
});
const spotCams = cams.filter(c => c.def.kind === 'spot');

// ---------------- 순찰 드론 ----------------
const drone = { g: new THREE.Group(), s: 0, heading: V3(1, 0, 0), pos: V3(), dir: V3() };
{
  const big = mesh(new THREE.OctahedronGeometry(0.42, 0), LV.MAT.CRYSTAL); big.scale.set(1, 1.35, 1);
  const small = mesh(new THREE.OctahedronGeometry(0.2, 0), LV.MAT.CRYSTAL); small.position.set(0.32, 0.28, -0.1); small.rotation.set(0.5, 0.3, 0.2);
  const eye = mesh(new THREE.BoxGeometry(0.1, 0.06, 0.02), LV.MAT.RED_GLOW); eye.position.set(0, -0.12, 0.36);
  drone.g.add(big, small, eye); scene.add(drone.g);
  const P = LV.DRONE.path; drone.len = P.map((p, i) => p.distanceTo(P[(i + 1) % P.length]));
  drone.total = drone.len.reduce((a, b) => a + b, 0);
}
function dronePoint(s) {
  const P = LV.DRONE.path; s = ((s % drone.total) + drone.total) % drone.total;
  for (let i = 0; i < P.length; i++) { if (s <= drone.len[i]) return P[i].clone().lerp(P[(i + 1) % P.length], s / drone.len[i]); s -= drone.len[i]; }
  return P[0].clone();
}

// ---------------- 레이저 문 ----------------
const lasers = LV.LASER_Y.map(y => { const m = mesh(new THREE.BoxGeometry(LV.DOOR.x1 - LV.DOOR.x0, 0.018, 0.018), LV.MAT.RED_GLOW); m.position.set((LV.DOOR.x0 + LV.DOOR.x1) / 2, y, LV.DOOR.z); scene.add(m); return m; });

// ---------------- 플레이어 (시험 로봇) ----------------
const P = { pos: V3(), yaw: 0, pitch: 0, eye: 1.35, r: 0.32, walk: 2.6, run: 4.2 };
const fpCam = new THREE.PerspectiveCamera(70, 1, 0.05, 60);
fpCam.layers.enable(LAYER.HAND);
scene.add(fpCam);
const body = new THREE.Group();
{
  const torso = mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.8, 20), LV.MAT.WHITE, LAYER.BODY); torso.position.y = 0.55;
  const head = mesh(new THREE.SphereGeometry(0.2, 20, 14), LV.MAT.WHITE, LAYER.BODY); head.position.y = 1.18;
  const eye = mesh(new THREE.BoxGeometry(0.2, 0.05, 0.04), LV.MAT.CYAN, LAYER.BODY); eye.position.set(0, 1.2, -0.18);
  body.add(torso, head, eye); scene.add(body);
}
// 1인칭 해킹 장치 (손 대신)
const hand = new THREE.Group();
{
  const dev = mesh(new RoundedBoxGeometry(0.11, 0.064, 0.34, 2, 0.012), LV.MAT.BLACK, LAYER.HAND);
  const tip = mesh(new RoundedBoxGeometry(0.06, 0.04, 0.06, 2, 0.006), LV.MAT.BLACK, LAYER.HAND); tip.position.z = -0.19;
  const scr = mesh(new THREE.BoxGeometry(0.08, 0.004, 0.18), LV.MAT.CYAN, LAYER.HAND); scr.position.set(0, 0.034, 0.03);
  hand.add(dev, tip, scr); hand.position.set(0.25, -0.21, -0.5); hand.rotation.set(0.18, -0.22, 0);
  fpCam.add(hand);
}
const colliders = () => G.laserOn ? [...LV.COLLIDERS, LV.LASER_GATE] : LV.COLLIDERS;
function blocked(x, z) {
  for (const b of colliders()) {
    if (b.max.y < 0.25 || b.min.y > 1.5) continue;
    if (x > b.min.x - P.r && x < b.max.x + P.r && z > b.min.z - P.r && z < b.max.z + P.r) return true;
  }
  return false;
}

// ---------------- 게임 상태 ----------------
const G = { mode: 'fp', started: false, camIdx: 0, laserOn: true, expo: 0, expoWho: -1, alarm: 0, detections: 0, gameTime: 0, timeScale: 0.03, realTime: 0, target: null, perf: false, debug: false, clearTime: 0 };
const keys = new Set();
function resetRoom(full) {
  P.pos.set(LV.START.x, 0, LV.START.z); P.yaw = LV.START.yaw; P.pitch = -0.08;
  G.mode = 'fp'; G.laserOn = true; G.expo = 0; G.gameTime = 0; drone.s = drone.total * 0.42;   // 드론은 방 반대편에서 출발
  cams.forEach(c => c.offUntil = -1);
  if (full) { G.detections = 0; G.realTime = 0; }
  $('clear').hidden = true;
}

addEventListener('keydown', (e) => {
  if (['Tab', 'F3', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (!G.started) return;
  if (e.code === 'KeyE') interact();
  if (e.code === 'Tab' && G.mode === 'cam') G.camIdx = (G.camIdx + 1) % cams.length;
  if (e.code === 'KeyQ' && G.mode === 'cam') disableCam(cams[G.camIdx]);
  if (e.code === 'KeyR') resetRoom(true);
  if (e.code === 'F3') G.perf = !G.perf;
  if (e.code === 'KeyO') pipe.opts.ao = !pipe.opts.ao;
  if (e.code === 'KeyV') pipe.opts.volume = !pipe.opts.volume;
  if (e.code === 'KeyB') G.debug = !G.debug;
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
renderer.domElement.addEventListener('click', () => { start(); renderer.domElement.requestPointerLock?.(); });
$('start').addEventListener('click', () => { start(); renderer.domElement.requestPointerLock?.(); });
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== renderer.domElement || G.mode !== 'fp') return;
  P.yaw -= e.movementX * 0.0022; P.pitch = THREE.MathUtils.clamp(P.pitch - e.movementY * 0.0022, -1.3, 1.3);
  G.lookKick = Math.min(1, (G.lookKick || 0) + Math.hypot(e.movementX, e.movementY) * 0.004);   // 둘러보면 시간이 아주 조금 흐름
});
function start() { if (G.started) return; G.started = true; $('start').hidden = true; resetRoom(true); }

function interact() {
  if (G.mode === 'cam') { G.mode = 'fp'; return; }
  if (G.mode !== 'fp' || !G.target) return;
  if (G.target.type === 'cam') { G.mode = 'cam'; G.camIdx = G.target.idx; flash(`${cams[G.target.idx].def.name} 해킹 — 이 카메라로 봅니다`); }
  else if (G.target.type === 'terminal' && G.laserOn) { G.laserOn = false; flash('단말기 T-1 해킹 — 출구 레이저 해제'); }
}
const OFF_TIME = 8;   // 끈 카메라가 다시 켜지기까지 (게임 시간 초 — 움직여야 흐름)
function disableCam(c) {
  if (c.def.kind !== 'spot') { flash(`${c.def.name}은 보기 전용 카메라라 끌 수 없습니다`); return; }
  c.offUntil = G.gameTime + OFF_TIME; flash(`${c.def.name} 꺼짐 (${OFF_TIME}초 — 움직이는 동안만 흐름)`);
}
let flashT = 0;
function flash(msg) { $('msg').textContent = msg; $('msg').style.opacity = 1; flashT = 2.2; }

// ---------------- 갱신 ----------------
const ray = new THREE.Raycaster();
const tmp = V3();
function aimTarget() {
  // 화면 가운데 광선: 가장 먼저 맞는 물체가 카메라 몸체거나, 단말기 근처 표면이면 대상
  ray.setFromCamera({ x: 0, y: 0 }, fpCam); ray.far = 20;
  const hits = ray.intersectObjects([staticMesh, ...cams.map(c => c.body)], false);
  const h = hits[0]; if (!h) return null;
  if (h.object.userData.hack) return h.object.userData.hack;
  if (h.point.distanceTo(LV.TERMINAL.pos) < 0.75 && h.distance < LV.TERMINAL.range) return { type: 'terminal' };
  return null;
}
function lightsNow() {
  const L = spotCams.map(c => ({ on: G.gameTime >= c.offUntil, pos: c.def.pos.clone().addScaledVector(c.dir, 0.25), dir: c.dir, inner: c.def.inner, outer: c.def.outer, intensity: c.def.intensity, range: 26 }));
  L.push({ on: true, pos: drone.pos.clone().add(V3(0, -0.15, 0)), dir: drone.dir, inner: LV.DRONE.inner, outer: LV.DRONE.outer, intensity: LV.DRONE.intensity, range: 12 });
  return L;
}

function update(dt) {
  G.realTime += dt;
  // 1) 플레이어 이동 (실제 시간으로 — 시간 규칙은 '세상'에만 적용)
  let moved = 0;
  if (G.mode === 'fp' && G.started) {
    const fwd = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), side = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    if (fwd || side) {
      const sp = keys.has('ShiftLeft') ? P.run : P.walk;
      const f = V3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)), r = V3(-f.z, 0, f.x);
      const m = f.multiplyScalar(fwd).add(r.multiplyScalar(side)).normalize().multiplyScalar(sp * dt);
      const x0 = P.pos.x, z0 = P.pos.z;
      if (!blocked(P.pos.x + m.x, P.pos.z)) P.pos.x += m.x;
      if (!blocked(P.pos.x, P.pos.z + m.z)) P.pos.z += m.z;
      moved = Math.hypot(P.pos.x - x0, P.pos.z - z0) / Math.max(dt, 1e-4) / P.walk;
    }
  }
  // 2) 시간 규칙: 움직인 만큼(걷기 = 100 %) 세상이 흐름. 멈추면 3 %. 카메라 화면을 보는 동안은 0(생각할 시간)
  G.lookKick = Math.max(0, (G.lookKick || 0) - dt * 4);
  const target = G.mode === 'cam' ? 0 : G.mode === 'clear' || !G.started ? 1 : Math.min(1, 0.03 + Math.min(1, moved) * 0.97 + (G.lookKick || 0) * 0.2);
  G.timeScale += (target - G.timeScale) * Math.min(1, dt * 12);
  const gdt = dt * G.timeScale;
  G.gameTime += gdt;

  // 3) 감시 카메라 좌우 회전 (게임 시간)
  for (const c of cams) {
    if (c.def.sweep) c.dir.copy(c.baseDir).applyAxisAngle(V3(0, 1, 0), c.def.sweep * Math.sin(G.gameTime * 2 * Math.PI / c.def.period));
    c.g.lookAt(tmp.copy(c.def.pos).add(c.dir));
    const on = c.def.kind !== 'spot' || G.gameTime >= c.offUntil;
    c.lens.visible = on;
    c.view.position.copy(c.def.pos).addScaledVector(c.dir, 0.3); c.view.lookAt(tmp.copy(c.view.position).add(c.dir));
  }
  // 4) 드론: 경로를 따라 이동, 진행 방향을 부드럽게 돌림, 탐조등은 앞 아래
  drone.s += LV.DRONE.speed * gdt;
  drone.pos.copy(dronePoint(drone.s)); drone.pos.y += Math.sin(G.gameTime * 1.7) * 0.08;
  const ahead = dronePoint(drone.s + 0.8).sub(dronePoint(drone.s)); ahead.y = 0; ahead.normalize();
  drone.heading.lerp(ahead, Math.min(1, gdt * 3)).normalize();
  const hp = LV.DRONE.pitch; drone.dir.set(drone.heading.x * Math.cos(hp), Math.sin(hp), drone.heading.z * Math.cos(hp)).normalize();
  drone.g.position.copy(drone.pos); drone.g.lookAt(tmp.copy(drone.pos).add(drone.heading)); drone.g.rotateY(G.gameTime * 0.6);

  // 5) 레이저·몸·1인칭 카메라
  lasers.forEach(l => l.visible = G.laserOn);
  body.position.copy(P.pos); body.rotation.y = P.yaw;
  fpCam.position.set(P.pos.x, P.eye, P.pos.z); fpCam.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
  hand.position.y = -0.21 + Math.sin(G.realTime * 9) * 0.006 * Math.min(1, moved);
  scene.updateMatrixWorld();

  // 6) 발각: 같은 빛 규칙으로 몸의 표본점 3개를 검사 → 노출도 (게임 시간으로 증감)
  const lights = lightsNow();
  pipe.setLights(lights);
  if (G.mode !== 'clear' && G.started) {
    const ex = exposure(lights, P.pos, colliders());
    G.expoWho = ex.who; G.expoAmt = ex.amount;
    G.expo = ex.amount > 0.02 ? Math.min(1, G.expo + gdt * 1.4 * (0.35 + ex.amount)) : Math.max(0, G.expo - gdt * 0.5);
    if (G.expo >= 1) { G.detections++; G.alarm = 1; resetRoom(false); flash(`발각 (${ex.who === 2 ? '드론' : spotCams[ex.who].def.name}) — 시험실을 처음부터 다시`); }
    if (!G.laserOn && P.pos.z < LV.EXIT_Z && G.mode === 'fp') { G.mode = 'clear'; G.clearTime = G.realTime; showClear(); }
  }
  G.alarm = Math.max(0, G.alarm - dt * 1.2);
  G.target = G.mode === 'fp' ? aimTarget() : null;
  flashT -= dt; if (flashT < 0) $('msg').style.opacity = 0;
}
function showClear() {
  $('clear').hidden = false;
  $('clear').innerHTML = `<b>TEST 01 통과</b><br>걸린 시간 ${G.clearTime.toFixed(1)}초 · 발각 ${G.detections}회<br><span>R 다시 하기</span>`;
}

// ---------------- HUD ----------------
function hud(fps) {
  const fp = G.mode !== 'cam';
  document.body.classList.toggle('cam', !fp);
  $('expoFill').style.width = (G.expo * 100).toFixed(1) + '%';
  $('expoWho').textContent = G.expoAmt > 0.02 ? `감시 중: ${G.expoWho === 2 ? '드론' : spotCams[G.expoWho]?.def.name}` : '';
  $('timeFill').style.width = (G.timeScale * 100).toFixed(0) + '%';
  $('timeLab').textContent = G.mode === 'cam' ? '시간 정지 (해킹 중)' : G.timeScale < 0.1 ? '시간 거의 멈춤' : '시간 흐름';
  const t = G.target;
  $('prompt').hidden = !(fp && t);
  if (t) $('prompt').innerHTML = t.type === 'cam' ? `${cams[t.idx].def.name} <b>[E] 해킹</b>` : G.laserOn ? `단말기 T-1 · 출구 레이저 <b>[E] 해킹</b>` : '단말기 T-1 · 레이저 해제됨';
  if (!fp) {
    const c = cams[G.camIdx]; const off = c.def.kind === 'spot' && G.gameTime < c.offUntil;
    $('rec').innerHTML = `<i></i>${c.def.name} · 해킹됨${off ? ` · 꺼짐 ${(c.offUntil - G.gameTime).toFixed(1)}s` : ''}`;
    const s = Math.floor(G.gameTime); $('ts').textContent = `TEST 01   00:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    $('camHint').innerHTML = `[Q] 이 카메라 끄기 &nbsp; [Tab] 다음 카메라 &nbsp; [E] 몸으로 돌아가기<br>빗금 = 다른 감시 빛이 닿는 곳 · 그림자 = 사각지대`;
  }
  $('perf').hidden = !G.perf;
  if (G.perf) $('perf').textContent = `${fps.toFixed(0)} fps · ${pipe.w}×${pipe.h} (반해상도 ${pipe.hw}×${pipe.hh})\n${pipe.timer.text(fps)}\nAO ${pipe.opts.ao ? '켬' : '끔'} [O] · 부피광 ${pipe.opts.volume ? '켬' : '끔'} [V] · 표본 ${pipe.opts.volSteps}`;
}

// ---------------- 크기·루프 ----------------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h); pipe.resize(w, h);
  for (const c of [fpCam, ...cams.map(c => c.view)]) { c.aspect = w / h; c.updateProjectionMatrix(); }
}
addEventListener('resize', resize); resize();
resetRoom(true);
let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 60;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  update(dt);
  const cam = G.mode === 'cam' ? cams[G.camIdx].view : fpCam;
  const own = G.mode === 'cam' ? spotCams.indexOf(cams[G.camIdx]) : -2;
  pipe.render(cam, { cctv: G.mode === 'cam', hatchOwn: G.mode === 'cam' ? own : -2, alarm: G.alarm, timeScale: G.timeScale });
  hud(fps);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 자동 시험용 손잡이
window.__sim = {
  G, P, cams, drone, pipe, keys, start, interact, disableCam: (i) => disableCam(cams[i]), resetRoom,
  setPlayer(x, z, yaw, pitch = 0) { P.pos.set(x, 0, z); P.yaw = yaw; P.pitch = pitch; },
  step(dt, n = 1) { for (let i = 0; i < n; i++) update(dt); },
  lights: lightsNow,
};
