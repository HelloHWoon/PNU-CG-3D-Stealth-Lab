// [MINE] 1스테이지 — 지하 주차장 (11/27 본인 설계: 드론·함정 없이 벽·방·CCTV만, '관리실 문 열기 → 관리실에서 출구 열기 → 나가기')
// 배치도: Project3/스테이지설계/stage1_layout_v1.png (설계 기록 158번). 24 × 18 m, 천장 3.2 m.
// 가르치는 것: ① 앞줄 차 바로 뒤 = 앉으면 안 보임(CAM-A 고정) ② 회전 틈 기다리기(관리실 CAM-B) ③ 둘을 합쳐 셔터 앞 CAM-C 틈 지나기
// 해킹은 막음(hacks: []) — 해킹 모드로 감시 범위를 보고 분석하는 것만 (11/27 본인 결정). 해킹 없이 갈 수 있는 길 확인: tools/analyze-stage.mjs
// 관리실 문은 모든 감시 원뿔 밖에 둠 → 문이 열려도 감시 범위 지도(방마다 한 번 계산)를 다시 만들 필요 없음
import { W, makeRoom, terminalAt, slideDoor, car, line, dashX } from '../kit.js';

const PIL = (x, z) => [[x, 1.6, z], [0.35, 1.6, 0.35], W, 0.02];       // 기둥 0.7 m
// 차 (11/27: 상자 → 로우폴리 택시 모양·전부 흰색, kit.js car / carModel.js). 앞줄 6대는 붙여 세움(차 사이 틈으로 CAM-A 빛이 새지 않게), 보닛이 통로(−z) 쪽
const CARS = [-10.4, -8.4, -6.4, -4.4, -2.4, -0.4].map(x => car(x, 6.7, { along: 'z', front: 1 }))   // 앞줄: 벽 쪽으로 대고 주차(뒤가 통로) — 실내 뒤 모서리가 통로 쪽에 가까워 앉으면 숨는 띠가 생김
  .concat([car(-3.2, -6.0, { along: 'x', front: -1 }), car(1.2, -6.0, { along: 'x', front: 1 })]);   // 뒷줄 가로 2대: 보닛이 바깥쪽 → 가운데에서 실내끼리 맞닿음(틈 없음)

// 주차선: 앞줄(차 6대 + 오른쪽 빈 칸) · 뒷줄 칸 · 가운데 통로 점선 · 출구 앞 정지선
const FRONT_X = [-11.4, -9.4, -7.4, -5.4, -3.4, -1.4, 0.6, 3.1, 5.6, 8.1, 10.6];
const PAINT = [
  ...FRONT_X.map(x => line(x, 4.3, x, 8.95)),
  line(-11.4, 4.3, 10.6, 4.3),
  line(-5.6, -7.3, -5.6, -4.7), line(3.6, -7.3, 3.6, -4.7), line(-5.6, -4.7, 3.6, -4.7), line(-5.6, -7.3, 3.6, -7.3),
  ...dashX(-11.2, 11.6, -1.0),
  line(7.1, -8.35, 8.9, -8.35, 0.25),
];

export const STAGE1 = makeRoom({
  id: 'STAGE 1', title: '지하 주차장',
  goal: '관리실 문을 열고, 관리실 단말기로 출구 엘리베이터를 불러 타기',
  tabHint: true,     // 해킹 모드를 한 번 켤 때까지 화면 아래 [Tab] 안내
  hacks: [],         // 해킹 차단: 해킹 모드는 보기·분석만
  H: 3.2, xh: 12, zh: 9,
  exit: [7.1, 8.9], exitKind: 'elevator', exitName: '출구 엘리베이터',   // 11/27: 셔터 → 엘리베이터 (문 폭 3 → 1.8 m)
  props: [
    PIL(-7.5, 1.0), PIL(-2.5, 1.0), PIL(2.5, 1.0), PIL(7.5, 1.0),
    PIL(-2.5, -3.0), PIL(2.5, -3.0), PIL(7.5, -3.0),
    // 관리실 (왼쪽 뒤 5.5 × 4.5 m): 오른쪽 벽 · 앞벽(문 왼쪽 · 오른쪽)
    [[-6.5, 1.6, -6.75], [0.15, 1.6, 2.25], W, 0.01],
    [[-10.6, 1.6, -4.5], [1.4, 1.6, 0.15], W, 0.01],
    [[-7.175, 1.6, -4.5], [0.825, 1.6, 0.15], W, 0.01],
  ],
  paint: PAINT,
  models: CARS.flatMap(c => c.models),       // 로우폴리 차 (그리기)
  blockers: CARS.flatMap(c => c.blockers),   // 차를 감싸는 판정 상자 (충돌·빛)
  parts: [
    terminalAt('단말기 T-1', -10.5, 2.0, { opens: 'office' }),
    slideDoor('office', '관리실 문', { x0: -9.2, x1: -8.0, z: -4.5, h: 2.2, H: 3.2, dir: -1 }),
    terminalAt('단말기 T-2', -10.5, -8.78, { opens: 'exit' }),
  ],
  start: { x: 8.5, z: 7.5, yaw: 0, pitch: -4 },
  cameras: [
    { name: 'CAM-A', kind: 'spot', pos: [-2, 2.9, 8.7], aim: [-1, 0, -3], sweep: 0, inner: 13, outer: 17, intensity: 95 },          // 앞벽 고정: 가운데 통로
    { name: 'CAM-B', kind: 'spot', pos: [-6.85, 2.9, -4.85], aim: [-10.5, 0, -7.8], sweep: 25, period: 8, inner: 11, outer: 14, intensity: 80 },   // 관리실 안: T-2를 훑음
    { name: 'CAM-C', kind: 'spot', pos: [11.7, 2.9, -3.5], aim: [7.5, 0, -8.0], sweep: 22, period: 9, inner: 11, outer: 14, intensity: 90 },      // 오른쪽 벽: 셔터 앞
  ],
  drones: [],
});
