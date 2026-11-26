// [MINE] 해킹 모드 대상 정보 창: 고른 대상을 화면에 투영해 둘레에 모서리 틀을 씌우고, 옆에 정보와 적용할 해킹 목록을 띄운다.
//  · 화면 위치: 대상 중심(월드) → 카메라 투영(클립) → NDC(−1..1) → CSS 픽셀  (W09 투영·뷰포트 변환)
//  · 틀 크기: 대상 반지름이 화면에서 차지하는 픽셀 = r / (거리 · tan(시야각/2)) · (화면 높이/2)
//  · 대상이 바뀌면 틀이 크게 열렸다가 맞춰지고(0.12초), 창이 띠 단위로 깜빡이며 열린다(CSS 애니메이션)
// 해킹 목록은 hack/defs.js의 HACK_ORDER 순서 그대로 — 해킹 종류가 늘면 여기는 고칠 필요 없음.
import * as THREE from 'three';
import { HACKS, HACK_ORDER } from '../hack/defs.js';

const v = new THREE.Vector3();
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export class HackPanel {
  constructor() {
    this.box = document.getElementById('tbox');
    this.info = document.getElementById('tinfo');
    this.line = document.getElementById('tline');
    this.lastId = null; this.lastHTML = '';
  }
  hide() { this.box.hidden = this.info.hidden = this.line.hidden = true; this.lastId = null; }

  update(run, cam) {
    const t = run.mode === 'hack' ? run.target : null;
    if (!t || run.hackMix < 0.9) { this.hide(); return; }
    const W = innerWidth, H = innerHeight;
    v.copy(t.center()).project(cam);
    if (v.z > 1) { this.hide(); return; }                          // 카메라 뒤
    const x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
    const dist = cam.position.distanceTo(t.center());
    const rpx = Math.max(22, t.radius / (dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) * (H / 2) * 1.25);

    // 대상이 바뀌면 열림 애니메이션 다시
    if (t.id !== this.lastId) {
      for (const el of [this.box, this.info, this.line]) { el.classList.remove('open'); void el.offsetWidth; el.classList.add('open'); }
      this.lastId = t.id;
    }
    this.box.hidden = this.info.hidden = this.line.hidden = false;
    this.box.classList.toggle('dim', !t.reachable);
    Object.assign(this.box.style, { left: `${x - rpx}px`, top: `${y - rpx}px`, width: `${rpx * 2}px`, height: `${rpx * 2}px` });

    // 창은 틀 오른쪽(화면 밖으로 나가면 왼쪽)
    const pw = 300, gap = 46;
    const right = x + rpx + gap + pw < W - 16;
    const px = right ? x + rpx + gap : x - rpx - gap - pw;
    const py = THREE.MathUtils.clamp(y - 60, 16, H - 220);
    Object.assign(this.info.style, { left: `${px}px`, top: `${py}px`, width: `${pw}px` });
    const lx0 = right ? x + rpx : x - rpx, lx1 = right ? px : px + pw;
    Object.assign(this.line.style, { left: `${Math.min(lx0, lx1)}px`, top: `${y}px`, width: `${Math.abs(lx1 - lx0)}px` });

    // 내용
    const w = run.clock.world, off = t.dev.offUntil > w;
    const rows = HACK_ORDER.map((id, i) => {
      const c = run.hack.check(id, t, { world: w }), def = HACKS[id];
      return `<div class="hk ${c.ok ? '' : 'no'}"><span class="key">${i + 1}</span><span class="nm">${esc(def.name)}</span>`
        + `<span class="ds">${esc(def.describe(c.stats))} · 용량 ${c.stats.cost}</span>`
        + (c.ok ? '' : `<span class="why">${esc(c.reason)}</span>`) + '</div>';
    }).join('');
    const html = `<div class="hd"><b>${esc(t.name)}</b><span>${esc(t.label)}</span></div>`
      + `<div class="kv"><span>상태</span><em class="${off ? 'off' : 'on'}">${off ? `꺼짐 ${(t.dev.offUntil - w).toFixed(1)}초` : '감시 중'}</em></div>`
      + `<div class="kv"><span>거리</span><em>${dist.toFixed(1)} m</em></div>`
      + `<div class="kv"><span>연결</span><em class="${t.reachable ? 'on' : 'off'}">${t.reachable ? '직접 보임' : esc(t.why)}</em></div>`
      + `<div class="hks">${rows}</div><div class="tip">[E] 또는 숫자 키로 적용</div>`;
    if (html !== this.lastHTML) { this.info.innerHTML = html; this.lastHTML = html; }
  }
}
