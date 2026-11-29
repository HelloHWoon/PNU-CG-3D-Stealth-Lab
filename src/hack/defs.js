// [MINE] 해킹 정의 (데이터). 새 해킹은 여기에 항목만 추가하고, 대상 쪽에 필요한 동작(예: setPowered)만 있으면 된다.
// 이름·설명은 참고작(사이버펑크 2077)의 해킹 이름을 쓰지 않고 직접 지음.
//  id        고유 이름 (스킬 노드가 이 id로 값을 바꿈)
//  targets   적용할 수 있는 대상 종류(kind)
//  cost      처리 용량 비용 / cooldown 재사용 대기(세상 시간 초)
//  stats     스킬로 바뀌는 수치의 기본값
//  apply(target, stats, ctx) → 효과 { until } — 대상 상태를 바꾸고 끝나는 시각을 돌려줌
import { L } from '../i18n.js';
export const HACKS = {
  shutdown: {
    id: 'shutdown',
    name: '강제 종료',
    describe: (s) => L(`${s.duration}초 동안 전원을 끔`, `Cuts power for ${s.duration} s`),
    targets: ['cctv', 'drone'],
    cost: 2,
    cooldown: 0,
    stats: { duration: 6 },
    apply(target, stats, ctx) {
      const until = ctx.world + stats.duration;
      target.dev.offUntil = until; target.dev.offDur = stats.duration;   // 지속 시간 원형 타이머(ui/hackTimers.js)가 남은 비율을 계산
      return { until };
    },
    /** 이미 꺼져 있으면 다시 걸 필요 없음 */
    blocked(target, ctx) { return target.dev.offUntil > ctx.world ? '이미 꺼져 있음' : null; },
  },
  // 시점 보기 (11/29 3스테이지 — 123번 결정 D3에서 해킹 종류 후보로 미뤄 둔 '카메라 화면 보기'): 그 감시 카메라의 눈으로 봄.
  //  화면 = 그 카메라 시점(뷰 행렬 교체) + 감시 카메라 화면 효과. 마우스로 카메라를 돌릴 수 있고(회전 범위 안), 감시 원뿔도 같이 돎(화면 = 판정).
  //  해킹 모드 안에서 쓰므로 세상은 0.1배 — duration은 실제 시간(초). 벽 너머 방의 글자(비밀번호)처럼 테두리 투시로는 안 보이는 것을 읽는 용도
  view: {
    id: 'view',
    name: '시점 보기',
    describe: (s) => L(`${s.duration}초 동안 이 카메라의 눈으로 봄`, `See through this camera for ${s.duration} s`),
    targets: ['cctv'],
    cost: 1,
    cooldown: 0,
    stats: { duration: 6 },
    apply(target, stats) { return { view: true, duration: stats.duration }; },   // 화면 전환은 규칙(game/test.js enterView)이 함
    blocked(target, ctx) { return target.dev.offUntil > ctx.world ? '꺼져 있음 (볼 수 없음)' : null; },
  },
};
export const HACK_ORDER = ['shutdown', 'view'];   // 정보 창에 보일 순서 (숫자 키 1, 2, …) — 시험실이 허용한 것만 보임(TestRun.hackList)
