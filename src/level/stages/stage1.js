// [MINE] 1스테이지 — 지하 주차장 (11/27 본인 설계: 드론·함정 없이 벽·방·CCTV만, '관리실 문 열기 → 관리실에서 출구 열기 → 나가기')
// 배치도: Project3/스테이지설계/stage1_layout_v1.png (설계 기록 158번). 24 × 18 m, 천장 3.2 m.
// 가르치는 것: ① 앞줄 차 바로 뒤 = 앉으면 안 보임(CAM-A 고정) ② 회전 틈 기다리기(관리실 CAM-B) ③ 둘을 합쳐 엘리베이터 앞 CAM-C 틈 지나기
// 차는 실제 크기(4.3 × 1.74 × 1.45 m, 칸 2.5 m) — 11/27 2차에 줄이면서 CAM-A·CAM-C를 옮겨 같은 길(T-1 19초 · T-2 28초 · 출구 63초)을 유지
// 해킹은 막음(hacks: []) — 해킹 모드로 감시 범위를 보고 분석하는 것만 (11/27 본인 결정). 해킹 없이 갈 수 있는 길 확인: tools/analyze-stage.mjs
// 관리실 문은 모든 감시 원뿔 밖에 둠 → 문이 열려도 감시 범위 지도(방마다 한 번 계산)를 다시 만들 필요 없음
import { W, makeRoom, terminalAt, slideDoor, car, line, dashX } from '../kit.js';

const PIL = (x, z) => [[x, 1.6, z], [0.35, 1.6, 0.35], W, 0.02];       // 기둥 0.7 m

/**
 * 1스테이지 배치를 숫자로 (11/27 2차: 차를 실제 크기로 줄이면서 감시 카메라 배치를 분석 도구로 다시 맞추려고 함수로 만듦)
 *  P = 바꿔 볼 값들. 기본값이 게임에 쓰는 값 — tools/analyze-stage.mjs의 analyzeStage로 '해킹 없이 안 보이고 가는 길'을 확인하며 정함
 */
export function makeStage1(P = {}) {
  const o = {
    pitch: 2.5,                         // 주차 칸 폭 (실제 2.5 m)
    frontX0: -10.25,                    // 앞줄 첫 차 중심 x
    frontZ: 6.75,                       // 앞줄 차 중심 z (벽 쪽 0.1 m 남기고 대기)
    back: [-3.3, 1.3],                  // 뒷줄 가로 차 중심 x (z −6.0)
    // CAM-A (11/27 2차): 높이 2.9 → 2.4 m, 차 한 대의 한가운데 위(x −2.75)에서 똑바로 앞을 봄
    //  실제 크기 차는 칸 사이 틈이 0.76 m(예전 0.16 m)라, 카메라가 틈 가까이·높이 있으면 틈과 트렁크 위로 빛이 넘어와 차 앞 숨는 띠가 끊김
    //  → 차 가운데 위에서 똑바로 보면 양쪽 틈이 1.25 m 옆이라 빛이 옆 차에 막힘, 낮추면 트렁크 뒤 실내가 빛을 가림 (분석: 앉으면 숨고 서면 보임 유지)
    camA: { pos: [-2.75, 2.4, 8.7], aim: [-2.75, 0, -3], inner: 13, outer: 17 },
    // CAM-C (11/27 2차): 오른쪽 벽 → 엘리베이터와 같은 뒷벽 오른쪽 구석. 같은 벽에 달린 카메라는 그 벽의 문 안쪽을 볼 수 없음
    //  → 엘리베이터 칸 안은 어느 각도에서도 감시 빛이 닿지 않는 확실한 안전 구역 (칸 안 표본 14만 점 중 0, 예전 위치는 6,276점)
    //  엘리베이터 앞 통로는 여전히 좌우로 훑음 → '회전 틈을 기다려 지나가기'(③)는 그대로
    camC: { pos: [11.0, 2.9, -8.7], aim: [5.5, 0, -6.5], sweep: 22, period: 9, inner: 11, outer: 14 },
    pillars: [],                        // 추가 기둥
    start: { x: 9.75, z: 7.5, yaw: 0, pitch: -4 },   // 오른쪽 빈 주차 칸 가운데
    ...P,
  };
  const frontXs = Array.from({ length: 6 }, (_, i) => o.frontX0 + i * o.pitch);
  // 앞줄: 벽 쪽으로 대고 주차(뒤가 통로), 뒷줄: 가로 2대 보닛이 바깥쪽
  const CARS = frontXs.map(x => car(x, o.frontZ, { along: 'z', front: 1 }))
    .concat([car(o.back[0], -6.0, { along: 'x', front: -1 }), car(o.back[1], -6.0, { along: 'x', front: 1 })]);
  // 주차선: 앞줄 칸(2.5 m) 경계 · 칸 앞 선 · 뒷줄 칸 · 가운데 통로 점선 · 엘리베이터 앞 정지선
  const x0 = o.frontX0 - o.pitch / 2, lines = [];
  for (let x = x0; x <= 11.6; x += o.pitch) lines.push(line(x, 4.0, x, 8.95));
  const PAINT = [
    ...lines, line(x0, 4.0, x0 + Math.floor((11.6 - x0) / o.pitch) * o.pitch, 4.0),
    line(-5.9, -7.3, -5.9, -4.7), line(3.9, -7.3, 3.9, -4.7), line(-5.9, -4.7, 3.9, -4.7), line(-5.9, -7.3, 3.9, -7.3),
    ...dashX(-11.2, 11.6, -1.0),
    line(7.1, -8.35, 8.9, -8.35, 0.25),
  ];
  return makeRoom({
    id: 'STAGE 1', title: '지하 주차장',
    goal: '관리실 문을 열고, 관리실 단말기로 출구 엘리베이터를 불러 타기',
    tabHint: true,     // 해킹 모드를 한 번 켤 때까지 화면 아래 [Tab] 안내
    tutorial: true,    // 새 게임: 빈 공간 튜토리얼(연구원 대사)부터 → 끝나면 맵 생성 (11/29 본인 구상, 설계 기록 193번)
    // 구역: 'tut' = 빈 공간 튜토리얼(시범 카메라 CAM-0만), 'main' = 실제 맵 (3스테이지 구역 구조를 그대로 씀 — 빛·해킹 대상·감시 범위 지도가 구역마다)
    zones: { start: 'main' },
    hacks: [],         // 해킹 차단: 해킹 모드는 보기·분석만
    H: 3.2, xh: 12, zh: 9,
    exit: [7.1, 8.9], exitKind: 'elevator', exitName: '출구 엘리베이터',   // 11/27: 셔터 → 엘리베이터 (문 폭 3 → 1.8 m)
    props: [
      PIL(-7.5, 1.0), PIL(-2.5, 1.0), PIL(2.5, 1.0), PIL(7.5, 1.0),
      PIL(-2.5, -3.0), PIL(2.5, -3.0), PIL(7.5, -3.0),
      ...o.pillars.map(([x, z]) => PIL(x, z)),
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
    start: o.start,
    cameras: [
      // 튜토리얼 시범 카메라 (11/29): 시작 자리 앞 6 m, 맵에는 없음(튜토리얼 동안만 보임·빛·분석, 맵이 생기면 사라짐)
      { name: 'CAM-0', kind: 'spot', zone: 'tut', tutOnly: true, pos: [9.75, 2.7, 1.6], aim: [6.2, 0, -1.2], sweep: 28, period: 7, inner: 13, outer: 17, intensity: 95 },
      { zone: 'main', name: 'CAM-A', kind: 'spot', ...o.camA, sweep: 0, intensity: 95 },                                                       // 고정: 가운데 통로
      { zone: 'main', name: 'CAM-B', kind: 'spot', pos: [-6.85, 2.9, -4.85], aim: [-10.5, 0, -7.8], sweep: 25, period: 8, inner: 11, outer: 14, intensity: 80 },   // 관리실 안: T-2를 훑음
      { zone: 'main', name: 'CAM-C', kind: 'spot', ...o.camC, intensity: 90 },                                                                  // 엘리베이터 앞
    ],
    drones: [],
  });
}
export const STAGE1 = makeStage1();
