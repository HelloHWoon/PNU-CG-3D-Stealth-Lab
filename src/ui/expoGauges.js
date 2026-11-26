// [MINE] 감시 장치마다 노출 게이지: 장치(CCTV·드론) 위 0.5 m 지점을 화면에 투영해 작은 막대를 띄운다 (11/26 본인 요청).
//  · 화면 위치: 월드 → 카메라 투영(NDC) → CSS 픽셀 (W09 투영·뷰포트 변환, 해킹 창과 같은 계산)
//  · 화면 밖·카메라 뒤에 있으면 화면 가장자리에 붙여 '어느 쪽에서 보고 있는지'를 알려 줌
//    (카메라 뒤의 점은 투영하면 x·y 부호가 뒤집히므로 되돌린 뒤 왼쪽·오른쪽 가장자리로)
//  · 게이지가 0이면 숨김. 장치 수만큼 요소를 한 번 만들고 다시 씀(매 프레임 DOM 생성 없음)
import * as THREE from 'three';

const v = new THREE.Vector3(), UP = 0.5, MX = 0.9, MY = 0.82;

export class ExpoGauges {
  constructor() {
    this.root = document.getElementById('gauges');
    this.items = [];
  }
  item(i, name) {
    let it = this.items[i];
    if (!it) {
      const el = document.createElement('div'); el.className = 'gauge'; el.hidden = true;
      el.innerHTML = '<span class="nm"></span><div class="gb"><i></i></div>';
      this.root.appendChild(el);
      it = this.items[i] = { el, nm: el.querySelector('.nm'), fill: el.querySelector('i'), name: '', w: '', cls: '' };
    }
    if (it.name !== name) { it.name = name; it.nm.textContent = name; }
    return it;
  }
  update(run, lights, cam) {
    const W = innerWidth, H = innerHeight, on = run.started && run.mode !== 'clear';
    lights.forEach((L, i) => {
      const e = on ? run.expoBy[i] ?? 0 : 0;
      if (e < 0.004) { const it = this.items[i]; if (it && !it.el.hidden) it.el.hidden = true; return; }
      v.copy(L.src.g.position); v.y += UP; v.project(cam);
      let x = v.x, y = v.y, edge = false;
      // 카메라 뒤: 좌우만 의미가 있으므로(돌아야 할 방향) 왼쪽·오른쪽 가장자리에 붙임
      if (v.z > 1) { x = -x < 0 ? -MX : MX; y = THREE.MathUtils.clamp(-y, -MY, MY); edge = true; }
      const k = Math.max(Math.abs(x) / MX, Math.abs(y) / MY);
      if (edge || k > 1) { const s = 1 / Math.max(k, 1e-3); x *= s; y *= s; edge = true; }   // 가장자리로 밀기
      // 가장자리에 붙었으면 이름 앞에 방향 화살표 (장치가 그쪽에 있음)
      const arrow = !edge ? '' : Math.abs(x) / MX >= Math.abs(y) / MY ? (x < 0 ? '◀ ' : '▶ ') : (y > 0 ? '▲ ' : '▼ ');
      const it = this.item(i, arrow + L.name);
      it.el.hidden = false;
      it.el.style.transform = `translate(${((x * 0.5 + 0.5) * W).toFixed(1)}px, ${((-y * 0.5 + 0.5) * H).toFixed(1)}px) translate(-50%, -100%)`;
      const w = `${(e * 100).toFixed(1)}%`; if (it.w !== w) { it.w = w; it.fill.style.width = w; }
      const cls = `gauge${edge ? ' edge' : ''}${e > 0.7 ? ' hot' : ''}`; if (it.cls !== cls) { it.cls = cls; it.el.className = cls; }
    });
  }
}
