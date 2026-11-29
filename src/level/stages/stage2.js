// [MINE] 2스테이지 — 물류 창고 (11/28~29 본인 설계 결정: 물류 창고, 하얀 컨테이너 위주, CCTV 4대 '감시 구역은 넓지만 길지 않게')
// 배치도: Project3/스테이지설계/stage2_layout_v2.png (설계 기록 174·175번). 28 × 20 m, 천장 6.5 m. 시작 = 남동 하역장, 출구 = 북서 관리실 뒷벽 엘리베이터
// 가르치는 것: ① 처음 해킹(강제 종료 6초 + 원형 타이머, 처리 용량 6 = 3번 → 구간마다 한 번) ② 드론 첫 등장(위에서 비추는 탐조등, 순찰 경로)
//  ③ 투시(2단 컨테이너 벽 너머 북쪽 통로 CAM-3·4) ④ 1스테이지 복습(1.0 m 짐 뒤에 앉기)
// 흐름: 하역장 → 서쪽 틈(CAM-1) → 문 열린 컨테이너 안 T-1(CAM-2) → 보안 게이트 열림 → 북쪽 통로 → 북동 관리 부스 T-2(CAM-3) → 북쪽 통로 서쪽 → 관리실 엘리베이터(CAM-4)
// 검증(design_s2/an2.mjs, 사람 타이밍 오차 ±0.75초): 해킹 없이 37 / 27 / 28.5초 vs 구간마다 한 번 끄면 17 / 17 / 17.5초
import { MAT, W, makeRoom, terminalAt, slideDoor, line } from '../kit.js';
import { CT, container, openContainer } from '../container.js';
import { palletLoad, forklift, palletTruck, dockBay } from '../warehouse.js';

// 짐 = 랩 감은 팔레트 화물 (11/29 본인 요청: 단순한 상자가 맵과 안 어울림 → level/warehouse.js). 판정 상자는 예전 짐과 같은 1.2 × 1.0 × 1.2 m (앉으면 숨고 서면 보임)
const crate = (x, z) => palletLoad(x, z);
// 하역장: 지게차 1대(포크에 빈 팔레트, 하역장 셔터 쪽을 봄) — 예전 짐 (4.2, 7.6) 자리. CAM-1(서쪽, 감시 거리 9 m) 범위 밖이라 숨는 길과 무관
const FORK = forklift(4.2, 7.4, { along: 'z', front: 1 });
// 북쪽 통로: 핸드 파렛트 트럭 1대 (북쪽 벽에 붙여 세움)
const TRUCK = palletTruck(0.45, -9.5, { along: 'x', front: 1 });
// 남동 구석: 도크 레벨러(예전 '낮은 단'과 같은 판정 상자) + 닫힌 하역장 셔터(벽 장식)
const DOCK = dockBay(9.5, 10);
/** 감시 카메라: 천장(6.5 m)에서 내려온 검은 기둥 끝에 매달림 — 벽에 달면 바로 아래·뒤가 사각지대라 그 밑으로 지나가면 끝이었음(분석) */
const pole = ([x, y, z], H) => [[x, (y + 0.15 + H) / 2, z], [0.035, (H - y - 0.15) / 2, 0.035], MAT.BLACK, 0];

const H = 6.5, WALL_Z = -5.3, GATE = [4.0, 5.4];
// CCTV 4대: 높이 3.6 m에서 수평 2.6 m 앞(≈ 54° 아래)을 봄, 원뿔 반각 30°/36°(넓음), 감시 거리 9 m(바닥에서 6~8 m까지만), 좌우 ±70° 회전(주기를 어긋나게)
const CAMS = [
  { name: 'CAM-1', pos: [-5.0, 3.6, 7.0], aim: [-7.6, 0, 7.0], period: 8 },     // 하역장 서쪽: 야적장으로 들어가는 틈 앞
  { name: 'CAM-2', pos: [-5.65, 3.6, -1.0], aim: [-8.25, 0, -1.0], period: 9 },  // 야적장 서쪽 갈림길: T-1 컨테이너 입구
  { name: 'CAM-3', pos: [4.7, 3.6, -8.3], aim: [7.3, 0, -8.3], period: 10 },     // 북쪽 통로: 게이트 앞 ~ 관리 부스
  { name: 'CAM-4', pos: [-4.4, 3.6, -8.3], aim: [-7.0, 0, -8.3], period: 11 },   // 북쪽 통로 서쪽: 관리실 앞
].map(c => ({ ...c, kind: 'spot', sweep: 70, inner: 30, outer: 36, range: 9, intensity: 70 }));

const parts = [];   // { props, decals }
const add = (p) => { parts.push(p); return p; };
// 2단 컨테이너 벽 (z −5.3): 야적장(남) ↔ 북쪽 통로. 서쪽 끝은 관리실 벽, 가운데 보안 게이트 하나
add(container(-9 + CT.L / 2, WALL_Z, { tiers: 2, door: -1 }));          // x −9 ~ −2.94
add(container(-2.94 + CT.L / 2, WALL_Z, { tiers: 2, door: 1 }));        // −2.94 ~ 3.12
add(container(GATE[1] + CT.L / 2, WALL_Z, { tiers: 2, door: -1 }));     // 5.4 ~ 11.46
// A줄 (z 3.4) = 하역장과 야적장 사이 벽: 서쪽 끝 틈(x −7.94 ~ −6.5) 하나만
add(container(-14 + CT.L / 2, 3.4, { door: 1 }));                       // −14 ~ −7.94
add(container(-6.5 + CT.L / 2, 3.4, { tiers: 2, door: -1 }));           // −6.5 ~ −0.44
add(container(-0.44 + CT.L / 2, 3.4, { door: 1 }));                     // −0.44 ~ 5.62
add(container(5.62 + CT.L / 2, 3.4, { door: 1 }));                      // 5.62 ~ 11.68
// B줄 (z −1.0): 서쪽 = T-1이 든 열린 컨테이너(문이 동쪽), 가운데 2단, 동쪽 1단
add(openContainer(-10.9, -1.0, 1));
add(container(-1.77, -1.0, { tiers: 2, door: 1 }));
add(container(5.69, -1.0, { door: -1 }));

const props = [
  ...parts.flatMap(p => p.props),
  // 컨테이너 벽 틈을 막는 짐 더미 (게이트 서쪽 0.88 m, 동쪽 끝)
  [[(3.12 + GATE[0]) / 2, CT.H, WALL_Z], [(GATE[0] - 3.12) / 2, CT.H, CT.Wd / 2], W, 0.02],
  [[(11.46 + 14) / 2, CT.H, WALL_Z], [(14 - 11.46) / 2, CT.H, CT.Wd / 2], W, 0.02],
  [[(11.68 + 14) / 2, CT.H / 2, 3.4], [(14 - 11.68) / 2, CT.H / 2, CT.Wd / 2], W, 0.02],   // A줄 동쪽 끝
  // 관리실 (북서 x −14 ~ −9, z −10 ~ −6.52): 남쪽 벽 + 동쪽 벽(문 2.0 m) + 천장 3.2 m. 안에 출구 엘리베이터
  [[-11.5, 1.6, -6.445], [2.5, 1.6, 0.075], W, 0.01],
  [[-9.075, 1.6, -9.4], [0.075, 1.6, 0.6], W, 0.01], [[-9.075, 1.6, -7.11], [0.075, 1.6, 0.59], W, 0.01], [[-9.075, 2.6, -8.2], [0.075, 0.6, 0.6], W, 0.01],
  [[-11.5, 3.25, -8.26], [2.5, 0.05, 1.74], W, 0.01],
  // 관리 부스 (북동 x 9.5 ~ 14): 서쪽 벽(문 2.0 m) + 천장, 안에 T-2
  [[9.575, 1.6, -9.4], [0.075, 1.6, 0.6], W, 0.01], [[9.575, 1.6, -7.11], [0.075, 1.6, 0.59], W, 0.01], [[9.575, 2.6, -8.2], [0.075, 0.6, 0.6], W, 0.01],
  [[11.8, 3.25, -8.26], [2.3, 0.05, 1.74], W, 0.01],
  // 하역장 짐 (CAM-1이 도는 동안 앉아 숨을 곳) + 남동 구석 낮은 단
  crate(7.6, 6.4), crate(0.8, 6.2), crate(-2.6, 7.8), crate(-5.6, 6.4), crate(-9.6, 7.4),
  ...FORK.props, ...DOCK.props,
  // 북쪽 통로 짐
  crate(-1.0, -9.2), crate(-4.8, -7.6), crate(1.6, -7.8), crate(8.0, -9.2),
];
const decals = [...parts.flatMap(p => p.decals), ...CAMS.map(c => pole(c.pos, H)), ...DOCK.decals];
// 둥근 모서리 없이 (11/29 성능: 둥근 상자 = 정점 900개 vs 각진 상자 36개 — 컨테이너·짐·벽 수십 개라 정점 대부분이 여기서 나왔음)
for (const b of props) b[3] = 0;   // (팔레트·레벨러는 이미 0)
const PAINT = [
  line(-14, 5.3, 14, 5.3, 0.15),                                          // 하역장 경계선
  line(GATE[0] - 0.1, WALL_Z - CT.Wd / 2 - 0.4, GATE[1] + 0.1, WALL_Z - CT.Wd / 2 - 0.4, 0.12),   // 게이트 북쪽 정지선
  line(GATE[0] - 0.1, WALL_Z + CT.Wd / 2 + 0.4, GATE[1] + 0.1, WALL_Z + CT.Wd / 2 + 0.4, 0.12),   // 게이트 남쪽 정지선
];

export const STAGE2 = makeRoom({
  id: 'STAGE 2', title: '물류 창고',
  goal: '컨테이너 안 단말기로 보안 게이트를 열고, 관리 부스 단말기로 엘리베이터를 불러 관리실로',
  hacks: ['shutdown'],
  H, xh: 14, zh: 10,
  exit: [-12.6, -10.8], exitKind: 'elevator', exitName: '출구 엘리베이터',
  props, decals, paint: PAINT,
  models: [...FORK.models, ...TRUCK.models],         // 로우폴리 지게차·핸드 파렛트 트럭 (그리기)
  blockers: [...FORK.blockers, ...TRUCK.blockers],   // 그 모양을 감싸는 판정 상자 (충돌·빛)
  parts: [
    terminalAt('단말기 T-1', -12.9, -1.0, { face: '+x', opens: 'gate' }),
    slideDoor('gate', '보안 게이트', { x0: GATE[0], x1: GATE[1], z: WALL_Z, h: 2.4, H: CT.H * 2, t: CT.Wd / 2, dir: 1 }),
    terminalAt('단말기 T-2', 13.55, -8.2, { face: '-x', opens: 'exit' }),
  ],
  start: { x: 11.5, z: 8.4, yaw: 50, pitch: -4 },
  cameras: CAMS,
  // 드론 (11/29 본인 요청: 감시 범위가 좁아 통로 가장자리로 비켜 가면 안 들킴 — 설계 기록 180번)
  //  이전: 높이 2.2 m · 아래 52° · 반각 12/16° → 바닥 폭 약 1.6 m(통로 2.0 m), 가슴 높이 폭 약 0.7 m
  //  지금: 높이 2.4 m · 아래 62° · 반각 28/34° → 바닥은 바로 아래 ~ 앞 4.5 m, 폭 약 3.7 m / 가슴 높이 폭 약 2.1 m → 통로를 꽉 채움.
  //  앞을 비추므로 드론 바로 뒤는 안전 → 컨테이너 사이 틈에서 기다렸다가 뒤를 따라가거나, 해킹으로 끄거나. 감시 거리 12 → 6 m(바닥까지 최대 5.1 m)
  drones: [{ name: 'DR-1', y: 2.4, path: [[10.5, 1.2], [-6.0, 1.2], [-6.0, -3.15], [10.5, -3.15]], speed: 1.25, startAt: 0.15, inner: 28, outer: 34, intensity: 40, pitch: -62, range: 6 }],
});
