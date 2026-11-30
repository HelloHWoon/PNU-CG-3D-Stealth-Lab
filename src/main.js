// [MINE] 진입점: 렌더러·장면·파이프라인을 만들고, 입력을 규칙(game/test.js)에 넘기고, 매 프레임 갱신 → 렌더 → HUD.
// 화면 상태(screen): 'loading' 스테이지 로딩 화면 / 'menu' 메인 메뉴(뒤에서 메뉴 방 연출) / 'game' 플레이 (11/27)
//  스테이지 = 방 하나: 바꿀 때 이전 방의 메시·장치·문을 장면에서 빼고 해제 → 새 방을 만들고 → 해킹 모드 장면·감시 범위 지도를 다시 만듦
//  스테이지 목록은 level/stages.js: 새 게임 = 캠페인 첫 스테이지(통과하면 다음), 실험실 = 메인 메뉴 → 실험실 → 방 고르기(진행 저장과 따로)
import '@fontsource/orbit';   // 글꼴 Orbit (JAMO, OFL 1.1) — 11/27 본인 선택. 유니코드 구간별 woff2로 나뉘어 화면에 쓰인 글자 구간만 내려받음
import './style.css';
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Clock } from './time.js';
import { Pipeline, LAYER } from './render/pipeline.js';
import { CAMPAIGN, LAB, MENU_ROOM, findStage, isLab, nextStage } from './level/stages.js';
import { buildRoom, withMat, boxGeometry } from './level/build.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { keypadScreenBoxes } from './level/kit.js';
import { Doors } from './level/doors.js';
import { terminalTargets } from './level/terminals.js';
import { makeSmoke } from './render/smoke.js';
import { Elevator } from './level/elevator.js';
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
import { MenuCinematic } from './menu/cinematic.js';
import { Loading } from './ui/loading.js';
import { StageIntro } from './game/intro.js';
import { Sound } from './audio/sound.js';
import { Radio } from './dialogue/radio.js';
import { Director } from './dialogue/director.js';
import { isKey } from './input/keymap.js';
import { L, tr, onLang } from './i18n.js';
import { MAT } from './render/mat.js';
import { photoWarning } from './ui/photoWarn.js';
import { makeParams } from './lab/params.js';
import { Principles } from './lab/principles.js';
import { LabUI } from './lab/labUi.js';
const MAT_INK = MAT.BLACK;   // 화이트보드 숫자 (검은 마커)

// ---------------- 렌더러·장면 ----------------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(CONFIG.render.pixelRatio);
renderer.autoClear = false;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const pipe = new Pipeline(renderer, scene);
/** 메시 만들기: 모든 메시가 장면 재질 하나를 공유하고, 재질 차이는 정점 속성 aMat */
const mk = (geo, mat, layer = LAYER.WORLD) => { const m = new THREE.Mesh(withMat(geo, mat), pipe.worldMat); m.layers.set(layer); return m; };

// ---------------- 스테이지(방) ----------------
let room, staticMesh, devices, doors, elevator, terms = [], stageDef = null;
let itemMeshes = [], board = null, boardCode = null, keyHL = [], kpScreens = [];   // keyHL = 키패드 버튼 강조 테두리, kpScreens = 키패드 화면 글자 (11/30)   // 3스테이지 (11/29): 집는 물건(카드키) 메시 · 화이트보드 숫자 메시
/**
 * 화이트보드 비밀번호 (11/29): 7분절 숫자를 검은 막대 상자로 (모든 메시가 같은 장면 셰이더 — 빛·외곽선·해킹 모드 테두리가 그대로).
 * 매번 무작위라 방 메시에 굽지 않고 따로 만들어 바꿔 끼움. wb = { x, y, z } 판 앞면 가운데, 숫자는 +z를 봄(판이 남쪽을 보는 북쪽 벽 안쪽 면)
 */
const SEG = { a: [0, 1, 1], b: [1, 0.5, 0], c: [1, -0.5, 0], d: [0, -1, 1], e: [-1, -0.5, 0], f: [-1, 0.5, 0], g: [0, 0, 1] };   // [x, y, 가로?] (반폭·반높이 단위)
const DIGIT = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
function makeBoardDigits(code, wb) {
  const g = new THREE.Group(), W = 0.13, H = 0.23, T = 0.04, gap = 0.36;
  [...code].forEach((ch, i) => {
    const cx = wb.x + (i - 1.5) * gap;
    for (const sg of DIGIT[+ch]) {
      const [sx, sy, horiz] = SEG[sg];
      const m = mk(new THREE.BoxGeometry(horiz ? W * 2 : T, horiz ? T : H, 0.012), MAT_INK);
      m.position.set(cx + sx * W, wb.y + sy * H, wb.z + 0.03); g.add(m);
    }
  });
  return g;
}
/** 상자 경계를 가진 메시 (문 판: 해킹 모드에서 테두리가 그려짐) */
const mkBox = (b) => new THREE.Mesh(boxGeometry(b), pipe.worldMat);
/** 방 데이터 → 장면에 메시·장치·문. 이전 방은 장면에서 빼고 지오메트리 해제 (재질은 공유라 그대로) */
function buildStage(def) {
  if (staticMesh) {
    scene.remove(staticMesh); staticMesh.geometry.dispose();
    devices.dispose(scene); doors.dispose(scene); elevator.dispose(scene);
    for (const t of terms) { t.path.geometry.dispose(); t.group.traverse(m => m.geometry?.dispose()); }
    for (const m of itemMeshes) { scene.remove(m); m.geometry.dispose(); }
    if (board) { scene.remove(board); board.traverse(m => m.geometry?.dispose()); board = null; boardCode = null; }
    for (const m of [...keyHL, ...kpScreens]) { scene.remove(m); m.geometry.dispose(); }
  }
  stageDef = def;
  room = buildRoom(def);
  staticMesh = new THREE.Mesh(room.geometry, pipe.worldMat);
  scene.add(staticMesh);
  devices = new Devices(scene, room, mk);
  doors = new Doors(scene, room, mk, mkBox);
  elevator = new Elevator(scene, room, mk);   // 출구 엘리베이터 칸 (없는 방이면 빈 것)
  terms = terminalTargets(room, doors, mk, pipe.ribbonMat);   // 단말기 스캔 대상 + 연결 경로 (장면에는 넣지 않고 해킹 패스에서만 그림)
  // 에어 샤워 소독 연기 (3스테이지, render/smoke.js) — 노즐이 있는 방에서만
  const AL = room.zones?.airlock;
  pipe.setSmoke(AL?.nozzles ? makeSmoke(AL.nozzles, new THREE.Box3(new THREE.Vector3(...AL.smoke.min), new THREE.Vector3(...AL.smoke.max))) : null);
  // 집는 물건: 카드키 = 청록 발광 얇은 판 (조작할 수 있는 것 = 청록, 세계 색 규칙) — 주우면 숨김
  itemMeshes = room.items.map(it => { const m = mk(new THREE.BoxGeometry(0.13, 0.012, 0.085), MAT.CYAN); m.position.copy(it.pos); m.rotation.y = 0.4; m.userData.item = it.id; scene.add(m); return m; });
  keyHL = room.terminals.filter(T => T.keys).map(T => { const m = new THREE.Mesh(keyFrameGeometry(T), pipe.worldMat); m.visible = false; m.userData.term = T; scene.add(m); return m; });
  kpScreens = room.terminals.filter(T => T.panel).map(T => { const m = new THREE.Mesh(kpScreenGeometry(T, '____'), pipe.worldMat); m.userData = { term: T, text: '____' }; scene.add(m); return m; });
  for (const t of devices.targets()) { t.sel = false; t.avail = 1; }
}
/** 키패드 화면 글자 → 메시 하나 (외곽선 없는 청록 막대) */
const kpScreenGeometry = (T, text) => mergeGeometries(keypadScreenBoxes(T.panel, text).map(b => boxGeometry(b, false)));
/** 키패드 버튼 강조 테두리 (11/30): 버튼 둘레 청록 막대 4개를 한 메시로 — 조준한 버튼 자리로 옮겨 그림 (그리기 호출 1번, 키패드를 연 동안만) */
function keyFrameGeometry(T) {
  const ax = Math.abs(T.face.x) > 0.5, [hx, hy, hz] = T.keyHalf, KU = ax ? hz : hx, KV = hy, D = 0.0115, t = 0.003;
  const b = (u, v, hu, hv) => boxGeometry([ax ? [0, v, u] : [u, v, 0], ax ? [D, hv, hu] : [hu, hv, D], MAT.CYAN], false);
  return mergeGeometries([b(0, KV + t, KU + 2 * t, t), b(0, -KV - t, KU + 2 * t, t), b(KU + t, 0, t, KV + 2 * t), b(-KU - t, 0, t, KV + 2 * t)]);
}
buildStage(MENU_ROOM);

// ---------------- 플레이어 ----------------
const fpCam = new THREE.PerspectiveCamera(CONFIG.player.fov, 1, 0.05, 60);
fpCam.layers.enable(LAYER.HAND);
scene.add(fpCam);
const clock = new Clock();
let run;   // Player가 충돌 목록을 run에서 받으므로 아래에서 연결
const player = new Player(fpCam, renderer.domElement, () => run.colliders());
const robot = makeRobot(scene, fpCam, mk);
run = new TestRun({ room, devices, doors, player, clock, scene, staticMesh });
const hackLines = new HackLines(); pipe.hackLines = hackLines;   // 해킹 모드: 분석한 카메라의 원뿔 모선, 분석한 드론의 순찰 경로
const hud = new Hud();
const sound = new Sound();   // 효과음 (11/27): 규칙의 소리 신호(run.sfx)·노출 게이지·걸음을 소리로
const loading = new Loading();
// 연구원 대사 (11/29, 설계 기록 193번): 무전 자막·음성(radio) + 언제 무슨 대사인지(director). 빈 공간 튜토리얼이 끝나면 맵 생성 연출
const radio = new Radio(sound);
const director = new Director(radio, { onTutEnd: endTutorial });
// 메뉴 연출용 카메라: 손 장치(HAND)·로봇 몸(BODY) 레이어를 켜지 않음
const menuCam = new THREE.PerspectiveCamera(55, 1, 0.05, 60);
const cine = new MenuCinematic(menuCam);
let screen = 'loading';
const intro = new StageIntro();   // 시험실 생성 연출 (시작 2초 / 재시작 0.9초)
// 개발 도구 (11/30 본인 '배포판 정리'): 주소에 ?dev가 있을 때만 — F3 성능 표시·비교 키, 실험실 목록에 캠페인 스테이지.
// 제출물은 소스라 채점도 npm run dev로 띄우므로 개발 서버 여부(import.meta.env.DEV)가 아니라 주소로 나눔. 기본 주소 = 일반 플레이(배포판)
const DEV = new URLSearchParams(location.search).has('dev');
let perfOn = false;
const bench = new Bench();
// 실험실 (11/30): 원리 노트(교탁) · 조정 콘솔(조작 기계) — 다가가서 E. 수치 목록·원리 표시·두 화면 (lab/)
const labParams = makeParams({ pipe, run, devices: () => devices });
const principles = new Principles(pipe, renderer);
const labUi = new LabUI({ run, params: labParams, principles, bench, settingLabel: () => settingLabel(), fps: () => fps, gpu: () => (pipe.timer.ext ? pipe.timer.perFrame(fps) : null),
  getView: () => devices.cams.find(c => c.def.kind === 'view'),
  // 닫은 뒤 마우스 다시 잠금. Esc로 닫았으면 잠그지 않음 (11/30 본인 보고: Esc → 창이 닫히고 곧바로 일시 정지 창이 뜸 — 원인: 닫으며 다시 잠근 직후
  //  브라우저의 Esc 기본 동작(잠금 풀기)이 이어서 실행돼 '잠금 풀림 = 일시 정지'가 됨). 대신 세상을 멈추고 '화면을 클릭하면 계속' → 클릭하면 잠기며 이어 감
  onClose: (how) => { if (screen !== 'game' || !run.started || !['fp', 'hack'].includes(run.mode)) return; if (how === 'esc') paused = true; else player.lock(); } });
// 성능 표시(F3) 중에만 쓰는 비교 키: 값을 바꿔 가며 GPU 시간을 재기 위함
const CYCLE = { scale: [1, 0.85, 0.7], msaa: [4, 2, 0], volScale: [0.5, 0.25], volSteps: [12, 8, 16] };
const next = (arr, v) => arr[(arr.indexOf(v) + 1) % arr.length];
const settingLabel = () => { const o = pipe.opts; return `3D ${Math.round(o.scale * 100)}% MSAA ${o.msaa} AO ${o.ao ? 'O' : 'X'} 부피광 ${o.volume ? `${o.volScale}×${o.volSteps}` : 'X'} 깊이선행 ${o.zpre ? 'O' : 'X'} 빛컬링 ${o.lightCull ? 'O' : 'X'}`; };

// ---------------- 입력 ----------------
addEventListener('keydown', (e) => {
  if (['Tab', 'Space'].includes(e.code) || (DEV && e.code === 'F3') || isKey(e.code, 'hack') || isKey(e.code, 'jump')) e.preventDefault();
  if (menu.capturing) return;   // 옵션의 조작 설정에서 새 키를 받는 중
  if (labUi.isOpen) { if (e.code === 'Escape' || isKey(e.code, 'interact') || isKey(e.code, 'hack')) labUi.close(e.code === 'Escape' ? 'esc' : ''); return; }   // 실험실 화면(원리 노트·조정 콘솔)이 열린 동안
  // Esc (11/30 본인 요청): 옵션(일시 정지에서 연 것) → 일시 정지 창으로 / 일시 정지 창 → 닫고 이어 가기 / '클릭하면 계속' 대기 중 → 일시 정지 창
  //  일시 정지 창을 닫을 때 마우스를 바로 다시 잠가 보고, 브라우저가 막으면(Esc 직후에는 잠시 막힘) 세상을 멈춘 채 '화면을 클릭하면 계속'
  if (e.code === 'Escape' && !e.repeat && screen === 'game' && run.started) {
    if (!menu.opts.hidden && menu.from === 'pause') { menu.showMain(); return; }
    if (paused && !menu.pause.hidden) { menu.close(); player.lock(); return; }
    if (paused && !menu.visible) { openPause(); return; }
  }
  if (e.repeat || screen !== 'game' || !run.started || menu.visible || paused) return;   // 메뉴·로딩·일시 정지 중에는 게임 키 무시
  if (run.tut && isKey(e.code, 'jump')) { director.skipTut(run); return; }   // 건너뛰기 = 점프 키   // 빈 공간 튜토리얼 건너뛰기 (시작 0.5초 뒤부터)
  // 연출 중에는 모든 게임 키 무시 — 건너뛰기 없음 (11/28 본인 요청: 이동·앉기·점프 등 아무 키나 누르면 연출이 건너뛰어지던 것)
  //  (전에는 생성·재시작 연출, 발각 연출이 0.5초 뒤부터, 엘리베이터 연출은 바로 아무 키로 건너뛰기였음: intro.skip / run.skipDeath / run.skipElevator는 남겨 둠)
  if (intro.active) return;               // 시작·재시작 생성 연출
  if (run.mode === 'dead') return;        // 발각 연출 (끝나면 게임 오버 화면)
  if (run.mode === 'over') { if (['Enter', 'Space', 'KeyR'].includes(e.code) && hud.actionsReady()) restart(); return; }   // 게임 오버 화면 (버튼이 나타난 뒤부터 — 11/30)
  if (run.mode === 'clear' && run.elev && !run.elev.done) return;   // 엘리베이터 연출 중 (끝나면 통과 화면 — 그때부터 Enter·R)
  if (run.mode === 'clear' && !hud.actionsReady()) return;   // 결과 보고서 버튼이 나타나기 전 (11/30)
  if (run.mode === 'clear') {   // 시험 통과: Enter = 다음 시험실(없으면 메인 화면), R = 같은 시험실 다시
    if (e.code === 'Enter') afterClear();
    if (e.code === 'KeyR') retryClear();
    return;
  }
  // 키패드 (11/30 '바로 누르기'): 1인칭으로 범위 안 키패드를 조준하고 있으면 숫자·Backspace도 입력 (클릭이 기본, 열기·닫기 없음)
  if (run.keypad && run.mode === 'fp' && run.target?.term === run.keypad.term) {
    const dg = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (dg) { run.keypadKey(dg[1]); return; }
    if (e.code === 'Backspace') { e.preventDefault(); run.keypadBack(); return; }
  }
  if (isKey(e.code, 'interact')) run.interact();
  if (isKey(e.code, 'hack')) run.toggleHack();
  if (/^Digit[1-4]$/.test(e.code)) run.applyHackIndex(+e.code.slice(5) - 1);
  if (e.code === 'KeyR' && run.lab) run.reset(true);   // 실험실에서만: 연출 없이 바로 처음부터 (캠페인에서는 일시 정지 → 재시작)
  if (DEV && e.code === 'F3') perfOn = !perfOn;
  if (!perfOn) return;
  const o = pipe.opts;
  if (e.code === 'KeyO') o.ao = !o.ao;
  if (e.code === 'KeyV') o.volume = !o.volume;
  if (e.code === 'KeyU') { o.scale = next(CYCLE.scale, o.scale); pipe.resize(); }
  if (e.code === 'KeyM') { o.msaa = next(CYCLE.msaa, o.msaa); pipe.resize(); }
  if (e.code === 'KeyJ') { o.volScale = next(CYCLE.volScale, o.volScale); pipe.resize(); }
  if (e.code === 'KeyK') o.volSteps = next(CYCLE.volSteps, o.volSteps);
  if (e.code === 'KeyZ') o.zpre = !o.zpre;   // 깊이 사전 패스 켬/끔 비교 (11/29)
  if (e.code === 'KeyL') o.lightCull = !o.lightCull;   // 빛 컬링 켬/끔 비교 (11/29)
  if (e.code === 'KeyB') { if (bench.active) bench.active = false; else bench.start(performance.now(), settingLabel()); }
});
// 재시작(발각 후): 플레이어는 바로 처음 자리, 장치는 사라졌다가 처음 자리에 다시 생성 (생성 연출 재시작판)
const restart = () => { if (run.mode !== 'over') return; beginRestartIntro(true, () => run.restart(true)); director.onRestart(run, !run.lab && CAMPAIGN.includes(stageDef)); player.lock(); };
// 게임 오버 화면의 재시작 / 통과 화면의 '다음 시험실(메인 화면으로)'·'다시 하기' 버튼
const retryClear = () => { beginRestartIntro(false, () => run.restartStage(true, true)); player.lock(); };   // 통과 뒤 다시: 체크포인트가 아니라 처음부터
// 결과 보고서 버튼 (11/29): 다음 시험실 / 다시 하기 ('기록 저장'은 보고서가 직접)
document.getElementById('report').addEventListener('click', (e) => {
  const act = e.target.closest('button')?.dataset.act;
  if (act === 'next' && run.mode === 'clear') afterClear();
  if (act === 'retry' && run.mode === 'clear') retryClear();
});
document.getElementById('over').addEventListener('click', (e) => {
  const act = e.target.closest('button')?.dataset.act;
  if (act === 'restart') restart();
  if (act === 'main' && run.mode === 'over') goMain();   // 게임 오버 → 메인 메뉴 (11/30 본인 요청)
  if (act === 'next' && run.mode === 'clear') afterClear();
  if (act === 'retry' && run.mode === 'clear') retryClear();
});
// 화면 클릭: 게임 중 마우스 잠금이 풀려 있으면 다시 잠금 (시작은 메뉴의 버튼으로만)
//  1인칭·해킹 모드에서만 (11/28 버그: 통과 화면에서 버튼 말고 배경을 클릭하면 'over'만 빼던 조건에 걸려 잠기면서 마우스가 사라졌음)
renderer.domElement.addEventListener('click', () => { if (labUi.isOpen) { if (labUi.kind === 'console') labUi.close(); return; } if (screen === 'game' && run.started && !menu.visible && (run.mode === 'fp' || run.mode === 'hack')) player.lock(); });
// 버튼 클릭 소리: 메인 메뉴·실험실·일시 정지·옵션 창, 게임 오버·통과 화면 버튼 (11/27 본인 요청, sfx/ui_click.ogg)
document.addEventListener('click', (e) => { if (e.target.closest('.menu button, #over button, #report button, #report a')) sound.play('click'); });
// 버튼에 마우스를 올리는 소리 (11/27 본인 요청, sfx/ui_hover.ogg): 버튼에 들어올 때 한 번(버튼 안 글자 사이를 움직일 때는 안 남), 누를 수 없는 버튼은 없음, 40 ms 안에 겹치지 않게
let lastHover = 0;
document.addEventListener('mouseover', (e) => {
  const b = e.target.closest('.menu button, #over button, #report button, #report a');
  if (!b || b.disabled || b.contains(e.relatedTarget)) return;
  const now = performance.now(); if (now - lastHover < 40) return;
  lastHover = now; sound.play('hover');
});

// ---------------- 메뉴·옵션·저장 ----------------
// 새 게임 / 이어하기(저장된 진행) / 옵션. 게임 중 Esc(마우스 잠금 풀림) → 일시 정지 메뉴, 이어하기 = 돌아가기
const settings = loadSettings();
let paused = false, savedDet = -1;
/** 진행 저장(이어하기): 캠페인 스테이지 id + 발각 횟수. 실험실은 저장하지 않음 */
const save = () => { savedDet = run.detections; if (!run.lab && run.started) saveProgress({ stage: stageDef.id, detections: run.detections }); };
/**
 * 스테이지 시작 (새 게임·이어하기·실험실·다음 시험실): 마우스 잠금을 먼저 요청(버튼 클릭 = 사용자 동작이 있을 때만 허용됨)
 * → 로딩 화면 → 스테이지 → 시작. saved = 이어받을 진행({ detections }), lab = 실험실에서 연 방
 */
async function playStage(def, { saved = null, lab = false, tutorial = false, session = undefined } = {}) {   // session = 결과 보고서 캠페인 기록 배열(새 게임·이어하기에서 새로, 다음 시험실은 이어 감, 실험실은 null)
  if (screen === 'loading') return;
  player.lock(); menu.close(); paused = false;
  director.resetStage(); hud.report.hide();   // 11/29 버그: 보고서 → 다음 시험실에서 보고서가 남아 있었음
  await loadStage(def);
  run.lab = lab;
  if (lab) labParams.snapshot();   // 실험실: 지금 값(옵션 그래픽 품질 등)을 기억 → 나가면 되돌림 (lab/params.js)
  run.after = lab ? '실험실로' : nextStage(def) ? '다음 시험실' : '메인 화면으로';
  run.afterLabel = lab ? L('실험실로', 'Back to lab') : nextStage(def) ? L('다음 시험실', 'Next test') : L('메인 화면으로', 'Main menu');   // 결과 보고서 버튼
  run.final = !lab && !nextStage(def);   // 캠페인 마지막 → 결과 보고서에 스테이지별 요약
  if (session !== undefined) run.session = session;   // 통과 화면의 [Enter] 안내
  run.start(saved); save();
  if (tutorial && room.tutorial) startTutorial();   // 새 게임 1스테이지: 빈 공간 튜토리얼부터 (끝나면 endTutorial → 맵 생성)
  else beginBuildIntro();
  robot.body.visible = true;
  document.body.classList.remove('inmenu');
  screen = 'game';
  // 로딩 중에 Esc 등으로 잠금이 풀렸거나 브라우저가 막았으면: 일시 정지 메뉴에서 '이어하기'로 시작
  if (!player.locked) openPause(L('재개를 누르면 시작합니다', 'Press Resume to start'));
}
/** 시험 통과 뒤 Enter: 캠페인이면 다음 스테이지(발각 횟수 이어 감), 마지막이거나 실험실이면 메인 메뉴(실험실은 실험실 목록) */
async function afterClear() {
  const nx = run.lab ? null : nextStage(stageDef);
  if (nx) { await playStage(nx, { saved: { detections: run.detections } }); return; }   // run.session은 그대로 이어 감
  const lab = run.lab;
  paused = false; await enterMainMenu();
  if (lab && menu.labs.length > 1) menu.showLab();
}
/** 이어하기: 저장된 스테이지 id가 캠페인에 없으면(지운 스테이지·옛 저장) 첫 스테이지부터 */
function continueGame() {
  const p = loadProgress(), def = findStage(p?.stage);
  playStage(def && !isLab(def) ? def : CAMPAIGN[0], { saved: p, session: [] });
}
// 개발 도구(?dev)에서만: 실험실 창에 캠페인 스테이지도 넣어 바로 고를 수 있게 (11/29 본인 요청, 11/30 조건을 주소 ?dev로)
const DEV_STAGES = DEV ? CAMPAIGN : [];
const menu = new Menu({
  settings, labs: [...LAB, ...DEV_STAGES],
  onNew: () => playStage(CAMPAIGN[0], { tutorial: true, session: [] }),
  onContinue: continueGame,
  onLab: (def) => playStage(def, { lab: isLab(def), session: isLab(def) ? null : [] }),   // 개발 모드로 고른 캠페인 스테이지는 캠페인처럼(통과하면 다음 스테이지)
  onResume: () => { menu.note(L('마우스를 잠그는 중…', 'Locking the mouse…')); player.lock(); },   // 실제로 잠기면(pointerlockchange) 메뉴를 닫음
  // 재시작: 같은 시험실을 처음부터 → 마우스를 다시 잠그면 일시 정지가 풀림
  onRestart: () => { beginRestartIntro(false, () => run.restartStage(true)); director.onRestart(run, !run.lab && CAMPAIGN.includes(stageDef)); menu.note(L('재시작 — 마우스를 잠그는 중…', 'Restarting — locking the mouse…')); player.lock(); },
  // 메인 화면으로: 진행 저장(이어하기용) → 로딩 → 메뉴 방 연출
  onMain: () => goMain(),
  onSettings: (s) => { saveSettings(s); applySettings(s, { pipe, player, run, sound }); },
});
document.addEventListener('pointerlockchange', () => {
  if (screen !== 'game') return;   // 로딩·메인 메뉴에서는 잠금 변화로 메뉴를 여닫지 않음 (시작 직후 처리는 playStage)
  if (player.locked) { if (paused || menu.visible) { menu.close(); paused = false; } return; }
  if (labUi.isOpen) return;   // 실험실 화면을 열며 일부러 푼 잠금
  // 잠금이 풀림: 게임 중이면 일시 정지. 게임 오버·통과 화면은 일부러 푼 것이라 제외
  //  (11/27 버그: 통과 화면에서 Alt+Tab → 일시 정지 창이 어두운 막 뒤에 열려 보이지 않고, 메뉴가 열려 있어 Enter·R이 무시됨)
  if (run.started && !['over', 'dead', 'clear'].includes(run.mode)) openPause();
});
document.addEventListener('pointerlockerror', () => { if (menu.visible) menu.note(L('브라우저가 마우스 잠금을 막았습니다. 1초 뒤 다시 눌러 주세요 (Esc 직후에는 잠시 막힘).', 'The browser blocked mouse lock. Try again in a second (it is blocked briefly after Esc).')); });
addEventListener('mousedown', (e) => { if (e.button === 0 && screen === 'game' && run.started && run.mode === 'hack' && player.locked) run.interact(); });   // 해킹 모드: 클릭으로도 적용
addEventListener('mousedown', (e) => { if (e.button === 0 && screen === 'game' && run.started && run.mode === 'fp' && run.keypad && player.locked && !paused) run.keypadPress(); });   // 키패드 (11/30): 범위 안에서 조준한 버튼을 클릭으로 바로
addEventListener('wheel', (e) => { if (screen === 'game' && run.started && run.mode === 'hack' && e.deltaY) run.selectHack(Math.sign(e.deltaY)); }, { passive: true });   // 해킹 창에서 해킹 고르기

// ---------------- 크기·루프 ----------------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h); pipe.resize(w, h);
  for (const c of [fpCam, menuCam, ...devices.cams.map(c => c.view)]) { c.aspect = w / h; c.updateProjectionMatrix(); }
}
addEventListener('resize', resize); resize();
applySettings(settings, { pipe, player, run, sound });
menu.renderOptions();
onLang(() => menu.renderOptions());   // 언어를 바꾸면 메뉴 글자도

// ---------------- 스테이지 로딩 ----------------
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
/**
 * 로딩 화면을 띄우고 방을 바꿈. 무거운 일(방 메시 합치기, 감시 범위 지도 25방향 × 카메라 수)을 단계로 나눠
 * 사이사이 한 프레임씩 양보 → 진행 줄이 실제로 움직임. 너무 빨리 끝나도 minTime 동안은 보여 줌(화면이 번쩍 바뀌지 않게)
 * extra: 로딩 화면을 내리기 전에 할 일 (첫 실행의 셰이더 미리 컴파일)
 */
async function loadStage(def, { minTime = 0.9, extra = null } = {}) {
  const t0 = performance.now();
  labUi.leave();   // 실험실에서 바꾼 값 되돌림 · 원리 표시 끔 (실험실을 다시 불러와도 처음 값으로)
  screen = 'loading'; loading.show(); loading.set(0.04, true);
  await nextFrame(); await nextFrame();
  buildStage(def); loading.set(0.35); await nextFrame();
  run.setStage({ room, devices, doors, staticMesh, terms, elevator });
  zoneScene();   // 해킹 모드 장면 + 감시 범위 지도 (지금 구역의 장치만)
  pipe.setBuildDevices([...devices.cams.filter(c => !c.def.tutOnly).map(c => c.g), ...devices.drones.map(d => d.g), ...doors.meshes(), ...elevator.meshes()]);   // 생성 연출에서 '장치'로 다룰 메시 (문 포함)
  pipe.setLights(devices.lights(0));
  resize();
  loading.set(0.8); await nextFrame();
  if (extra) { extra(); loading.set(0.9); await nextFrame(); }
  while (performance.now() - t0 < minTime * 1000) { loading.set(0.9 + 0.1 * (performance.now() - t0) / (minTime * 1000)); await nextFrame(); }
  loading.set(1); await nextFrame(); await nextFrame();
  loading.hide();
}
/**
 * 해킹 모드 장면(테두리·대상 강조)과 감시 범위 지도를 지금 구역의 장치로 만듦 — 스테이지를 불러올 때, 구역이 바뀔 때(3스테이지 에어 샤워)
 * 감시 범위 지도: 감시 카메라마다 회전 전체 범위를 위에서 본 텍스처로 한 번 만들어 둠 (해킹 모드에서 분석한 카메라만 표시).
 *  지도 슬롯 = devices.lights() 순서(지금 구역의 카메라) → 구역마다 5개 이하
 */
let sceneZone;
function zoneScene() {
  pipe.setHackScene(staticMesh, [...devices.targets(), ...run.zoneTerms()], doors.meshes().filter(m => m.geometry.attributes.aBMax.array.some(v => v !== 0)));   // 해킹 모드: 레벨·닫힌 문 판 테두리 + 대상 강조
  pipe.buildCoverageMap(staticMesh, devices.activeSpotCams().map((c, slot) => ({ slot, pos: c.def.pos, baseDir: c.baseDir, sweep: c.def.sweep || 0, inner: c.def.inner, outer: c.def.outer, range: c.def.range ?? 26 })),
    { maxY: room.ceiling - 0.05 });   // 천장 높이 아래의 위를 보는 면만 (방마다 천장 높이가 다름)
  sceneZone = run.zone;
}
/** 셰이더 미리 준비: 해킹 모드 패스·감시 범위·선·발각 합성 분기를 한 번씩 그려 컴파일 (첫 Tab에서 100 ms 멈춤 방지) */
function warmShaders() {
  hackLines.update(devices.lights(0), { cones: [true, true, true, true, true], paths: [true, true, true, true, true] }, run.lightColliders());   // 선 셰이더도 미리 컴파일되게
  for (const t of terms) t.dev.analyzed = true;   // 단말기 연결 경로 셰이더도
  pipe.render(fpCam, { cctv: false, hatchOwn: -2, alarm: 0, timeScale: 1, hack: 0.5, burst: 0, wave: 100, origin: player.pos, covMask: [true, true, true, true, true] });   // 감시 범위 패스도
  pipe.render(fpCam, { cctv: false, hatchOwn: -2, alarm: 0, timeScale: 1, hack: 1, burst: 0, wave: 100, origin: player.pos, covMask: [true, true, true, true, true] });   // 해킹 화면이 다 덮였을 때의 싼 장면 셰이더도
  for (const t of terms) t.dev.analyzed = false;
  hackLines.update([], { cones: [], paths: [] }, []);
  pipe.render(fpCam, { cctv: false, hatchOwn: -2, alarm: 0, timeScale: 1, hack: 0, burst: 0, wave: 0, origin: player.pos, death: { red: 0.5, tear: 0.5, off: 0.2 } });   // 발각 연출 셰이더도
  pipe.render(menuCam, { cctv: true, hatchOwn: 0, alarm: 0, timeScale: 1, hack: 0, burst: 0, wave: 0, origin: menuCam.position });   // 감시 카메라 시점(메뉴 컷 2)도
  pipe.render(fpCam, { cctv: false, hatchOwn: -2, alarm: 0, timeScale: 1, hack: 0.5, burst: 0, wave: 5, origin: player.pos, noTargets: true, build: { r: 3, o: player.pos, dir: buildDir, dev: 0.5 } });   // 생성 연출 판들도
  pipe.render(fpCam, { cctv: false, hatchOwn: -2, alarm: 0, timeScale: 1, hack: 0, burst: 0, wave: 0, origin: player.pos, glitch: 0.5, build: { r: 3, o: player.pos, dir: buildDir, dev: 0.5 } });   // 생성 연출 일반 화면 지직거림 판 + 입자·격자
}
/** 메인 메뉴: 메뉴 방 연출 + 왼쪽 빨간 글자 메뉴. 메뉴 방 장치는 '분석됨'으로 둬 해킹 화면에 감시 범위·순찰 경로가 보이게 */
/** 메인 화면으로: 진행 저장(이어하기용) → 로딩 → 메뉴 방 연출 (일시 정지 창·게임 오버 화면) */
async function goMain() { if (screen !== 'game') return; save(); paused = false; menu.close(); const lab = run.lab; await enterMainMenu(); if (lab && menu.labs.length > 1) menu.showLab(); }
/** 일시 정지 창 (세상 멈춤). 제목 옆에 시험실 이름 · 발각 횟수 */
function openPause(note = '') {
  paused = true;
  menu.openPause({ sub: `${run.lab ? L('실험실 · ', 'Lab · ') : ''}${room.id} ${tr(room.title ?? '')} · ${L(`발각 ${run.detections}회`, `${run.detections} detections`)}`, goal: room.goal ?? '', note });
}
async function enterMainMenu({ warm = false } = {}) {
  document.exitPointerLock?.();   // 11/27 버그: 통과 화면 → Enter → 메인 화면에서 마우스가 잠긴 채로 남아 커서가 안 보였음
  director.resetStage(); hud.report.hide();
  await loadStage(MENU_ROOM, { minTime: warm ? 1.2 : 0.9, extra: warm ? warmShaders : null });
  run.started = false; run.lab = false; run.reset(true);
  document.body.classList.remove('hack', 'dead', 'dead-late');   // 게임 중(해킹 모드 등)에 나왔을 때 남은 화면 상태 정리
  for (const t of devices.targets()) t.dev.analyzed = true;
  robot.body.visible = false;   // 감시 카메라 시점(컷 2)에 로봇 몸이 보이지 않게
  cine.reset(0);
  document.body.classList.add('inmenu');
  screen = 'menu';
  menu.open({ hasSave: !!loadProgress() });
}
// 처음 실행이면 광과민성 경고 (11/30) — 메인 화면이 뜬 뒤 그 위에
enterMainMenu({ warm: true }).then(() => photoWarning((protect) => { if (protect) { settings.safeFlash = true; saveSettings(settings); applySettings(settings, { pipe, player, run, sound }); menu.renderOptions(); } }));

let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 60;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;   // 음수 dt 방지(첫 rAF 시각이 앞설 수 있음)
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  if (screen === 'menu') stepMenu(dt);
  else if (screen === 'game' && !paused && !labUi.frozen) {
    step(dt);
    if (run.started && run.detections !== savedDet) save();   // 발각 횟수가 바뀌면 진행 저장
  } else if (screen === 'game') {   // 일시 정지 또는 원리 노트를 펼침
    // 일시 정지: 세상은 멈춘 채 마지막 장면을 다시 그림 (11/29 버그: Alt+Tab·창 크기 변경 뒤 일시 정지 화면 뒤가 하얗게 변함)
    //  원인: 일시 정지 중에는 그리지 않아 화면이 '마지막으로 보낸 그림'에 기대고 있었음 — 창이 가려지면 브라우저가 그 그림을 버리고,
    //  크기 변경은 캔버스를 지움 → 빈 캔버스 뒤의 페이지 배경(#dcdcdc)이 보임. 사건 직후 1초는 매 프레임, 그 밖에는 초당 4번만(전력 절약)
    pauseT += dt;
    if (redrawT > 0 || pauseT >= 0.25) {
      pauseT = 0;
      if (intro.active) stepIntro(0);                                       // 연출 중 멈춤(시작 직후 마우스 잠금 실패 포함): 연출의 지금 모습 그대로
      else if (lastDraw && lastDraw[0] === fpCam) pipe.render(lastDraw[0], lastDraw[1]);
    }
    redrawT -= dt;
  }
  const frozen = paused || labUi.frozen;
  labUi.update(dt);
  sound.update(dt, run, player, screen === 'game' && !frozen && !intro.active, screen === 'game' && !frozen ? intro : null);
  // 대사 음성: 일시 정지면 멈춘 곳에서 멈추고, 풀리면 그 자리부터 (메인 화면으로 나가면 director.resetStage가 끊음)
  if (screen === 'game' && frozen) radio.pause(); else radio.resume();
  if (screen === 'game') director.update(dt, run, { playing: !frozen, cam: fpCam, campaign: !run.lab && CAMPAIGN.includes(stageDef), last: !nextStage(stageDef), intro: intro.active });
  document.body.classList.toggle('intro', intro.active && screen === 'game');
  document.body.classList.toggle('clickwait', screen === 'game' && paused && !menu.visible && run.started);   // 멈춘 채 메뉴 없음 = '화면을 클릭하면 계속'
  if (screen === 'game') {
    bench.frame(now, settingLabel(), pipe.timer.perFrame(fps));
    hud.update(dt, run, lastLights, perfOn ? perfText() : null, fpCam);
    document.body.classList.remove('nohud');
  }
  requestAnimationFrame(frame);
}
let lastLights = [];
/** 게임 화면 그리기: 마지막으로 그린 카메라·설정을 기억해 일시 정지 중에도 같은 장면을 다시 그릴 수 있게 */
let lastDraw = null, redrawT = 0, pauseT = 0;
function draw(cam, view) {
  lastDraw = [cam, view];
  // 결과 보고서 + 엘리베이터 암전이 끝난 뒤: 장면이 검은 막(#fade) 뒤에 완전히 가려지므로 그리지 않음 (11/29 — GPU를 쉬게 함.
  //  헤드리스 시험에서는 렌더링 부하 때문에 '기록 저장' 클릭이 내려받기로 이어지지 않던 문제도 이것으로 사라짐)
  if (run.elev?.done && !hud.report.el.hidden) return;
  pipe.render(cam, view);
}
// 창이 가려졌다 돌아옴(Alt+Tab)·포커스·크기 변경: 1초 동안 매 프레임 다시 그림
for (const ev of ['focus', 'blur', 'resize', 'pageshow']) addEventListener(ev, () => { redrawT = 1; });
document.addEventListener('visibilitychange', () => { redrawT = 1; });
/** 시작 생성 연출: 생성 경계가 방 끝까지 가는 거리 = 내 위치에서 가장 먼 방 모서리 */
/** 카메라가 보는 방향의 수평 성분 (생성 평면이 밀려갈 방향) */
const flatDir = (q) => { const v = new THREE.Vector3(0, 0, -1).applyQuaternion(q); const d = new THREE.Vector2(v.x, v.z); return d.lengthSq() < 1e-6 ? new THREE.Vector2(0, -1) : d.normalize(); };
/** 방 모서리를 점 p에서 방향 d로 잰 거리의 [최소, 최대] */
function spanAlong(p, d) {
  staticMesh.geometry.computeBoundingBox();
  const bb = staticMesh.geometry.boundingBox;
  const ks = [[bb.min.x, bb.min.z], [bb.min.x, bb.max.z], [bb.max.x, bb.min.z], [bb.max.x, bb.max.z]].map(([x, z]) => (x - p.x) * d.x + (z - p.z) * d.y);
  return [Math.min(...ks), Math.max(...ks)];
}
const buildDir = new THREE.Vector2(0, -1), buildO = new THREE.Vector3();
const vanishDir = new THREE.Vector2(0, -1);
/** 빈 공간 튜토리얼 시작 (새 게임 1스테이지): 구역 'tut'(시범 카메라 CAM-0만) — 해킹 장면·감시 범위 지도는 syncStageExtras가 구역을 보고 다시 만듦 */
function startTutorial() {
  director.startTut(run);
  run.setZone('tut', false);
  devices.update(clock.world, 0);
}
/** 튜토리얼 끝(V9 다음 또는 [Space]): 해킹 모드를 끄고, 맵 구역으로, 세상 시간·장치를 처음 상태로 → 맵 생성 연출 (시점은 그대로 — 보던 방향으로 생성) */
function endTutorial() {
  if (run.mode === 'hack') { run.mode = 'fp'; run.cue('hackOff'); }
  run.hackMix = 0; run.burst = 0; run.target = null; run.tut = null; player.jumpQueued = false;   // 건너뛰기 Space가 점프로 남지 않게
  run.setZone(room.zones?.start ?? null, false);
  clock.reset(); clock.real = 0; devices.reset(); run.hack.reset();
  for (const t of devices.allTargets()) { t.dev.analyzed = false; t.dev.aimT = 0; }
  devices.tutCam = false; devices.update(clock.world, 0);
  syncStageExtras();
  beginBuildIntro();
}
function beginBuildIntro() {
  devices.update(clock.world, 0);
  hackLines.update([], { cones: [], paths: [] }, []);   // 메뉴 연출에서 남은 감시 범위 선 지우기
  buildDir.copy(flatDir(fpCam.quaternion)); buildO.copy(player.pos);
  const [, far] = spanAlong(player.pos, buildDir);
  intro.startBuild([-2.5, far + 1.5]);   // 바로 뒤(−2.5 m)에서 시작해 앞쪽 끝까지 (더 뒤는 처음부터 있음 — 화면 밖)
}
/**
 * 재시작 연출: 지금 카메라 자세(발각 후면 쓰러진 자세)를 기억 → 규칙을 처음 상태로(플레이어는 시작 자리, 장치는 그대로)
 * → 시작 자리의 카메라 자세를 기억 → 카메라를 원래 자세로 되돌려 놓고 연출이 두 자세 사이를 옮겨 감
 */
const camFrom = { pos: new THREE.Vector3(), q: new THREE.Quaternion(), at: new THREE.Vector3() };
const camTo = { pos: new THREE.Vector3(), q: new THREE.Quaternion() };
function beginRestartIntro(fromDeath, resetRules) {
  camFrom.pos.copy(fpCam.position); camFrom.q.copy(fpCam.quaternion); camFrom.at.copy(player.pos);
  resetRules();                                   // player.place → fpCam이 시작 자세로
  camTo.pos.copy(fpCam.position); camTo.q.copy(fpCam.quaternion);
  fpCam.position.copy(camFrom.pos); fpCam.quaternion.copy(camFrom.q); fpCam.updateMatrixWorld();
  hackLines.update([], { cones: [], paths: [] }, []);
  vanishDir.copy(flatDir(camFrom.q));
  const [vNear, vFar] = spanAlong(camFrom.at, vanishDir);
  buildDir.copy(flatDir(camTo.q)); buildO.copy(player.pos);
  const [, far] = spanAlong(player.pos, buildDir);
  intro.startRestart({ fromDeath, vanish: [vFar + 1.5, vNear - 3.5], span: [-2.5, far + 1.5], onMid: () => run.resetDevices() });
}
/** 생성 연출 한 프레임: 규칙·세상 시간은 멈춤. 감시 빛은 장치가 다 생긴 뒤에 켜짐 */
function stepIntro(dt) {
  const s = intro.update(dt);
  for (const c of devices.cams) if (c.def.tutOnly) c.g.visible = false;   // 튜토리얼 시범 카메라는 생성·재시작 연출에 안 나옴 (튜토리얼 중 재시작해도 바로 숨김)
  robot.update(player, clock.real, null, { v: run.hack.capacity, max: run.hack.max });
  robot.hand.visible = s.hand;
  if (Math.abs(fpCam.fov - CONFIG.player.fov) > 0.01) { fpCam.fov = CONFIG.player.fov; fpCam.updateProjectionMatrix(); }
  if (s.cam != null) {   // 재시작: 쓰러진 자리 → 시작 자리 (위치 보간 + 방향 slerp)
    fpCam.position.lerpVectors(camFrom.pos, camTo.pos, s.cam);
    fpCam.quaternion.slerpQuaternions(camFrom.q, camTo.q, s.cam);
    fpCam.updateMatrixWorld();
  }
  const origin = s.origin === 'from' ? camFrom.at : buildO, dir = s.origin === 'from' ? vanishDir : buildDir;
  scene.updateMatrixWorld();
  let L = devices.lights(clock.world);
  if (s.light < 1) L = L.map(l => (s.light > 0 ? { ...l, intensity: l.intensity * s.light } : { ...l, on: false }));
  lastLights = L; pipe.setLights(L);
  draw(fpCam, { covMask: null, cctv: false, hatchOwn: -2, alarm: 0, timeScale: 1, hack: s.hack, burst: s.burst, wave: s.wave, origin: player.pos,
    death: s.death, noTargets: true, smoothHack: true, glitch: s.glitch, build: s.done ? null : { r: s.r, o: origin, dir, dev: s.dev } });
  if (s.done && s.kind === 'build') { run.events.push({ type: 'title' }); run.talk('title'); }   // 다 생긴 뒤 큰 제목 (+ 스테이지 첫 대사)
}
/** 3스테이지 상태를 화면에: 구역이 바뀌면 해킹 장면·감시 범위 지도 다시, 주운 물건 숨김, 비밀번호가 바뀌면 화이트보드 숫자 다시 */
function syncStageExtras() {
  if (sceneZone !== run.zone) zoneScene();
  const built = !intro.active;   // 생성 연출 중에는 숨김 (방이 생기기 전에 떠 있지 않게)
  for (const m of itemMeshes) m.visible = built && !run.items.has(m.userData.item);
  if (room.whiteboard && boardCode !== run.password && run.password) {
    if (board) { scene.remove(board); board.traverse(m => m.geometry?.dispose()); }
    board = makeBoardDigits(run.password, room.whiteboard); scene.add(board); boardCode = run.password;
  }
  if (board) board.visible = built;
  const kp = run.keypad;
  for (const m of keyHL) {
    const k = kp?.term === m.userData.term && kp.hover && m.userData.term.keys.find(q => q.key === kp.hover);
    m.visible = built && !!k && run.clock.real - (kp.pressT ?? -9) > 0.08;   // 누른 순간 0.08초 꺼짐 = 눌렸다는 표시
    if (k) m.position.set(...k.box[0]);
  }
  // 키패드 화면 (11/30): 입력한 숫자(빈 칸 _) · 열림 'OPEn' · 틀림 'Err'(0.8초). 글자가 바뀔 때만 막대 상자를 한 메시로 다시 만듦
  for (const m of kpScreens) {
    const T = m.userData.term, d = run.doors.byId[T.opens];
    const text = run.doors.isOpen(d.id) || d.opening ? 'OPEn' : run.clock.real - run.kpErrT < 0.8 ? 'Err ' : ((kp?.term === T ? kp.entry : '') + '____').slice(0, 4);
    if (text !== m.userData.text) {
      m.userData.text = text; m.geometry.dispose();
      m.geometry = kpScreenGeometry(T, text);
    }
    m.visible = built;
  }
}
function step(dt) {
  syncStageExtras();
  if (intro.active) { stepIntro(dt); return; }
  devices.tutCam = !!run.tut?.camOn;   // 튜토리얼 시범 카메라가 나타났는가 (devices.update가 몸체를 보임)
  lastLights = run.update(dt, fpCam);
  if (run.labReq) { const k = run.labReq; run.labReq = null; if (run.lab) labUi.open(k); }   // 실험실 장치에 E
  if (run.tut) lastLights = lastLights.map(l => (l.src.def.tutOnly ? (run.tut.camK > 0 ? { ...l, intensity: l.intensity * run.tut.camK } : { ...l, on: false }) : l));   // 나타나며 빛도 서서히
  syncStageExtras();
  robot.update(player, clock.real, run.mode === 'dead' || run.mode === 'over' ? run.death : null, { v: run.hack.capacity, max: run.hack.max });
  // 해킹 모드에서 대상을 보면 빠르게 확대 (시야각 보간 → 투영 행렬 다시 계산). 마우스 감도도 시야각에 맞춰 줄임
  const P = CONFIG.player, wantFov = run.mode === 'hack' && run.target ? P.zoomFov : P.fov;
  if (run.death) { fpCam.fov = run.death.fov; fpCam.updateProjectionMatrix(); }   // 발각 연출이 시야각도 정함
  else if (Math.abs(fpCam.fov - wantFov) > 0.01) {
    fpCam.fov += (wantFov - fpCam.fov) * Math.min(1, dt / P.zoomTime * 2.5);
    fpCam.updateProjectionMatrix();
  }
  player.lookScale = Math.tan(THREE.MathUtils.degToRad(fpCam.fov) / 2) / Math.tan(THREE.MathUtils.degToRad(P.fov) / 2);
  // 시점 보기 (해킹, 11/29): 그 감시 카메라의 눈으로 그림 — 감시 카메라 화면 효과(흑백 + 빨강 유지·주사선). 자기 빛은 화면에서만 끔
  //  (원뿔을 꼭짓점에서 보면 화면 가운데 평평한 빨간 원으로만 보임 — 메뉴 연출 컷 2와 같은 처리, 판정은 그대로 켜져 있음)
  if (run.viewing) {
    const c = run.viewing.cam, own = lastLights.findIndex(l => l.src === c);
    if (c.view.fov !== 50) { c.view.fov = 50; c.view.updateProjectionMatrix(); }   // 조금 확대 (화이트보드 글자를 읽을 수 있게)
    pipe.setLights(lastLights.map((l, i) => (i === own ? { ...l, intensity: 0 } : l)));
    if (principles.topic) principles.clear();   // 실험실 관제 카메라 시점: 원리 선은 1인칭 기준이라 숨김
    draw(c.view, { covMask: null, cctv: true, hatchOwn: own, alarm: 0, timeScale: clock.scale, hack: 0, burst: run.burst, wave: 0, origin: c.def.pos, death: null, noTargets: true });
    return;
  }
  pipe.setLights(lastLights);
  if (run.lab) { principles.fps = fps; principles.update(dt, run, lastLights, fpCam, player); } else if (principles.topic) principles.setTopic(null);   // 실험실 원리 표시 (빛 시점 카메라가 갱신된 뒤)
  // 해킹 모드: 분석한 장치의 감시 범위·원뿔 윤곽선
  const cov = run.hackMix > 0 ? run.coverageInfo(lastLights) : null;
  if (cov) hackLines.update(lastLights, cov, run.lightColliders());
  const covMask = cov ? cov.hatch : null;
  draw(fpCam, { covMask, cctv: false, hatchOwn: -2, alarm: run.alarm, timeScale: clock.scale,
    hack: run.hackMix, burst: run.burst, wave: run.wave, origin: player.pos, death: run.death ? run.death.fx : null, smoke: run.smoke,
    // 빈 공간 튜토리얼: 방은 아직 안 생긴 상태(생성 평면이 아주 뒤 = 방 화소 전부 버림) + 장치(문·엘리베이터·맵 카메라) 0 → 옅은 빈 공간 + 바닥 격자 + 시범 카메라만
    //  해킹 모드 테두리·감시 범위 빗금은 생성 판을 거치지 않으므로 그대로 보임 = 해킹 모드로 '벽 너머'(아직 안 만든 맵의 뼈대)가 보임
    build: run.tut ? { r: -1e6, o: player.pos, dir: buildDir, dev: 0 } : undefined });
}
/** 메인 메뉴 연출 한 프레임: 규칙(발각·조작)은 돌리지 않고 장치만 움직이며, 연출이 고른 카메라로 그림 */
function stepMenu(dt) {
  const v = cine.update(dt, devices, room.bounds ?? stageDef.bounds);
  const wdt = clock.tick(dt, v.timeScale);
  devices.update(clock.world, wdt);
  scene.updateMatrixWorld();
  lastLights = devices.lights(clock.world);
  // 컷 2(감시 카메라 자기 시점): 빛의 원뿔을 꼭짓점에서 보면 화면 가운데 '평평한 빨간 원'으로만 보여(원뿔 축 = 시선) 어색함
  //  → 이 컷에서만 자기 빛을 화면에서 끔. 자기 감시 범위는 해킹 화면의 빗금·원뿔 모선으로 보임 (연출 전용, 판정·게임과 무관)
  if (v.cctv && lastLights[0]) lastLights[0] = { ...lastLights[0], intensity: 0 };
  pipe.setLights(lastLights);
  const cov = v.hack > 0 ? run.coverageInfo(lastLights) : null;
  if (cov) hackLines.update(lastLights, cov, room.colliders);
  draw(v.cam, { covMask: cov ? cov.hatch : null, cctv: v.cctv, hatchOwn: v.hatchOwn, alarm: 0, timeScale: clock.scale,
    hack: v.hack, burst: v.burst, wave: v.wave, origin: v.origin, death: null });
  lastView = v;
}
let lastView = null;
function perfText() {
  const o = pipe.opts, now = performance.now();
  return `${fps.toFixed(0)} fps · 화면 ${pipe.screenW}×${pipe.screenH} · 3D ${pipe.w}×${pipe.h} · SSAO ${pipe.hw}×${pipe.hh} · 부피광 ${pipe.vw}×${pipe.vh}\n${pipe.timer.text(fps)}\n`
    + `[U] 3D 해상도 ${Math.round(o.scale * 100)}% · [M] MSAA ${o.msaa} · [O] AO ${o.ao ? '켬' : '끔'} · [V] 부피광 ${o.volume ? '켬' : '끔'} · [J] 부피광 해상도 ${o.volScale} · [K] 원뿔당 표본 ${o.volSteps} · [Z] 깊이 사전 패스 ${o.zpre ? '켬' : '끔'} · [L] 빛 컬링 ${o.lightCull ? '켬' : '끔'} (그린 빛 ${pipe.lightDrawn}/${pipe.lightOn.filter(Boolean).length})\n마우스: ${player.mg.raw === true ? '원시 입력' : player.mg.raw === false ? '보통 잠금(원시 입력 지원 안 함)' : '확인 중'} · 튐 버림 ${player.mg.dropped}번${player.mg.dropped ? ` (마지막 ${Math.round(player.mg.last)} px)` : ''}\n${bench.text(now)}`;
}
requestAnimationFrame(frame);

// 자동 시험용 손잡이 (헤드리스 브라우저에서 규칙 확인)
window.__intro = intro;
window.__sim = {
  run, player, clock, pipe, cine, menuCam, keys: player.keys,
  get devices() { return devices; }, get room() { return room; }, get screen() { return screen; }, get view() { return lastView; },
  /** 새 게임과 같은 흐름(로딩 → 1스테이지). 헤드리스에서는 마우스 잠금이 안 되므로 일시 정지 메뉴를 닫고 바로 진행 */
  start: async (o = {}) => { await playStage(CAMPAIGN[0], o); paused = false; menu.close(); },
  /** 스테이지 id로 시작 (자동 시험) */
  play: async (id, o = {}) => { await playStage(findStage(id), o); paused = false; menu.close(); },
  /** 규칙 + 대사를 고정 시간으로 n번 (헤드리스는 프레임이 느려 실제 시간으로는 대사가 거의 안 흐름) */
  tick: (dt, n = 1) => { for (let i = 0; i < n; i++) { if (!intro.active) { devices.tutCam = !!run.tut?.camOn; lastLights = run.update(dt, fpCam); } director.update(dt, run, { playing: true, cam: fpCam, campaign: !run.lab && CAMPAIGN.includes(stageDef), last: !nextStage(stageDef) }); } },
  /** 실험실 첫 방(TEST 01) */
  lab: async (i = 0) => { await playStage(LAB[i], { lab: true }); paused = false; menu.close(); },
  setPaused: (v) => { if (v) openPause(); else { paused = false; menu.close(); } },
  afterClear, menu, get doors() { return doors; }, get elevator() { return elevator; }, get stageDef() { return stageDef; }, get terms() { return terms; },
  loadStage, enterMainMenu,
  get intro() { return intro; }, sound, radio, director, principles, labUi, labParams,
  restartForTest: (fromDeath = false) => beginRestartIntro(fromDeath, () => fromDeath ? run.restart(true) : run.restartStage(true)),
  toggleHack: () => run.toggleHack(),
  setPlayer: (x, z, yaw, pitch = 0) => player.place(x, z, yaw, pitch),
  step: (dt, n = 1) => { for (let i = 0; i < n; i++) lastLights = run.update(dt, fpCam); },
  lights: () => devices.lights(clock.world),
  expo: (L) => exposure(L, player.pos, run.lightColliders(), player.sampleHeights()).amount,
  blocked: (from, x, z) => run.lightColliders().some(b => segmentHitsBox(from, new THREE.Vector3(x, 0.03, z), b)),
  sees: (L, x, z) => lightSees(L, new THREE.Vector3(x, 0.03, z), run.lightColliders()),   // 바닥 점 하나를 빛이 보는가 (감시 범위 표시 ↔ 판정 일치 시험)
};
