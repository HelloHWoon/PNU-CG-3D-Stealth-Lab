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
import { Bench } from './debug/bench.js';
import { exposure, lightSees, segmentHitsBox } from './stealth/detect.js';
import { loadSettings, saveSettings, applySettings, loadProgress, saveProgress } from './settings.js';
import { Menu } from './ui/menu.js';
import { HackLines } from './hack/coverage.js';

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
pipe.setHackScene(staticMesh, run.targets());   // 해킹 모드: 레벨 테두리 + 대상 강조
const hackLines = new HackLines(); pipe.hackLines = hackLines;   // 해킹 모드: 분석한 카메라의 원뿔 모선, 분석한 드론의 순찰 경로
const hud = new Hud();
let perfOn = false;
const bench = new Bench();
// 성능 표시(F3) 중에만 쓰는 비교 키: 값을 바꿔 가며 GPU 시간을 재기 위함
const CYCLE = { scale: [1, 0.85, 0.7], msaa: [4, 2, 0], volScale: [0.5, 0.25], volSteps: [12, 8, 16] };
const next = (arr, v) => arr[(arr.indexOf(v) + 1) % arr.length];
const settingLabel = () => { const o = pipe.opts; return `3D ${Math.round(o.scale * 100)}% MSAA ${o.msaa} AO ${o.ao ? 'O' : 'X'} 부피광 ${o.volume ? `${o.volScale}×${o.volSteps}` : 'X'}`; };

// ---------------- 입력 ----------------
addEventListener('keydown', (e) => {
  if (['Tab', 'F3', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat || !run.started || menu.visible) return;   // 메뉴가 열려 있으면 게임 키 무시
  if (run.mode === 'dead') { run.skipDeath(); return; }   // 발각 연출 중: 아무 키나 건너뛰기(0.5초 뒤부터)
  if (run.mode === 'over') { if (['Enter', 'Space', 'KeyR'].includes(e.code)) restart(); return; }   // 게임 오버 화면
  if (e.code === 'KeyE') run.interact();
  if (e.code === 'Tab') run.toggleHack();
  if (/^Digit[1-4]$/.test(e.code)) run.applyHackIndex(+e.code.slice(5) - 1);
  if (e.code === 'KeyR') run.reset(true);
  if (e.code === 'F3') perfOn = !perfOn;
  if (!perfOn) return;
  const o = pipe.opts;
  if (e.code === 'KeyO') o.ao = !o.ao;
  if (e.code === 'KeyV') o.volume = !o.volume;
  if (e.code === 'KeyU') { o.scale = next(CYCLE.scale, o.scale); pipe.resize(); }
  if (e.code === 'KeyM') { o.msaa = next(CYCLE.msaa, o.msaa); pipe.resize(); }
  if (e.code === 'KeyJ') { o.volScale = next(CYCLE.volScale, o.volScale); pipe.resize(); }
  if (e.code === 'KeyK') o.volSteps = next(CYCLE.volSteps, o.volSteps);
  if (e.code === 'KeyB') { if (bench.active) bench.active = false; else bench.start(performance.now(), settingLabel()); }
});
const restart = () => { run.restart(); player.lock(); };
document.getElementById('over').addEventListener('click', (e) => { if (e.target.closest('button')) restart(); });
// 화면 클릭: 게임 중 마우스 잠금이 풀려 있으면 다시 잠금 (시작은 메뉴의 버튼으로만)
renderer.domElement.addEventListener('click', () => { if (run.started && !menu.visible && run.mode !== 'over') player.lock(); });

// ---------------- 메뉴·옵션·저장 ----------------
// 새 게임 / 이어하기(저장된 진행) / 옵션. 게임 중 Esc(마우스 잠금 풀림) → 일시 정지 메뉴, 이어하기 = 돌아가기
const settings = loadSettings();
let paused = false, savedDet = -1;
const save = () => { savedDet = run.detections; saveProgress({ room: 0, detections: run.detections }); };   // 지금은 시험실 하나(TEST 01)
const playFrom = (saved) => { run.start(saved); save(); menu.close(); paused = false; player.lock(); };
const menu = new Menu({
  settings,
  onNew: () => playFrom(null),
  onContinue: () => playFrom(loadProgress()),
  onResume: () => { menu.note('마우스를 잠그는 중…'); player.lock(); },   // 실제로 잠기면(pointerlockchange) 메뉴를 닫음
  onSettings: (s) => { saveSettings(s); applySettings(s, { pipe, player, run }); },
});
document.addEventListener('pointerlockchange', () => {
  if (player.locked) { if (paused || menu.visible) { menu.close(); paused = false; } return; }
  // 잠금이 풀림: 게임 중이면 일시 정지 (게임 오버 화면은 일부러 푼 것이라 제외)
  if (run.started && !['over', 'dead'].includes(run.mode)) { paused = true; menu.open({ paused: true }); }
});
document.addEventListener('pointerlockerror', () => { if (menu.visible) menu.note('브라우저가 마우스 잠금을 막았습니다. 1초 뒤 다시 눌러 주세요 (Esc 직후에는 잠시 막힘).'); });
addEventListener('mousedown', (e) => { if (e.button === 0 && run.started && run.mode === 'hack' && player.locked) run.interact(); });   // 해킹 모드: 클릭으로도 적용
addEventListener('wheel', (e) => { if (run.started && run.mode === 'hack' && e.deltaY) run.selectHack(Math.sign(e.deltaY)); }, { passive: true });   // 해킹 창에서 해킹 고르기

// ---------------- 크기·루프 ----------------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h); pipe.resize(w, h);
  for (const c of [fpCam, ...devices.cams.map(c => c.view)]) { c.aspect = w / h; c.updateProjectionMatrix(); }
}
addEventListener('resize', resize); resize();
applySettings(settings, { pipe, player, run });
menu.open({ paused: false, hasSave: !!loadProgress() });
run.reset(true);
// 셰이더 미리 준비: 해킹 모드 패스·합성 분기를 시작 화면에서 한 번 그려 컴파일 (첫 Tab에서 100 ms 멈춤 방지)
pipe.setLights(devices.lights(0));
// 감시 범위 지도: 감시 카메라마다 회전 전체 범위를 위에서 본 텍스처로 한 번 만들어 둠 (해킹 모드에서 분석한 카메라만 표시)
pipe.buildCoverageMap(staticMesh, devices.spotCams.map((c, slot) => ({ slot, pos: c.def.pos, baseDir: c.baseDir, sweep: c.def.sweep || 0, inner: c.def.inner, outer: c.def.outer, range: 26 })));
hackLines.update(devices.lights(0), { cones: [true, true, true], paths: [true, true, true] }, run.colliders());   // 선 셰이더도 미리 컴파일되게
pipe.render(fpCam, { cctv: false, hatchOwn: -2, alarm: 0, timeScale: 1, hack: 0.5, burst: 0, wave: 100, origin: player.pos, covMask: [true, true, true] });   // 감시 범위 패스도
hackLines.update([], { cones: [], paths: [] }, []);
pipe.render(fpCam, { cctv: false, hatchOwn: -2, alarm: 0, timeScale: 1, hack: 0, burst: 0, wave: 0, origin: player.pos, death: { red: 0.5, tear: 0.5, off: 0.2 } });   // 발각 연출 셰이더도

let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 60;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;   // 음수 dt 방지(첫 rAF 시각이 앞설 수 있음)
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  if (!paused) {
    step(dt);
    if (run.started && run.detections !== savedDet) save();   // 발각 횟수가 바뀌면 진행 저장
  }
  bench.frame(now, settingLabel(), pipe.timer.perFrame(fps));
  hud.update(dt, run, lastLights, perfOn ? perfText() : null, fpCam);
  requestAnimationFrame(frame);
}
let lastLights = [];
function step(dt) {
  lastLights = run.update(dt, fpCam);
  robot.update(player, clock.real, run.mode === 'dead' || run.mode === 'over' ? run.death : null);
  // 해킹 모드에서 대상을 보면 빠르게 확대 (시야각 보간 → 투영 행렬 다시 계산). 마우스 감도도 시야각에 맞춰 줄임
  const P = CONFIG.player, wantFov = run.mode === 'hack' && run.target ? P.zoomFov : P.fov;
  if (run.death) { fpCam.fov = run.death.fov; fpCam.updateProjectionMatrix(); }   // 발각 연출이 시야각도 정함
  else if (Math.abs(fpCam.fov - wantFov) > 0.01) {
    fpCam.fov += (wantFov - fpCam.fov) * Math.min(1, dt / P.zoomTime * 2.5);
    fpCam.updateProjectionMatrix();
  }
  player.lookScale = Math.tan(THREE.MathUtils.degToRad(fpCam.fov) / 2) / Math.tan(THREE.MathUtils.degToRad(P.fov) / 2);
  pipe.setLights(lastLights);
  // 해킹 모드: 분석한 장치의 감시 범위·원뿔 윤곽선
  const cov = run.hackMix > 0 ? run.coverageInfo(lastLights) : null;
  if (cov) hackLines.update(lastLights, cov, run.colliders());
  const covMask = cov ? cov.hatch : null;
  pipe.render(fpCam, { covMask, cctv: false, hatchOwn: -2, alarm: run.alarm, timeScale: clock.scale,
    hack: run.hackMix, burst: run.burst, wave: run.wave, origin: player.pos, death: run.death ? run.death.fx : null });
}
function perfText() {
  const o = pipe.opts, now = performance.now();
  return `${fps.toFixed(0)} fps · 화면 ${pipe.screenW}×${pipe.screenH} · 3D ${pipe.w}×${pipe.h} · SSAO ${pipe.hw}×${pipe.hh} · 부피광 ${pipe.vw}×${pipe.vh}\n${pipe.timer.text(fps)}\n`
    + `[U] 3D 해상도 ${Math.round(o.scale * 100)}% · [M] MSAA ${o.msaa} · [O] AO ${o.ao ? '켬' : '끔'} · [V] 부피광 ${o.volume ? '켬' : '끔'} · [J] 부피광 해상도 ${o.volScale} · [K] 원뿔당 표본 ${o.volSteps}\n${bench.text(now)}`;
}
requestAnimationFrame(frame);

// 자동 시험용 손잡이 (헤드리스 브라우저에서 규칙 확인)
window.__sim = {
  run, player, devices, clock, pipe, keys: player.keys,
  start: () => { run.start(); menu.close(); },
  toggleHack: () => run.toggleHack(),
  setPlayer: (x, z, yaw, pitch = 0) => player.place(x, z, yaw, pitch),
  step: (dt, n = 1) => { for (let i = 0; i < n; i++) lastLights = run.update(dt, fpCam); },
  lights: () => devices.lights(clock.world),
  expo: (L) => exposure(L, player.pos, run.colliders(), player.sampleHeights()).amount,
  blocked: (from, x, z) => run.colliders().some(b => segmentHitsBox(from, new THREE.Vector3(x, 0.03, z), b)),
  sees: (L, x, z) => lightSees(L, new THREE.Vector3(x, 0.03, z), run.colliders()),   // 바닥 점 하나를 빛이 보는가 (감시 범위 표시 ↔ 판정 일치 시험)
};
