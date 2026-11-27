// [MINE] 해킹 지속 시간 표시 (11/27 본인 요청): 꺼진 장치 위치에 원형 타이머 — 원이 12시 방향부터 시계 방향으로 사라지고, 가운데에 남은 시간.
//  · 남은 시간은 세상 시간 기준(해킹 모드에서는 세상이 0.1배로 흐르므로 숫자도 그만큼 천천히 줄어듦 = 판정과 같은 시간)
//  · 위치: 장치 중심 0.55 m 위를 화면에 투영(W09) — 해킹 모드의 대상 틀(장치 둘레)과 겹치지 않게 위로, 원 아래쪽 끝이 그 점. 화면 밖·카메라 뒤면 가장자리에 붙이고 방향 화살표 (노출 게이지와 같은 규칙)
//  · 원호: SVG 원의 선을 점선 길이(stroke-dasharray)로 남은 비율만큼만 그림. 시작점을 '사라진 길이'만큼 앞으로 밀어서(dashoffset 음수)
//    남은 호가 항상 12시에서 끝나게 → 사라지는 쪽이 12시에서 시계 방향으로 커짐
//  · 평소 화면은 검정(중립 정보), 해킹 모드는 주황
import * as THREE from 'three';

const v = new THREE.Vector3(), MX = 0.9, MY = 0.82, R = 18, C = 2 * Math.PI * R;

export class HackTimers {
  constructor() { this.root = document.getElementById('htimers'); this.items = new Map(); }
  item(dev, name) {
    let it = this.items.get(dev);
    if (!it) {
      const el = document.createElement('div'); el.className = 'htimer';
      el.innerHTML = `<svg viewBox="0 0 44 44"><circle class="tr" cx="22" cy="22" r="${R}"/><circle class="ar" cx="22" cy="22" r="${R}" transform="rotate(-90 22 22)"/></svg>`
        + '<span class="n"></span><span class="nm"></span>';
      this.root.appendChild(el);
      it = { el, arc: el.querySelector('.ar'), n: el.querySelector('.n'), nm: el.querySelector('.nm'), key: '', txt: '', name: '' };
      this.items.set(dev, it);
    }
    if (it.name !== name) { it.name = name; it.nm.textContent = name; }
    return it;
  }
  update(run, cam) {
    const W = innerWidth, H = innerHeight, w = run.clock.world;
    const on = run.started && !['clear', 'dead', 'over'].includes(run.mode);
    const live = new Set();
    if (on) for (const t of run.targets()) {
      const d = t.dev, left = d.offUntil - w;
      if (!(left > 0) || !d.offDur) continue;
      live.add(d);
      v.copy(t.center()); v.y += 0.55; v.project(cam);
      let x = v.x, y = v.y, edge = false;
      if (v.z > 1) { x = -x < 0 ? -MX : MX; y = THREE.MathUtils.clamp(-y, -MY, MY); edge = true; }
      const k = Math.max(Math.abs(x) / MX, Math.abs(y) / MY);
      if (edge || k > 1) { const s = 1 / Math.max(k, 1e-3); x *= s; y *= s; edge = true; }
      const arrow = !edge ? '' : Math.abs(x) / MX >= Math.abs(y) / MY ? (x < 0 ? '◀ ' : '▶ ') : (y > 0 ? '▲ ' : '▼ ');
      const it = this.item(d, arrow + t.name);
      it.el.hidden = false;
      it.el.style.transform = `translate(${((x * 0.5 + 0.5) * W).toFixed(1)}px, ${((-y * 0.5 + 0.5) * H).toFixed(1)}px) translate(-50%, -100%)`;
      const f = THREE.MathUtils.clamp(left / d.offDur, 0, 1), rem = f * C;
      const key = rem.toFixed(1);
      if (it.key !== key) { it.key = key; it.arc.style.strokeDasharray = `${rem.toFixed(2)} ${C.toFixed(2)}`; it.arc.style.strokeDashoffset = (-(C - rem)).toFixed(2); }
      const txt = left >= 10 ? left.toFixed(0) : left.toFixed(1);
      if (it.txt !== txt) { it.txt = txt; it.n.textContent = txt; }
      it.el.classList.toggle('low', left < 1.5);
    }
    for (const [d, it] of this.items) if (!live.has(d) && !it.el.hidden) it.el.hidden = true;
  }
}
