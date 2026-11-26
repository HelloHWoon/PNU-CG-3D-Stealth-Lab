// [MINE] 진입점: 렌더러·장면·파이프라인을 만들고, 입력을 규칙(game/test.js)에 넘기고, 매 프레임 갱신 → 렌더 → HUD.
import './style.css';
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Clock } from './time.js';
import { Pipeline, LAYER } from './render/pipeline.js';
import { MAT } from './render/mat.js';
import { ROOMS } from './level/rooms.js';
import { buildRoom, withMat } from './level/build.js';
import { Devices } from './stealth/devices.js';
import { Player } from './player/controls.js';
import { makeRobot } from './player/robot.js';
import { TestRun } from './game/test.js';
import { Hud } from './ui/hud.js';

// ---------------- 렌더러·장면 ----------------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(CONFIG.render.pixelRatio);
renderer.autoClear = false;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const pipe = new Pipeline(renderer, scene);
/** 메시 만들기: 모든 메시가 장면 재질 하나를 공유하고, 재질 차이는 정점 속성 aMat */
const mk = (geo, mat, layer = LAYER.WORLD) => { const m = new THREE.Mesh(withMat(geo, mat), pipe.worldMat); m.layers.set(layer); return m; };

// ---------------- 시험실 ----------------
const room = buildRoom(ROOMS[0]);
const staticMesh = new THREE.Mesh(room.geometry, pipe.worldMat);
scene.add(staticMesh);
const devices = new Devices(scene, room, mk);
const D = room.door;
const lasers = D.laserY.map(y => {
  const m = mk(new THREE.BoxGeometry(D.x1 - D.x0, 0.018, 0.018), MAT.RED_GLOW);
  m.position.set((D.x0 + D.x1) / 2, y, D.z); scene.add(m); return m;
});

// ---------------- 플레이어 ----------------
const fpCam = new THREE.PerspectiveCamera(CONFIG.player.fov, 1, 0.05, 60);
fpCam.layers.enable(LAYER.HAND);
scene.add(fpCam);
const clock = new Clock();
let run;   // Player가 충돌 목록을 run에서 받으므로 아래에서 연결
const player = new Player(fpCam, renderer.domElement, () => run.colliders());
const robot = makeRobot(scene, fpCam, mk);
run = new TestRun({ room, devices, player, clock, scene, staticMesh, lasers });
const hud = new Hud();
let perfOn = false;

// ---------------- 입력 ----------------
addEventListener('keydown', (e) => {
  if (['Tab', 'F3', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat || !run.started) return;
  if (e.code === 'KeyE') run.interact();
  if (e.code === 'Tab') run.nextCam();
  if (e.code === 'KeyQ') run.disableCam();
  if (e.code === 'KeyR') run.reset(true);
  if (e.code === 'F3') perfOn = !perfOn;
  if (e.code === 'KeyO') pipe.opts.ao = !pipe.opts.ao;
  if (e.code === 'KeyV') pipe.opts.volume = !pipe.opts.volume;
});
const begin = () => { run.start(); player.lock(); };
renderer.domElement.addEventListener('click', begin);
hud.el.start.addEventListener('click', begin);

// ---------------- 크기·루프 ----------------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h); pipe.resize(w, h);
  for (const c of [fpCam, ...devices.cams.map(c => c.view)]) { c.aspect = w / h; c.updateProjectionMatrix(); }
}
addEventListener('resize', resize); resize();
run.reset(true);

let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 60;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;   // 음수 dt 방지(첫 rAF 시각이 앞설 수 있음)
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  step(dt);
  hud.update(dt, run, lastLights, perfOn ? perfText() : null);
  requestAnimationFrame(frame);
}
let lastLights = [];
function step(dt) {
  lastLights = run.update(dt, fpCam);
  robot.update(player, clock.real);
  pipe.setLights(lastLights);
  const camView = run.mode === 'cam';
  const viewCam = camView ? devices.cams[run.camIdx] : null;
  const own = camView ? devices.spotCams.indexOf(viewCam) : -2;   // 보고 있는 카메라 자신의 빛 번호 (빗금·안개에서 제외)
  pipe.render(camView ? viewCam.view : fpCam, { cctv: camView, hatchOwn: camView ? own : -2, alarm: run.alarm, timeScale: clock.scale });
}
function perfText() {
  return `${fps.toFixed(0)} fps · ${pipe.w}×${pipe.h} (반해상도 ${pipe.hw}×${pipe.hh})\n${pipe.timer.text(fps)}\n`
    + `AO ${pipe.opts.ao ? '켬' : '끔'} [O] · 부피광 ${pipe.opts.volume ? '켬' : '끔'} [V] · 구간 ${pipe.opts.volSteps}`;
}
requestAnimationFrame(frame);

// 자동 시험용 손잡이 (헤드리스 브라우저에서 규칙 확인)
window.__sim = {
  run, player, devices, clock, pipe, keys: player.keys,
  start: () => run.start(),
  setPlayer: (x, z, yaw, pitch = 0) => player.place(x, z, yaw, pitch),
  step: (dt, n = 1) => { for (let i = 0; i < n; i++) lastLights = run.update(dt, fpCam); },
  lights: () => devices.lights(clock.world),
};
