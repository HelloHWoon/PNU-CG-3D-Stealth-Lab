// [MINE] 단말기 정보 표시 (11/27 본인 요청: '단말기를 바라보면 무엇과 상호작용하는 단말기인지').
//  · 1인칭: 단말기를 바라보면(7 m 안, 직접 보임 — game/test.js aimTerminal) 단말기 화면 둘레 괄호 + 꼬리표 '관리실 문 열기 / 단말기 T-1'.
//    2.6 m 안이면 [E], 멀면 '가까이'. 동시에 연결된 문 둘레에 청록 모서리 틀 + 이름(벽 너머면 점선, 화면 밖이면 가장자리 화살표)
//    → 단말기를 누르기 전에 '이걸 누르면 저기가 열린다'를 화면 위치로 보여 줌
//  · 해킹 모드(정보 층): 모든 단말기와 문에 작은 꼬리표 + 단말기 → 문 연결 점선 (벽 너머 포함)
//  평소 화면 UI를 늘리지 않는 원칙(설계 기록 148번)에 맞춰, 1인칭에서는 '바라볼 때만' 나타남.
//  화면 위치: 월드 → 카메라 투영(NDC) → CSS 픽셀 (W09 투영·뷰포트 변환), 크기 = 실제 크기 / (거리 · tan(시야각/2)) · (화면 높이/2)
import * as THREE from 'three';
import { segmentHitsBox } from '../stealth/detect.js';

const v = new THREE.Vector3(), eye = new THREE.Vector3();
const px = (n) => `${Math.round(n)}px`;
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
function setHTML(el, s) { if (el._h !== s) { el._h = s; el.innerHTML = s; } }
function setHidden(el, h) { if (el.hidden !== h) el.hidden = h; }

/** 꼬리표가 화면 좌우 가장자리에서 잘리지 않게 (가운데 정렬 기준) */
const clampX = (x, el) => { const w = (el.offsetWidth || 80) / 2 + 6; return Math.min(innerWidth - w, Math.max(w, x)); };
/** 월드 점 → 화면 { x, y, front } (front = 카메라 앞) */
function toScreen(p, cam) {
  v.copy(p).project(cam);
  const front = v.z < 1;
  return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, front };
}

export class TerminalInfo {
  constructor() {
    this.tp = document.getElementById('tprompt');
    this.tpLabel = this.tp.querySelector('.tpl'); this.tpBox = this.tp.querySelector('.tpb');
    this.door = document.getElementById('tdoor');
    this.doorBox = this.door.querySelector('.fb'); this.doorTag = this.door.querySelector('.tg');
    this.tags = document.getElementById('ttags');
    this.links = document.getElementById('tlinks');
    this.pool = [];
  }

  update(run, cam, { hack, dead }) {
    const t = run.target, room = run.room;
    const aim = !hack && !dead && run.mode === 'fp' && t?.type === 'terminal' ? t : null;
    this.prompt(run, cam, aim);
    this.doorFrame(run, cam, aim);
    this.hackTags(run, cam, hack && run.hackMix > 0.9 && !dead);
  }

  // ---- 1인칭: 바라본 단말기의 괄호 + 꼬리표 ----
  prompt(run, cam, aim) {
    setHidden(this.tp, !aim);
    if (!aim) return;
    const T = aim.term, door = run.doors.byId[T.opens];
    v.copy(T.pos).addScaledVector(T.face, -0.03); v.y = 1.22;   // 단말기 화면 중심
    const dist = cam.position.distanceTo(v), s = toScreen(v, cam);
    if (!s.front) return;
    const k = (innerHeight / 2) / (dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    const bw = Math.max(44, 0.62 * k), bh = Math.max(30, 0.42 * k);
    Object.assign(this.tpBox.style, { left: px(s.x - bw / 2), top: px(s.y - bh / 2), width: px(bw), height: px(bh) });
    Object.assign(this.tpLabel.style, { left: px(s.x), top: px(s.y - bh / 2 - 14) });
    const open = door && run.doors.isOpen(door.id), name = door?.name ?? '연결 없음', vb = door?.verb ?? { act: '', done: '' };
    const html = open ? `${esc(name)} · ${vb.done}<small>단말기 ${esc(T.short)}</small>`
      : aim.near ? `<b>[E]</b>${esc(name)} ${vb.act}<small>단말기 ${esc(T.short)}</small>`
      : `${esc(name)} ${vb.act}<small>단말기 ${esc(T.short)} · 가까이 가서 [E]</small>`;
    setHTML(this.tpLabel, html);
    this.tp.classList.toggle('done', !!open);
    this.tp.classList.toggle('far', !open && !aim.near);
  }

  // ---- 1인칭: 바라본 단말기에 연결된 문 둘레 틀 ----
  doorFrame(run, cam, aim) {
    const door = aim && run.doors.byId[aim.term.opens];
    const show = !!door && !run.doors.isOpen(door.id);
    setHidden(this.door, !show);
    if (!show) return;
    // 문 상자의 8 꼭짓점을 투영해 화면 사각형 (카메라 뒤 점이 있으면 가운데 한 점으로 방향만)
    const c = door.center, h = door.half;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, behind = false;
    for (let i = 0; i < 8; i++) {
      v.set(c.x + (i & 1 ? h.x : -h.x), c.y + (i & 2 ? h.y : -h.y), c.z + (i & 4 ? h.z : -h.z)).project(cam);
      if (v.z >= 1) { behind = true; break; }
      const sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    const W = innerWidth, H = innerHeight, M = 28;
    const off = behind || x1 < 0 || x0 > W || y1 < 0 || y0 > H;
    // 문이 직접 보이는가 (문 판 앞쪽 점까지 광선이 다른 상자에 막히는가 — 문 자신은 뺌)
    cam.getWorldPosition(eye);
    const ax = h.x < h.z ? 'x' : 'z', front = c.clone(); front[ax] += Math.sign(eye[ax] - c[ax]) * 0.35;   // 문 판에서 카메라 쪽으로 35 cm 앞 점
    const hidden = run.room.colliders.some(b => segmentHitsBox(eye, front, b, 0.02));
    this.door.classList.toggle('behind', hidden);
    this.door.classList.toggle('off', off);
    let arrow = '';
    if (off) {   // 화면 밖: 가장자리에 붙인 작은 틀 + 방향 화살표 (카메라 뒤 점은 투영하면 x·y가 뒤집히므로 되돌림)
      v.copy(c).project(cam);
      let nx = v.x, ny = v.y; if (v.z >= 1) { nx = -nx; ny = -ny; if (Math.abs(nx) < 0.2) nx = nx < 0 ? -1 : 1; }
      const m = Math.max(Math.abs(nx) / 0.9, Math.abs(ny) / 0.82, 1e-6);
      const sx = (nx / m * 0.5 + 0.5) * W, sy = (-ny / m * 0.5 + 0.5) * H;
      x0 = sx - 18; x1 = sx + 18; y0 = sy - 18; y1 = sy + 18;
      arrow = Math.abs(nx / m) >= Math.abs(ny / m) ? (nx > 0 ? '▶ ' : '◀ ') : (ny > 0 ? '▲ ' : '▼ ');
    } else {
      x0 = Math.max(M, x0 - 6); y0 = Math.max(M, y0 - 6); x1 = Math.min(W - M, x1 + 6); y1 = Math.min(H - M, y1 + 6);
    }
    Object.assign(this.doorBox.style, { left: px(x0), top: px(y0), width: px(Math.max(24, x1 - x0)), height: px(Math.max(24, y1 - y0)) });
    setHTML(this.doorTag, `${arrow}${esc(door.name)}${hidden ? ' <small>벽 너머</small>' : ''}`);
    // 이름표는 틀 위. 단말기 꼬리표와 겹치면 틀 아래로 (문이 단말기 바로 뒤에 보일 때)
    const tw = this.doorTag.offsetWidth || 90, th = this.doorTag.offsetHeight || 20, cxm = (x0 + x1) / 2;
    const L = this.tp.hidden ? null : this.tpLabel.getBoundingClientRect();
    const overlap = (top) => L && cxm - tw / 2 < L.right && cxm + tw / 2 > L.left && top < L.bottom && top + th > L.top;
    const below = overlap(y0 - 6 - th);
    this.doorTag.classList.toggle('below', !!below);
    const tx = THREE.MathUtils.clamp(cxm, tw / 2 + 8, W - tw / 2 - 8);   // 화면 가장자리에서 잘리지 않게
    Object.assign(this.doorTag.style, { left: px(tx), top: px(Math.max(th + 8, below ? y1 + 6 : y0 - 6)) });
  }

  // ---- 해킹 모드: 모든 단말기·문 꼬리표 + 연결 점선 ----
  tag(i) {
    let el = this.pool[i];
    if (!el) { el = document.createElement('div'); el.className = 'ttag'; this.tags.appendChild(el); this.pool[i] = el; }
    return el;
  }
  hackTags(run, cam, on) {
    if (!on) { for (const el of this.pool) setHidden(el, true); setHTML(this.links, ''); return; }
    const room = run.room, D = run.doors;
    let n = 0, lines = '';
    const next = run.nextTerminal();
    for (const T of room.terminals) {
      v.copy(T.pos); v.y = 1.55;
      const a = toScreen(v, cam), door = D.byId[T.opens];
      const el = this.tag(n++), done = door && D.isOpen(door.id);
      setHidden(el, !a.front);
      if (!a.front) continue;
      el.className = `ttag term${done ? ' done' : ''}${T === next ? ' next' : ''}`;
      Object.assign(el.style, { left: px(clampX(a.x, el)), top: px(a.y) });
      setHTML(el, `<b>${esc(T.short)}</b>${door ? ` → ${esc(door.name)}` : ''}${done ? ' <small>사용함</small>' : ''}`);
      if (door && !done) {   // 단말기 → 문 연결 점선 (둘 다 카메라 앞일 때만)
        const b = toScreen(door.center, cam);
        if (b.front) lines += `<line x1="${a.x.toFixed(0)}" y1="${a.y.toFixed(0)}" x2="${b.x.toFixed(0)}" y2="${b.y.toFixed(0)}"/>`;
      }
    }
    for (const d of D.list) {
      v.copy(d.center); v.y += d.half.y + 0.25;
      const a = toScreen(v, cam), el = this.tag(n++), open = D.isOpen(d.id);
      setHidden(el, !a.front);
      if (!a.front) continue;
      el.className = `ttag door${open ? ' done' : ''}`;
      Object.assign(el.style, { left: px(clampX(a.x, el)), top: px(a.y) });
      setHTML(el, `${esc(d.name)} <small>${open ? d.verb.done : d.verb.closed}</small>`);
    }
    for (let i = n; i < this.pool.length; i++) setHidden(this.pool[i], true);
    setHTML(this.links, lines);
  }
}
