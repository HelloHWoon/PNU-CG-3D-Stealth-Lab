// [MINE] 스킬 트리 (데이터와 계산만 — 화면은 나중, 요구사항 5-9).
// ※ 확장용 뼈대 (11/30 본인 결정 '추후 개발 여지로 남김'): 지금 게임에는 노드를 여는(unlock) 화면·조건이 없어서 해킹 수치는 항상 기본값 그대로 통과한다.
//   새 기능을 붙일 때: 스테이지 통과 보상 등에서 HackSystem.skills.unlock(id)를 부르면 resolve·sysStat이 그대로 반영됨 (hack/system.js).
// 노드: requires(먼저 열어야 할 노드), mods(어느 해킹의 어느 수치를 얼마나), unlock(새 해킹 열기), sys(처리 용량 등 시스템 수치)
export const SKILLS = [
  { id: 'shutdown-1', name: '종료 시간 +2초', requires: [], mods: [{ hack: 'shutdown', stat: 'duration', add: 2 }] },
  { id: 'capacity-1', name: '처리 용량 +2', requires: [], sys: [{ stat: 'max', add: 2 }] },
  { id: 'shutdown-2', name: '종료 비용 −1', requires: ['shutdown-1'], mods: [{ hack: 'shutdown', stat: 'cost', add: -1 }] },
];

export class SkillTree {
  constructor() { this.unlocked = new Set(); }
  canUnlock(id) { const n = SKILLS.find(s => s.id === id); return !!n && !this.unlocked.has(id) && n.requires.every(r => this.unlocked.has(r)); }
  unlock(id) { if (this.canUnlock(id)) this.unlocked.add(id); }
  nodes() { return SKILLS.filter(s => this.unlocked.has(s.id)); }
  /** 해킹 하나의 최종 수치 = 기본값 + 열린 노드의 더하기 합 (cost도 같은 방식) */
  resolve(def) {
    const out = { ...def.stats, cost: def.cost, cooldown: def.cooldown };
    for (const n of this.nodes()) for (const m of n.mods || []) if (m.hack === def.id) out[m.stat] = (out[m.stat] ?? 0) + m.add;
    out.cost = Math.max(0, out.cost);
    return out;
  }
  sysStat(stat, base) { let v = base; for (const n of this.nodes()) for (const m of n.sys || []) if (m.stat === stat) v += m.add; return v; }
}
