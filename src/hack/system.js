// [MINE] 해킹 시스템: 처리 용량(비용·회복), 해킹 적용, 효과 끝내기, 사용 기록(결과 보고서용).
// 해킹 종류별 분기를 여기에 쓰지 않는다 — 종류마다 다른 부분은 defs.js의 apply/blocked에.
import { HACKS } from './defs.js';
import { SkillTree } from './skills.js';

export class HackSystem {
  constructor() {
    this.skills = new SkillTree();
    this.baseMax = 6; this.regen = 0.1;   // 처리 용량 최대, 초당 회복(세상 시간) — 11/28 본인 결정 0.5 → 0.2: 0.5면 6초에 3이 회복돼 비용 2인 강제 종료로 한 대를 영원히 꺼 둘 수 있었음 / 11/29 본인 0.2 → 0.1
    this.reset();
  }
  reset() { this.capacity = this.max; this.cooldowns = {}; this.log = []; }
  get max() { return this.skills.sysStat('max', this.baseMax); }
  stats(id) { return this.skills.resolve(HACKS[id]); }

  /** 이 대상에 이 해킹을 걸 수 있는가 → { ok, reason, stats } */
  check(id, target, ctx) {
    const def = HACKS[id], s = this.stats(id);
    if (ctx.allowed && !ctx.allowed.includes(id)) return { ok: false, reason: '이 시험실에서는 해킹 차단 — 보기·분석만', stats: s };   // 시험실별 제한 (1스테이지 = 전부 차단)
    if (!def.targets.includes(target.kind)) return { ok: false, reason: '이 대상에는 쓸 수 없음', stats: s };
    if (!target.reachable) return { ok: false, reason: target.why || '닿지 않음', stats: s };
    const b = def.blocked?.(target, ctx); if (b) return { ok: false, reason: b, stats: s };
    if ((this.cooldowns[id] ?? -1) > ctx.world) return { ok: false, reason: '재사용 대기', stats: s };
    if (this.capacity < s.cost) return { ok: false, reason: `처리 용량 부족 (${s.cost} 필요)`, stats: s };
    return { ok: true, reason: '', stats: s };
  }
  apply(id, target, ctx) {
    const c = this.check(id, target, ctx);
    if (!c.ok) return c;
    this.capacity -= c.stats.cost;
    if (c.stats.cooldown > 0) this.cooldowns[id] = ctx.world + c.stats.cooldown;
    const eff = HACKS[id].apply(target, c.stats, ctx);
    this.log.push({ t: +ctx.world.toFixed(2), hack: id, target: target.name, room: ctx.room });
    return { ...c, effect: eff };
  }
  update(worldDt) { this.capacity = Math.min(this.max, this.capacity + this.regen * worldDt); }
}
