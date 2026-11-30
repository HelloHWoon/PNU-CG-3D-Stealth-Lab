// [MINE] 해킹 모드 대상 UI: 고른 대상을 화면에 투영해 둘레에 모서리 틀을 씌우고,
//   틀 왼쪽에 대상 정보 창, 오른쪽에 해킹 선택 창을 띄운다 (11/26 본인 요청: 사이버펑크 2077처럼 양옆 배치, 단 정보 = 왼쪽 / 해킹 = 오른쪽).
//   참고작에서는 '배치'만 가져옴 — 해킹 이름·아이콘·용량 막대 모양·글자는 쓰지 않음.
//  · 화면 위치: 대상 중심(월드) → 카메라 투영(클립) → NDC(−1..1) → CSS 픽셀  (W09 투영·뷰포트 변환)
//  · 틀 크기: 대상 반지름이 화면에서 차지하는 픽셀 = r / (거리 · tan(시야각/2)) · (화면 높이/2)
//  · 대상이 바뀌면 틀이 크게 열렸다 맞춰지고, 두 창이 틀에서 바깥쪽으로 펼쳐짐(CSS 애니메이션, 약 0.3초)
// 해킹 목록은 hack/defs.js의 HACK_ORDER 순서 그대로 — 해킹 종류가 늘면 여기는 고칠 필요 없음.
// 단말기(11/27 스캔): 정보 창만(연결된 문·접속 거리·스캔 진행), 해킹 창 없음, 틀·선은 청록(조작 가능한 것의 색)
import * as THREE from 'three';
import { HACKS, HACK_ORDER } from '../hack/defs.js';
import { CONFIG } from '../config.js';
import { L, tr } from '../i18n.js';
import { kbd, kbdRaw } from '../input/keymap.js';

const v = new THREE.Vector3();
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const PW_INFO = 250, PW_HACK = 290, GAP = 54, EDGE = 16;
// 창 크기 배율 (11/30 본인 요청: 정보 창·해킹 창과 글자를 크게) — 화면 높이 1080 px에서 1.3배, 화면이 작으면 함께 작아짐(0.8~1.5 × 1.3).
//  CSS 변수 --hs로 넘겨 글자·여백도 같은 배율 (style.css '해킹 창 배율')
const uiScale = () => Math.min(1.5, Math.max(0.8, innerHeight / 1080)) * 1.3;

export class HackPanel {
  constructor() {
    this.box = document.getElementById('tbox');
    this.info = document.getElementById('tinfo');
    this.hacks = document.getElementById('thacks');
    this.lineL = document.getElementById('tline');
    this.lineR = document.getElementById('tline2');
    this.els = [this.box, this.info, this.hacks, this.lineL, this.lineR];
    this.lastId = null; this.lastInfo = ''; this.lastHacks = '';
  }
  hide() { for (const el of this.els) el.hidden = true; this.lastId = null; }
  /** 단말기 정보 창: 연결된 문과 상태, 거리, 접속 방법, 스캔(0.5초 조준 유지 → 완료되면 바닥에 연결 경로) */
  termInfo(run, t, dist) {
    const T = t.term, d = t.door, open = run.doors.isOpen(d.id), near = dist <= T.range;
    const info = `<div class="cap"><span>${L('대상 정보', 'TARGET')}</span></div>`
      + `<div class="hd"><b>${esc(T.short)}</b><span>${esc(T.where ?? t.label)}</span></div>`   // 벽 패널은 기기 이름이 곧 종류라 둘째 칸에 위치
      + `<div class="kv"><span>${L('연결', 'Linked')}</span><em class="on">${esc(tr(d.name))}</em></div>`
      + `<div class="kv"><span>${L('상태', 'State')}</span><em class="${open ? 'on' : ''}">${tr(open ? d.verb.done : d.verb.closed)}</em></div>`
      + `<div class="kv"><span>${L('거리', 'Distance')}</span><em>${dist.toFixed(1)} m</em></div>`
      + `<div class="kv"><span>${L('접속', 'Access')}</span><em class="${near ? 'on' : ''}">${T.kind === 'keypad' ? (near ? L('해킹 모드 끄고 버튼 클릭', 'Exit hack mode, click buttons') : L(`${T.range} m 안에서 버튼 클릭`, `Click buttons within ${T.range} m`)) : near ? L(`해킹 모드 끄고 ${kbd('interact')}`, `Exit hack mode, ${kbd('interact')}`) : L(`${T.range} m 안에서 ${kbd('interact')}`, `${kbd('interact')} within ${T.range} m`)}</em></div>`
      + (t.dev.analyzed ? `<div class="kv"><span>${L('스캔', 'Scan')}</span><em class="on">${L('완료 · 바닥에 연결 경로', 'done · route on floor')}</em></div>`
        : `<div class="kv"><span>${L('스캔', 'Scan')}</span><em>${L('스캔 중', 'scanning')}</em></div><div class="meter an"><i style="width:${Math.min(100, (t.dev.aimT ?? 0) / CONFIG.hack.analyzeTime * 100).toFixed(0)}%"></i></div>`);
    if (info !== this.lastInfo) { this.info.innerHTML = info; this.lastInfo = info; }
  }

  update(run, cam) {
    const t = run.mode === 'hack' ? run.target : null;
    if (!t || run.hackMix < 0.9) { this.hide(); return; }
    const W = innerWidth, H = innerHeight, k = uiScale(), PI = PW_INFO * k, PH = PW_HACK * k, G = GAP * k;
    if (this.k !== k) { this.k = k; document.documentElement.style.setProperty('--hs', k.toFixed(3)); }
    v.copy(t.center()).project(cam);
    if (v.z > 1) { this.hide(); return; }                          // 카메라 뒤
    const x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
    const dist = cam.position.distanceTo(t.center());
    const rpx = Math.max(22, t.radius / (dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) * (H / 2) * 1.25);

    // 대상이 바뀌면 열림 애니메이션 다시
    if (t.id !== this.lastId) {
      for (const el of this.els) { el.classList.remove('open'); void el.offsetWidth; el.classList.add('open'); }
      this.lastId = t.id; this.lastInfo = this.lastHacks = ''; this.fresh = true;
    }
    const term = t.kind === 'terminal';
    for (const el of this.els) { el.hidden = false; el.classList.toggle('term', term); }
    // 해킹 차단 시험실(1스테이지, room.hacks = []): 해킹 창 자체를 띄우지 않음 — 정보 창(분석)만 (11/29 본인 요청)
    const noHack = run.room.hacks?.length === 0;
    if (term || noHack) { this.hacks.hidden = true; this.lineR.hidden = true; }
    this.box.classList.toggle('dim', !term && !t.reachable);
    Object.assign(this.box.style, { left: `${x - rpx}px`, top: `${y - rpx}px`, width: `${rpx * 2}px`, height: `${rpx * 2}px` });

    // 왼쪽 = 정보 창, 오른쪽 = 해킹 창. 화면 밖으로 나가면 가장자리에 붙임
    const ix = THREE.MathUtils.clamp(x - rpx - G - PI, EDGE, W - EDGE - PI);
    const hx = THREE.MathUtils.clamp(x + rpx + G, EDGE, W - EDGE - PH);
    const top = (h) => THREE.MathUtils.clamp(y - h * 0.35, EDGE, H - EDGE - h);
    Object.assign(this.info.style, { left: `${ix}px`, top: `${top(this.info.offsetHeight || 170 * k)}px`, width: `${PI}px` });
    Object.assign(this.hacks.style, { left: `${hx}px`, top: `${top(this.hacks.offsetHeight || 150 * k)}px`, width: `${PH}px` });
    const lx0 = ix + PI, lx1 = x - rpx, rx0 = x + rpx, rx1 = hx;
    Object.assign(this.lineL.style, { left: `${Math.min(lx0, lx1)}px`, top: `${y}px`, width: `${Math.max(0, lx1 - lx0)}px` });
    Object.assign(this.lineR.style, { left: `${Math.min(rx0, rx1)}px`, top: `${y}px`, width: `${Math.max(0, rx1 - rx0)}px` });

    if (term) { this.termInfo(run, t, dist); return; }
    // 정보 창 (왼쪽)
    const w = run.clock.world, off = t.dev.offUntil > w;
    const remain = off ? t.dev.offUntil - w : 0;
    const info = `<div class="cap"><span>${L('대상 정보', 'TARGET')}</span></div>`
      + `<div class="hd"><b>${esc(t.name)}</b><span>${esc(t.label)}</span></div>`
      + `<div class="kv"><span>${L('상태', 'State')}</span><em class="${off ? 'off' : 'on'}">${off ? L(`꺼짐 ${remain.toFixed(1)}초`, `off ${remain.toFixed(1)} s`) : L('감시 중', 'watching')}</em></div>`
      + (off ? `<div class="meter"><i style="width:${Math.min(100, remain / 6 * 100).toFixed(0)}%"></i></div>` : '')
      + `<div class="kv"><span>${L('거리', 'Distance')}</span><em>${dist.toFixed(1)} m</em></div>`
      + `<div class="kv"><span>${L('연결', 'Link')}</span><em class="${t.reachable ? 'on' : 'off'}">${t.reachable ? (t.blocked ? L(`벽 너머 · ${CONFIG.hack.range} m 안`, `through wall · within ${CONFIG.hack.range} m`) : L('직접 보임', 'in sight')) : esc(tr(t.why))}</em></div>`
      // 분석: 0.5초 조준 유지 → 완료되면 해킹 모드에서 이 장치의 감시 범위가 보임
      + (t.dev.analyzed ? `<div class="kv"><span>${L('분석', 'Analysis')}</span><em class="on">${L('완료 · 감시 범위 표시', 'done · coverage shown')}</em></div>`
        : `<div class="kv"><span>${L('분석', 'Analysis')}</span><em>${L('분석 중', 'analyzing')}</em></div><div class="meter an"><i style="width:${Math.min(100, (t.dev.aimT ?? 0) / CONFIG.hack.analyzeTime * 100).toFixed(0)}%"></i></div>`);
    if (info !== this.lastInfo) { this.info.innerHTML = info; this.lastInfo = info; }
    if (noHack) return;   // 해킹 차단 시험실: 정보 창만

    // 해킹 창 (오른쪽): 고른 줄은 채워진 띠, 쓸 수 없는 줄은 흐리게 + 이유
    const H0 = run.hack;
    const rows = run.hackList().map((id, i) => {
      const c = H0.check(id, t, run.hackCtx()), def = HACKS[id], sel = i === run.hackSel;
      return `<div class="hk${c.ok ? '' : ' no'}${sel ? ' sel' : ''}" style="animation-delay:${(0.06 * i + 0.12).toFixed(2)}s">`
        + `<span class="key">${i + 1}</span><span class="nm">${esc(tr(def.name))}</span><span class="cost">${L('용량', 'cost')} ${c.stats.cost}</span>`
        + `<span class="ds">${esc(def.describe(c.stats))}</span>`
        + (c.ok ? '' : `<span class="why">${esc(tr(c.reason))}</span>`) + '</div>';
    }).join('');
    // 틀은 대상이 바뀔 때 한 번만 만들고, 줄 목록·용량 글자만 바뀔 때 고침 (줄 등장 애니메이션은 열릴 때만)
    if (!this.hacks.firstChild || this.fresh) {
      this.hacks.innerHTML = `<div class="cap"><span>${L('해킹', 'HACKS')}</span><span class="capn"></span></div><div class="hks in"></div>`
        + `<div class="tip">${kbdRaw(L('휠', 'Wheel'))} ${L('고르기', 'select')} · ${kbd('interact')}·${L('클릭 실행', 'click to run')}</div>`;
    }
    const capn = this.hacks.querySelector('.capn'), list = this.hacks.querySelector('.hks');
    const ct = `${L('처리 용량', 'Capacity')} ${Math.floor(H0.capacity)} / ${H0.max}`;
    if (capn.textContent !== ct) capn.textContent = ct;
    if (rows !== this.lastHacks) { list.innerHTML = rows; this.lastHacks = rows; }
    if (this.fresh) { const id = this.lastId; setTimeout(() => { if (this.lastId === id) list.classList.remove('in'); }, 700); }
    this.fresh = false;
  }
}
