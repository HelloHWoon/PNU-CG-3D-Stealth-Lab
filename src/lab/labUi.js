// [MINE] 실험실 화면 두 개 (11/30 본인 구상): 교탁의 '원리 노트'(펼친 책) / 조작 기계 '조정 콘솔'
//  · 원리 노트: 화면 가득 두 쪽짜리 책. 왼쪽 = 목차·한 줄 직관·설명·식·수업 연결, 오른쪽 = 그림(SVG) + [이 원리 켜고 보기].
//    펼친 동안 세상 시간이 멈춤(읽다가 들키지 않게). 고르면 책이 닫히고, 그 원리의 3D 표시·숫자 카드가 켜진 채 방을 돌아다님 (lab/principles.js)
//  · 조정 콘솔: 화면 오른쪽에 붙은 조작판 — 3D 화면은 그대로 보이고 시간도 흐름(카메라 회전·드론 변화를 보며 조절). 탭: 빛·그림자 / 발각 판정 /
//    부피광·SSAO / 렌더 / 장치·해킹 / 측정(fps·패스별 GPU 시간·30초 측정 — 개발용 성능 표시(F3, 주소 ?dev)가 없는 배포 판에서도 씀)
//  · 둘 다 마우스 잠금을 풀고 커서로 조작, 닫기 = Esc · E · [닫기] (콘솔은 3D 화면 클릭으로도)
//  · 한국어만 (11/30 본인 결정 — 원리 설명은 분량이 많음)
import { TOPICS } from './principles.js';

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// ---- 원리 노트 내용 ----
const SVG = {
  light: `<svg viewBox="0 0 320 220"><g fill="none" stroke="#151515" stroke-width="1.6">
    <rect x="18" y="26" width="34" height="22" fill="#151515"/><path d="M52 37 L300 150 M52 37 L190 205" stroke="#d3121b"/><path d="M52 37 L262 168 M52 37 L214 196" stroke="#ff6a3d" stroke-dasharray="4 4"/>
    <path d="M52 37 L250 186" stroke="#151515" stroke-dasharray="2 5"/><path d="M10 205 H310"/>
    <circle cx="236" cy="168" r="5" fill="#d3121b" stroke="none"/><path d="M52 37 L236 168" stroke="#151515"/>
    <circle cx="96" cy="150" r="5" fill="#777" stroke="none"/></g>
    <g font-size="12" fill="#151515"><text x="60" y="24">감시 카메라</text><text x="244" y="164">p (원뿔 안)</text><text x="104" y="146" fill="#777">원뿔 밖</text>
    <text x="150" y="98" fill="#d3121b">바깥 각</text><text x="120" y="132" fill="#ff6a3d">안쪽 각</text><text x="92" y="76">θ</text><text x="210" y="216">바닥</text></g></svg>`,
  shadow: `<svg viewBox="0 0 320 220"><g fill="none" stroke="#151515" stroke-width="1.6">
    <rect x="16" y="20" width="30" height="20" fill="#151515"/><path d="M46 30 L160 120" stroke="#d3121b"/><rect x="150" y="104" width="34" height="96" fill="#e9e8e3"/>
    <path d="M160 120 L250 194" stroke="#777" stroke-dasharray="4 4"/><path d="M8 200 H312"/><circle cx="250" cy="196" r="5" fill="#4fe3ea" stroke="#151515"/>
    <rect x="60" y="150" width="70" height="44" fill="#fff"/><path d="M60 172 H130" stroke="#ccc"/></g>
    <g font-size="12" fill="#151515"><text x="52" y="18">빛 = 깊이 지도를 찍는 카메라</text><text x="190" y="112">기둥</text><text x="226" y="186">p</text>
    <text x="64" y="166">지도: 기둥 0.62</text><text x="64" y="188">내 깊이: 0.81</text><text x="236" y="140" fill="#777">0.81 &gt; 0.62</text><text x="236" y="156" fill="#777">→ 그림자</text></g></svg>`,
  detect: `<svg viewBox="0 0 320 220"><g fill="none" stroke="#151515" stroke-width="1.6">
    <rect x="16" y="18" width="30" height="20" fill="#151515"/><rect x="236" y="70" width="34" height="128" rx="8" fill="#fff"/>
    <rect x="150" y="150" width="46" height="50" fill="#e9e8e3"/><path d="M8 200 H312"/>
    <path d="M46 28 L253 92" stroke="#d3121b"/><path d="M46 28 L253 140" stroke="#d3121b"/><path d="M46 28 L150 165" stroke="#d3121b"/><path d="M150 165 L253 186" stroke="#777" stroke-dasharray="4 4"/>
    <circle cx="253" cy="92" r="5" fill="#d3121b" stroke="none"/><circle cx="253" cy="140" r="5" fill="#d3121b" stroke="none"/><circle cx="253" cy="186" r="5" fill="#fff"/></g>
    <g font-size="12" fill="#151515"><text x="276" y="96">머리 ●</text><text x="276" y="144">가슴 ●</text><text x="276" y="190">발 ○</text><text x="150" y="146">상자</text>
    <text x="40" y="214">보인 점 2 / 3 → 게이지가 차는 속도</text></g></svg>`,
  render: `<svg viewBox="0 0 320 220"><g font-size="11.5" fill="#151515">${['그림자 맵', '사전 (깊이·법선)', 'SSAO', '장면 (HDR)', '부피광', '해킹 모드', '합성 → 화면'].map((t, i) =>
    `<rect x="${20 + (i % 2) * 150}" y="${12 + Math.floor(i / 2) * 50}" width="132" height="34" fill="${i === 5 ? '#fff' : '#e9e8e3'}" stroke="#151515" ${i === 5 ? 'stroke-dasharray="4 3"' : ''}/>`
    + `<text x="${30 + (i % 2) * 150}" y="${34 + Math.floor(i / 2) * 50}">${i + 1}. ${t}</text>`).join('')}
    <path d="M152 29 H170 M102 46 V62 M152 79 H170 M102 96 V112 M152 129 H170 M102 146 V162" stroke="#151515" fill="none"/></g></svg>`,
};
const PAGES = {
  light: {
    lead: '감시 카메라는 손전등이다. 빛이 닿는 곳 = 카메라가 보는 곳.',
    body: ['감시 카메라의 감시 범위를 빨간 스포트라이트로 그린다. 한 점이 빛을 받으려면 ① 원뿔 안에 있고 ② 감시 거리 안이며 ③ 카메라와 그 점 사이를 상자가 가리지 않아야 한다.',
      '원뿔 안인지는 각도를 직접 재지 않고, 빛 방향과 \'빛 → 점\' 방향의 내적(cos θ)을 바깥 각의 cos과 비교한다. 바깥 각과 안쪽 각 사이에서는 smoothstep으로 부드럽게 흐려진다.',
      '발각 판정(CPU)도 화면(GPU)과 같은 세 조건을 쓴다. 그래서 빨간 빛 밖 = 안 보임이 항상 성립한다.'],
    eq: 'cos θ = 빛 방향 · (점 − 빛)/거리\n원뿔 = smoothstep(cos 바깥, cos 안쪽, cos θ)\n받은 빛 = 세기 × 원뿔 × cos(입사각) ÷ 거리²',
    show: ['빨간 선 = 원뿔 바깥 각, 주황 = 안쪽 각', '흰 십자 = 조준점(화면 가운데가 닿은 표면)', '카드: 카메라마다 ① 각 비교 ② 거리 ③ 가림, 받은 빛 숫자'],
    try: '조정 콘솔 → 빛·그림자에서 원뿔 각·가장자리 폭·감시 거리를 바꿔 보기',
    lecture: 'W12 조명 — 스포트라이트(원뿔·cos 비교)와 거리 감쇠(1/d²), 람베르트 확산 / W07 벡터 내적',
  },
  shadow: {
    lead: '빛의 자리에서 사진을 찍듯 \'가장 가까운 표면까지의 깊이\'를 지도로 남긴다. 내 깊이가 더 깊으면 그림자.',
    body: ['감시 빛마다 빛 위치에 카메라를 놓고 장면의 깊이만 그린다(그림자 맵). 이 지도의 한 칸에는 그 방향에서 빛이 처음 부딪힌 표면의 깊이가 적혀 있다.',
      '화면의 한 점을 빛 카메라로 투영해 지도 좌표 (u, v)와 내 깊이를 구하고, 지도에 적힌 깊이와 비교한다. 내 깊이가 더 크면 빛과 나 사이에 무언가 있다 = 그림자 = 사각지대.',
      '깊이를 그대로 비교하면 표면이 자기 자신을 가려 줄무늬(그림자 여드름)가 생겨, 작은 여유(바이어스)를 빼고 비교한다. 경계는 이웃 칸 결과를 섞어(PCF) 부드럽게 한다.'],
    eq: '(u, v, 내 깊이) = 빛 투영 × 빛 뷰 × 점\n빛 받음 ⇔ 내 깊이 − 바이어스 ≤ 지도[u, v]',
    show: ['카드 왼쪽 = 고른 빛 시점의 깊이 지도(밝음 = 가까움), 원 = 조준점이 투영된 자리', '청록 선 = 빛 카메라가 담는 범위(절두체)', '카드: 내 깊이·지도 깊이 비교와 판정(광선–상자) 결과'],
    try: '조정 콘솔 → 바이어스 0으로(줄무늬), 크게(그림자가 떠 보임), 그림자 맵 해상도 256(계단)',
    lecture: 'W09 투영·뷰잉 변환(빛 = 또 하나의 카메라) / W10 깊이 버퍼(Z-버퍼)와 깊이 비교 / W12 그림자',
  },
  detect: {
    lead: '몸을 점 몇 개로 보고, 빛이 비추는 점의 비율만큼 게이지가 찬다.',
    body: ['로봇 몸에 발·가슴·머리 높이의 표본점을 두고, 카메라마다 \'이 빛이 이 점을 비추는가\'를 ①의 세 조건(원뿔·거리·광선–상자 가림)으로 따진다.',
      '보인 비율이 클수록 그 카메라의 게이지가 빨리 차고, 안 보이면 천천히 빠진다. 게이지는 카메라마다 따로라 어느 카메라에 들키는지 알 수 있다. 하나라도 가득 차면 발각.',
      '앉으면 키가 줄어 표본점도 함께 내려간다 → 낮은 상자 뒤에 몸 전체가 숨는다. 해킹 모드에서는 세상 시간이 느려져 게이지도 느리게 찬다.'],
    eq: '보인 비율 a = 비춰진 점 수 ÷ 점 수\n게이지 += 세상 시간 × 증가 계수 × (0.35 + a)\n안 보이면 게이지 −= 세상 시간 × 감소 계수',
    show: ['청록 십자 = 내 몸의 표본점', '빨간 선 = 그 점을 비추는 빛, 회색 = 상자가 가림', '카드: 카메라마다 표본 ●○, 보인 비율, 게이지 변화'],
    try: '조정 콘솔 → 발각 판정에서 표본점 1점·5점, 발각 끄기를 켜고 빛 앞에서 앉았다 일어서기',
    lecture: 'W09 광선(광선–상자 교차, 슬랩 방법) / ①과 같은 원뿔 판정 — 화면과 판정이 같은 규칙',
  },
  render: {
    lead: '한 프레임은 정해진 순서의 그리기 단계(패스)다. 단계마다 시간을 재서 16.7 ms(60 fps) 안에 맞춘다.',
    body: ['그림자 맵 → 사전 패스(깊이·법선, 반해상도) → SSAO(구석 그늘) → 장면(HDR, MSAA) → 부피광(빛줄기) → 해킹 모드일 때 테두리 → 합성(톤 매핑) 순서로 그린다.',
      '빛 컬링: 빛 원뿔을 감싸는 구가 화면 절두체 밖이면 그 빛이 닿는 화소가 하나도 없으므로, 그 빛의 그림자 맵·조명·부피광을 건너뛴다(판정은 그대로).',
      '깊이 사전 패스: 깊이만 먼저 그려 두면, 가려질 화소의 비싼 조명 계산을 장면 패스에서 건너뛸 수 있다.'],
    eq: '프레임 시간 = Σ 패스별 GPU 시간 ≤ 16.7 ms\n빛 그림 ⇔ 감싸는 구 ∩ 화면 절두체 ≠ ∅',
    show: ['카드: fps와 패스별 GPU 시간 막대(이 브라우저가 지원할 때)', '구(원 두 개) = 빛 원뿔을 감싸는 구 — 청록 = 그림, 어두운 빨강 = 건너뜀', '뒤돌아 빛을 화면 밖으로 보내면 건너뜀으로 바뀜'],
    try: '조정 콘솔 → 렌더(3D 해상도·MSAA·깊이 사전 패스·빛 컬링) 바꾸고 측정 탭에서 30초 측정',
    lecture: 'W09 투영 절두체 / W10 깊이 버퍼·가시성 / 렌더 타깃(다중 패스)',
  },
};

export class LabUI {
  /** ctx = { run, params, principles, bench, settingLabel(), onClose(), getView() → 관제 카메라 dev, fps() } */
  constructor(ctx) {
    this.ctx = ctx; this.kind = null; this.page = 'light'; this.tab = 'light'; this.prev = null;
    this.book = document.getElementById('labBook'); this.desk = document.getElementById('labConsole');
    this.book.addEventListener('click', (e) => this.onBook(e));
    this.desk.addEventListener('click', (e) => this.onDesk(e));
    this.desk.addEventListener('input', (e) => this.onInput(e));
    this.desk.addEventListener('pointerdown', (e) => { if (e.target.matches('input[type=range], button[data-v], button[data-t]')) this.prev = this.ctx.params.values(); });   // '이전 ↔ 지금'용
    this.measT = 0;
  }
  get isOpen() { return !!this.kind; }
  get frozen() { return this.kind === 'book'; }   // 원리 노트를 펼친 동안 세상 멈춤
  open(kind) {
    this.kind = kind; this.ctx.run.labBusy = true;
    document.exitPointerLock?.();
    document.body.classList.add('labui');
    if (kind === 'book') { this.renderBook(); this.book.hidden = false; }
    else { this.renderDesk(); this.desk.hidden = false; }
  }
  /** how = 'esc'이면 Esc로 닫음 → main.js가 마우스를 다시 잠그지 않고 '클릭하면 계속'으로 기다림 (12/1 버그 수정, 설계 기록 200번) */
  close(how = '') {
    if (!this.kind) return;
    if (this.ctx.run.viewing?.lab) this.ctx.run.exitView();
    this.kind = null; this.ctx.run.labBusy = false;
    this.book.hidden = true; this.desk.hidden = true; document.body.classList.remove('labui');
    this.ctx.onClose(how);
  }
  /** 실험실을 나감(다른 방·메인 화면): 화면 닫고, 원리 표시 끄고, 바꾼 값 모두 되돌림 */
  leave() { this.close(); this.ctx.principles.setTopic(null); this.ctx.params.restore(); this.prev = null; }

  // ---- 원리 노트 ----
  renderBook() {
    const P = PAGES[this.page], on = this.ctx.principles.topic;
    const toc = Object.entries(TOPICS).map(([k, t], i) => `<button type="button" data-page="${k}" class="${k === this.page ? 'on' : ''}">${i + 1}. ${t}${on === k ? ' <i>켜짐</i>' : ''}</button>`).join('');
    this.book.innerHTML = `<div class="bk">
      <div class="pg l"><div class="bt">원리 노트 <span>· 시험 개체 R-07 관찰 기록</span></div><div class="toc">${toc}</div>
        <h2>${this.pageNo()}. ${TOPICS[this.page]}</h2><p class="lead">${esc(P.lead)}</p>${P.body.map(t => `<p>${esc(t)}</p>`).join('')}
        <div class="eq">${esc(P.eq).replace(/\n/g, '<br>')}</div><div class="lec"><b>수업 연결</b> ${esc(P.lecture)}</div></div>
      <div class="pg r"><div class="fig">${SVG[this.page]}</div>
        <div class="sh"><b>켜면 방 안에 보이는 것</b><ul>${P.show.map(t => `<li>${esc(t)}</li>`).join('')}</ul><p class="try"><b>해 볼 것</b> ${esc(P.try)}</p></div>
        <div class="bb"><button type="button" data-act="show" class="pri">이 원리 켜고 보기</button>${on ? '<button type="button" data-act="off">원리 표시 끄기</button>' : ''}<button type="button" data-act="close">닫기</button>
        <span class="dim"><kbd>Esc</kbd> 닫기 · 펼친 동안 시간이 멈춤</span></div></div></div>`;
  }
  pageNo() { return Object.keys(TOPICS).indexOf(this.page) + 1; }
  onBook(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.page) { this.page = b.dataset.page; this.renderBook(); return; }
    if (b.dataset.act === 'show') { this.ctx.principles.setTopic(this.page); this.close(); }
    if (b.dataset.act === 'off') { this.ctx.principles.setTopic(null); this.renderBook(); }
    if (b.dataset.act === 'close') this.close();
  }

  // ---- 조정 콘솔 ----
  renderDesk() {
    const { params } = this.ctx, tabs = params.tabs.map(([k, t]) => `<button type="button" data-tab="${k}" class="${k === this.tab ? 'on' : ''}">${t}</button>`).join('');
    const ctrl = (p) => {
      const v = p.get();
      if (p.kind === 'range') return `<div class="cr" data-id="${p.id}"><label>${esc(p.label)} <b>${esc(p.fmt(v))}</b></label><input type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}" data-id="${p.id}">${p.note ? `<small>${esc(p.note())}</small>` : ''}${p.hint ? `<small>${esc(p.hint)}</small>` : ''}</div>`;
      if (p.kind === 'seg') return `<div class="cr" data-id="${p.id}"><label>${esc(p.label)}</label><div class="sg">${p.options.map(([ov, ol]) => `<button type="button" data-id="${p.id}" data-v="${ov}" class="${ov === v ? 'on' : ''}">${esc(ol)}</button>`).join('')}</div>${p.hint ? `<small>${esc(p.hint)}</small>` : ''}</div>`;
      return `<div class="cr" data-id="${p.id}"><label>${esc(p.label)}</label><div class="sg"><button type="button" data-id="${p.id}" data-t="1" class="${v ? 'on' : ''}">켬</button><button type="button" data-id="${p.id}" data-t="0" class="${!v ? 'on' : ''}">끔</button></div>${p.hint ? `<small>${esc(p.hint)}</small>` : ''}</div>`;
    };
    const body = this.tab === 'measure' ? this.measureHtml() : params.list.filter(p => p.tab === this.tab).map(ctrl).join('')
      + (this.tab === 'light' ? '<p class="dim">감시 범위 빗금(해킹 모드 분석 표시)은 방을 불러올 때 구운 지도라 각·거리를 바꿔도 그대로입니다.</p>' : '')
      + (this.tab === 'device' ? `<div class="cr"><label>연기 시연 (오른쪽 벽 노즐)</label><div class="sg"><button type="button" data-act="smoke">연기 뿜기</button></div><small>깊이 버퍼로 가려지고 벽 가까이에서 옅어지는 입자 (3스테이지 에어 샤워와 같은 것)</small></div>` : '');
    const view = this.ctx.run.viewing?.lab;
    this.desk.innerHTML = `<div class="ck">조정 콘솔 <span>실험실 TEST 01</span></div><div class="tabs">${tabs}</div><div class="cb">${body}</div>
      <div class="cf"><button type="button" data-act="reset">기본값</button><button type="button" data-act="swap" ${this.prev ? '' : 'disabled'}>이전 ↔ 지금</button>
        <button type="button" data-act="view" class="${view ? 'on' : ''}">${view ? '내 시점으로' : '관제 카메라로 보기'}</button><button type="button" data-act="close">닫기</button>
        <span class="dim"><kbd>Esc</kbd> · 3D 화면 클릭 = 닫기</span></div>`;
  }
  measureHtml() {
    const { bench } = this.ctx, fps = this.ctx.fps(), per = this.ctx.gpu();
    const order = ['그림자', '사전', 'SSAO', '장면', '부피광', '해킹', '합성'];
    let total = 0;
    const rows = per ? order.filter(k => per[k] != null).map(k => { total += per[k]; return `<tr><th>${k}</th><td><span class="pbar"><i style="width:${Math.min(100, per[k] / 16.7 * 100).toFixed(0)}%"></i></span></td><td>${per[k].toFixed(2)} ms</td></tr>`; }).join('') + `<tr><th>합</th><td></td><td>${total.toFixed(2)} ms</td></tr>` : '<tr><td colspan="3">GPU 시간: 이 브라우저에서는 잴 수 없음</td></tr>';
    const r = bench.result, now = performance.now();
    const res = bench.active ? `<p>30초 측정 중… ${((now - bench.t0) / 1000).toFixed(0)}초 <button type="button" data-act="bench">취소</button></p>`
      : `<p><button type="button" data-act="bench" class="pri">30초 측정</button> <span class="dim">측정 중에는 움직이지 말고 같은 곳을 보면 비교하기 좋음</span></p>`
        + (r ? `<table class="mt"><tr><th>평균</th><td>${r.avg} fps</td></tr><tr><th>1초 최저</th><td>${r.min1s} fps</td></tr><tr><th>1% low</th><td>${r.low1} fps</td></tr><tr><th>끊김(50 ms 넘음)</th><td>${r.hitches}번</td></tr>`
          + `<tr><th>기준(평균 55·최저 45)</th><td>${r.pass ? '통과' : '미달'}</td></tr><tr><th>설정</th><td class="s">${esc(r.settings.join(' / '))}</td></tr>`
          + `<tr><th>GPU 평균</th><td class="s">${Object.entries(r.gpuMs).map(([k, v]) => `${k} ${v}`).join(' · ')}</td></tr></table>` : '');
    return `<div class="cr"><label>지금 <b>${Math.round(fps)} fps</b></label><table class="mt">${rows}</table></div><div class="cr">${res}</div>`
      + `<p class="dim">결과는 실험 기록(EXPERIMENTS.md)에 '바꾼 값 → 관찰' 한 줄로. 측정 결과는 개발자 도구 콘솔에도 남음.</p>`;
  }
  /** 측정 탭은 숫자가 계속 바뀌므로 0.5초마다 다시 그림 (다른 탭은 값이 바뀔 때만) */
  update(dt) {
    if (this.kind && ['dead', 'over', 'clear'].includes(this.ctx.run.mode)) { this.close(); return; }   // 콘솔을 연 채 들킴 등
    if (this.kind === 'console' && this.tab === 'measure' && (this.measT -= dt) <= 0) { this.measT = 0.5; const cb = this.desk.querySelector('.cb'); if (cb) cb.innerHTML = this.measureHtml(); }
  }
  onInput(e) {
    const el = e.target; if (!el.matches('input[type=range]')) return;
    const p = this.ctx.params.byId[el.dataset.id]; p.set(+el.value);
    const lab = el.closest('.cr')?.querySelector('label b'); if (lab) lab.textContent = p.fmt(p.get());
    const note = p.note && el.closest('.cr')?.querySelector('small'); if (note) note.textContent = p.note();
    this.desk.querySelector('[data-act=swap]')?.removeAttribute('disabled');
  }
  onDesk(e) {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const { params, run } = this.ctx;
    if (b.dataset.tab) { this.tab = b.dataset.tab; this.renderDesk(); return; }
    if (b.dataset.v != null) { const p = params.byId[b.dataset.id]; p.set(typeof p.get() === 'number' ? +b.dataset.v : b.dataset.v); this.renderDesk(); return; }
    if (b.dataset.t != null) { params.byId[b.dataset.id].set(b.dataset.t === '1'); this.renderDesk(); return; }
    const a = b.dataset.act;
    if (a === 'reset') { this.prev = params.values(); params.reset(); this.renderDesk(); }
    if (a === 'swap' && this.prev) { const now = params.values(); params.apply(this.prev); this.prev = now; this.renderDesk(); }
    if (a === 'bench') { const B = this.ctx.bench; if (B.active) B.active = false; else B.start(performance.now(), this.ctx.settingLabel()); this.renderDesk(); }
    if (a === 'smoke') run.smoke = { t: 0, emitEnd: 3.5 };
    if (a === 'view') {
      if (run.viewing?.lab) run.exitView();
      else { const c = this.ctx.getView(); if (c) { run.enterView({ dev: c, name: c.def.name }, 1e9); run.viewing.lab = true; } }
      this.renderDesk();
    }
    if (a === 'close') this.close();
  }
}
