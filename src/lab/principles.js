// [MINE] 실험실 원리 표시 (11/30 본인: 원리 노트에서 고른 원리를 방 안에서 직접 보며 이해) — 원리 노트(lab/labUi.js)에서 '이 원리 켜고 보기'
//  · 3D 화면 위 선: 합성이 끝난 화면 위에 깊이 검사 없이 그림(render/pipeline.js 7단계) — 장면·그림자 맵에는 영향 없음
//  · 왼쪽 '원리 카드': 조준점(화면 가운데가 닿은 표면) 하나에서 실제로 계산된 숫자를 식에 넣어 보여 줌 — 판정 코드(stealth/detect.js)와 같은 함수
//  · 실험실에서만, 고른 원리 하나만 (선이 많으면 읽기 어려움). 카드는 0.1초마다 다시 씀
//  주제: light 감시 빛(스포트라이트) / shadow 그림자 맵 / detect 발각 판정 / render 렌더 순서·성능
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { lightSees, segmentHitsBox } from '../stealth/detect.js';

const MAXV = 6000;
const C = { red: [1, 0.18, 0.12], orange: [1, 0.55, 0.2], grey: [0.55, 0.55, 0.58], cyan: [0.3, 0.95, 1], white: [1, 1, 1], dim: [0.35, 0.12, 0.1] };
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const f3 = (v) => v.toFixed(3), f2 = (v) => v.toFixed(2), f1 = (v) => v.toFixed(1);
const ok = (b) => (b ? '<b class="ok">✓</b>' : '<b class="no">✗</b>');
const SM = 160;   // 그림자 맵 미리보기 한 변 (화소)

export const TOPICS = { light: '감시 빛', shadow: '그림자 맵', detect: '발각 판정', render: '렌더 순서·성능' };

export class Principles {
  constructor(pipe, renderer) {
    this.pipe = pipe; this.r = renderer;
    this.scene = new THREE.Scene(); pipe.overlay = this.scene;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXV * 3); this.col = new Float32Array(MAXV * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false, transparent: true, opacity: 0.9 }));
    this.lines.frustumCulled = false; this.lines.renderOrder = 10;
    this.scene.add(this.lines);
    this.n = 0; this.topic = null; this.cardT = 0;
    this.card = document.getElementById('labCard');
    // 그림자 맵 미리보기: 빛 시점에서 장면 깊이를 색(24비트)으로 담아 읽어 옴 — 0.25초마다, 실험실에서 이 원리를 켰을 때만
    this.smRT = new THREE.WebGLRenderTarget(SM, SM, { depthBuffer: true });
    this.smMat = new THREE.ShaderMaterial({
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'void main() { float d = gl_FragCoord.z; vec3 e = fract(d * vec3(1.0, 255.0, 65025.0)); e -= e.yzz * vec3(1.0 / 255.0, 1.0 / 255.0, 0.0); gl_FragColor = vec4(e, 1.0); }',
      side: pipe.depthMat.side,
    });
    this.smBuf = new Uint8Array(SM * SM * 4); this.smT = 0; this.smLight = -1;
    this.ray = new THREE.Ray(); this.tmp = new THREE.Vector3(); this.frustum = new THREE.Frustum(); this.m4 = new THREE.Matrix4();
  }
  setTopic(t) {
    this.topic = t; this.cardT = 0; this.smLight = -1;
    if (this.card) { this.card.hidden = !t; if (!t) this.card.innerHTML = ''; }
    if (!t) this.clear();
  }
  clear() { this.n = 0; this.lines.geometry.setDrawRange(0, 0); }
  seg(a, b, c) {
    if (this.n + 2 > MAXV) return;
    this.pos.set([a.x, a.y, a.z, b.x, b.y, b.z], this.n * 3); this.col.set([...c, ...c], this.n * 3); this.n += 2;
  }
  cross(p, s, c) { const v = this.tmp; for (const [x, y, z] of [[s, 0, 0], [0, s, 0], [0, 0, s]]) this.seg(v.set(p.x - x, p.y - y, p.z - z).clone(), new THREE.Vector3(p.x + x, p.y + y, p.z + z), c); }
  /** 선분 a→b가 처음 부딪히는 상자까지 비율 (없으면 1) — 판정 함수와 같은 상자 목록 */
  firstHit(a, b, boxes) {
    const d = b.clone().sub(a), len = d.length(); this.ray.set(a, d.divideScalar(len));
    let best = len; const hit = this.tmp;
    for (const bx of boxes) if (this.ray.intersectBox(bx, hit)) { const t = hit.distanceTo(a); if (t < best - 0.03) best = t; }
    return best / len;
  }
  /** 화면 가운데 광선이 처음 닿는 판정 상자 위 점 + 그 면의 법선 */
  probe(cam, boxes) {
    const o = cam.getWorldPosition(new THREE.Vector3()), d = cam.getWorldDirection(new THREE.Vector3());
    this.ray.set(o, d);
    let best = 60, bb = null; const hit = new THREE.Vector3();
    for (const b of boxes) if (this.ray.intersectBox(b, hit)) { const t = hit.distanceTo(o); if (t > 0.05 && t < best) { best = t; bb = b; } }
    if (!bb) return null;
    const p = o.clone().addScaledVector(d, best), n = new THREE.Vector3();
    const e = 1e-3, ax = [['x', 1, 0, 0], ['y', 0, 1, 0], ['z', 0, 0, 1]];
    for (const [k, x, y, z] of ax) { if (Math.abs(p[k] - bb.max[k]) < e) n.set(x, y, z); else if (Math.abs(p[k] - bb.min[k]) < e) n.set(-x, -y, -z); }
    if (n.lengthSq() === 0) n.copy(d).negate();
    return { p, n, dist: best };
  }
  /** 빛 하나의 원뿔 분석: 각·거리·가림 (판정 lightSees와 같은 순서) */
  coneInfo(L, p, boxes) {
    const v = p.clone().sub(L.pos), d = v.length(), cos = v.divideScalar(d).dot(L.dir);
    const co = Math.cos(THREE.MathUtils.degToRad(L.outer)), ci = Math.cos(THREE.MathUtils.degToRad(L.inner));
    const inCone = cos > co, inRange = d <= (L.range ?? 26);
    const k = THREE.MathUtils.clamp((cos - co) / (ci - co), 0, 1), cone = k * k * (3 - 2 * k);
    const hitK = inCone && inRange ? this.firstHit(L.pos, p, boxes) : 1;
    return { d, cos, co, ci, inCone, inRange, cone, blocked: hitK < 0.999, hitK };
  }
  /** 원뿔 선: 꼭짓점에서 바닥(y = 0)이나 감시 거리까지 */
  cone(L, color, deg, every = 4) {
    const dir = L.dir.clone().normalize(), u = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), w = new THREE.Vector3().crossVectors(dir, u);
    const a = THREE.MathUtils.degToRad(deg), R = L.range ?? 26, ends = [];
    for (let k = 0; k < 24; k++) {
      const ph = k / 24 * Math.PI * 2, g = dir.clone().multiplyScalar(Math.cos(a)).addScaledVector(u, Math.cos(ph) * Math.sin(a)).addScaledVector(w, Math.sin(ph) * Math.sin(a));
      const t = g.y < -1e-3 ? Math.min(R, -L.pos.y / g.y) : R;
      ends.push(L.pos.clone().addScaledVector(g, t));
    }
    ends.forEach((e, k) => { if (k % every === 0) this.seg(L.pos, e, color); this.seg(e, ends[(k + 1) % ends.length], color); });
  }

  /** 매 프레임 (실험실·원리를 켰을 때) — lights = 이번 프레임 감시 빛, cam = 1인칭 카메라 */
  update(dt, run, lights, cam, player) {
    if (!this.topic) return;
    this.n = 0;
    const boxes = run.lightColliders(), pr = this.probe(cam, boxes);
    const html = this.topic === 'light' ? this.lightTopic(lights, pr, boxes)
      : this.topic === 'shadow' ? this.shadowTopic(lights, pr, boxes, dt)
      : this.topic === 'detect' ? this.detectTopic(run, lights, player, boxes)
      : this.renderTopic(run, lights, cam);
    const g = this.lines.geometry; g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.setDrawRange(0, this.n);
    if ((this.cardT -= dt) <= 0 && this.card) { this.cardT = 0.1; this.card.innerHTML = `<div class="lk">원리 · ${TOPICS[this.topic]}</div>${html}<div class="lf">원리 노트에서 다른 원리 고르기·끄기</div>`; }
  }

  // ① 감시 빛 = 스포트라이트: 원뿔(각 비교) × 거리 × 가림 → 받은 빛
  lightTopic(lights, pr, boxes) {
    for (const L of lights) { this.cone(L, L.on ? C.red : C.grey, L.outer); this.cone(L, L.on ? C.orange : C.grey, L.inner, 99); }
    if (!pr) return '<p>조준점이 표면에 닿지 않았습니다. 바닥이나 벽을 바라보세요.</p>';
    this.cross(pr.p, 0.12, C.white);
    let rows = '';
    for (const L of lights) {
      const I = this.coneInfo(L, pr.p.clone().addScaledVector(pr.n, 0.02), boxes);
      if (I.inCone && I.inRange && L.on) {
        const mid = L.pos.clone().lerp(pr.p, I.hitK);
        this.seg(L.pos, mid, C.red); if (I.blocked) this.seg(mid, pr.p, C.grey);
      }
      const toL = L.pos.clone().sub(pr.p).normalize(), lam = Math.max(0, pr.n.dot(toL));
      const E = L.on && I.inCone && I.inRange && !I.blocked ? L.intensity * I.cone * lam / (I.d * I.d) : 0;
      rows += `<tr><th>${esc(L.name)}${L.on ? '' : ' <i>꺼짐</i>'}</th>`
        + `<td>${ok(I.inCone)} ${f3(I.cos)} ${I.inCone ? '>' : '≤'} ${f3(I.co)}</td>`
        + `<td>${ok(I.inRange)} ${f1(I.d)} ≤ ${L.range ?? 26} m</td>`
        + `<td>${I.inCone && I.inRange ? `${ok(!I.blocked)} ${I.blocked ? '가려짐' : '안 가려짐'}` : '—'}</td>`
        + `<td>${E > 0 ? `<b class="y">${f2(E)}</b>` : '0'}</td></tr>`;
    }
    return `<p class="lead">카메라는 손전등과 같다. 빛이 닿는 곳 = 카메라가 보는 곳.</p>`
      + `<table class="lt"><tr><th></th><td>① 원뿔: cos θ > cos 바깥 각</td><td>② 거리</td><td>③ 가림</td><td>받은 빛</td></tr>${rows}</table>`
      + `<div class="eq">받은 빛 = 세기 × smoothstep(cos 바깥, cos 안쪽, cos θ) × cos(입사각) ÷ 거리²</div>`
      + `<p class="dim">빨간 선 = 원뿔(바깥 각), 주황 = 안쪽 각(여기부터 가장자리가 흐려짐), 흰 십자 = 조준점. 조준점까지 빨강 = 빛이 닿음, 회색 = 상자가 가림.</p>`;
  }

  // ② 그림자 맵: 빛 시점 깊이 지도에 적힌 '가장 가까운 표면 깊이'와 내 깊이를 비교
  shadowTopic(lights, pr, boxes, dt) {
    if (!lights.length) return '<p>감시 빛이 없습니다.</p>';
    // 어느 빛을 볼까: 조준점을 원뿔 안에 두는 빛(가장 가운데) → 없으면 가장 가까운 빛
    let li = 0, best = -2;
    if (pr) lights.forEach((L, i) => { const I = this.coneInfo(L, pr.p, boxes); const s = I.inRange ? I.cos - I.co : -1 - I.d / 100; if (s > best) { best = s; li = i; } });
    const L = lights[li], lc = this.pipe.lightCams[li];
    // 빛 시점 카메라의 절두체(그림자 맵이 담는 범위) — 꼭짓점에서 네 모서리
    const far = Math.min(L.range ?? 26, 12);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const c = new THREE.Vector3(x, y, 1).unproject(lc), e = L.pos.clone().add(c.sub(lc.position).normalize().multiplyScalar(far / Math.cos(THREE.MathUtils.degToRad(lc.fov / 2))));
      this.seg(L.pos, e, C.cyan);
    }
    this.cone(L, C.red, L.outer, 6);
    // 미리보기 새로 그리기 (0.25초마다 또는 빛이 바뀌면)
    if ((this.smT -= dt) <= 0 || this.smLight !== li) { this.smT = 0.25; this.smLight = li; this.renderDepth(lc); }
    if (!pr) return this.smHtml(L, null) + '<p>조준점이 표면에 닿지 않았습니다.</p>';
    this.cross(pr.p, 0.12, C.white);
    const q = pr.p.clone().addScaledVector(pr.n, CONFIG.shadow.normalOffset ?? 0.04);   // 장면 셰이더와 같이 법선 쪽으로 민 점
    const c = q.clone().applyMatrix4(lc.matrixWorldInverse).applyMatrix4(lc.projectionMatrix);
    const u = c.x * 0.5 + 0.5, v = c.y * 0.5 + 0.5, zMine = c.z * 0.5 + 0.5;
    const inMap = u >= 0 && u <= 1 && v >= 0 && v <= 1 && zMine <= 1;
    let zMap = null;
    if (inMap) { const k = (Math.min(SM - 1, Math.floor(v * SM)) * SM + Math.min(SM - 1, Math.floor(u * SM))) * 4, b = this.smBuf; zMap = b[k] / 255 + b[k + 1] / 255 / 255 + b[k + 2] / 255 / 65025; }
    const bias = this.pipe.lightU[0].uSpotBias.value;
    const lit = inMap && zMap != null && zMine - bias <= zMap + 1e-6;
    const I = this.coneInfo(L, q, boxes), cpu = I.inCone && I.inRange && !I.blocked;
    const mid = L.pos.clone().lerp(pr.p, I.hitK); this.seg(L.pos, mid, C.red); if (I.blocked) this.seg(mid, pr.p, C.grey);
    this.drawMarker(u, v, inMap);
    return this.smHtml(L, { u, v, zMine, zMap, bias, lit, inMap, cpu, inCone: I.inCone && I.inRange });
  }
  renderDepth(lc) {
    const r = this.r, sc = this.pipe.scene, keep = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
    sc.overrideMaterial = this.smMat; r.setRenderTarget(this.smRT); r.setClearColor(0xffffff, 1); r.clear(); r.render(sc, lc); sc.overrideMaterial = null;
    r.readRenderTargetPixels(this.smRT, 0, 0, SM, SM, this.smBuf);
    r.setRenderTarget(keep); r.setClearColor(cc, ca);
    // 표시용: 깊이 → 거리(선형)로 바꿔 가까울수록 밝게 (저장값 자체는 원근 나눗셈 때문에 멀리서 1에 몰려 있어 그대로 보면 거의 흰색)
    const cv = this.canvas(); if (!cv) return;
    const g = cv.getContext('2d'), img = g.createImageData(SM, SM), n = lc.near, f = lc.far, B = this.smBuf;
    for (let y = 0; y < SM; y++) for (let x = 0; x < SM; x++) {
      const k = (y * SM + x) * 4, d = B[k] / 255 + B[k + 1] / 65025 + B[k + 2] / 16581375, z = d * 2 - 1;
      const lin = (2 * n * f) / (f + n - z * (f - n)), s = d >= 0.99999 ? 18 : Math.round(255 * (1 - Math.min(1, lin / 16)) ** 1.4);
      const o = ((SM - 1 - y) * SM + x) * 4; img.data[o] = s; img.data[o + 1] = s; img.data[o + 2] = s; img.data[o + 3] = 255;
    }
    this.img = img;
  }
  canvas() { return this.card?.querySelector('canvas.sm') ?? null; }
  drawMarker(u, v, inMap) { this.mark = inMap ? [u * SM, (1 - v) * SM] : null; }
  smHtml(L, s) {
    // 카드를 다시 쓴 뒤 캔버스에 미리보기 + 조준점 표시 (다음 틱에)
    queueMicrotask(() => {
      const cv = this.canvas(); if (!cv || !this.img) return;
      const g = cv.getContext('2d'); g.putImageData(this.img, 0, 0);
      if (this.mark) { const [x, y] = this.mark; g.strokeStyle = s?.lit ? '#ff3b2f' : '#4fe3ea'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 6, 0, 7); g.moveTo(x - 10, y); g.lineTo(x + 10, y); g.moveTo(x, y - 10); g.lineTo(x, y + 10); g.stroke(); }
    });
    const head = `<p class="lead">빛의 자리에 카메라를 두고 '가장 가까운 표면까지 깊이'를 지도로 찍어 둔다. 내 깊이가 지도보다 깊으면 = 앞에 무언가 있다 = 그림자.</p>`
      + `<div class="smw"><canvas class="sm" width="${SM}" height="${SM}"></canvas><div class="smc">${esc(L.name)} 빛 시점 깊이 지도<br><span class="dim">밝음 = 가까움, 어두움 = 멂</span></div></div>`;
    if (!s) return head;
    if (!s.inMap) return head + '<p>조준점이 이 빛의 그림자 맵 밖입니다 (빛 시점 카메라에 안 담김).</p>';
    return head + `<table class="lt">`
      + `<tr><th>빛 화면 좌표</th><td>(${f3(s.u)}, ${f3(s.v)})</td></tr>`
      + `<tr><th>내 깊이</th><td>${s.zMine.toFixed(5)}</td></tr>`
      + `<tr><th>지도 깊이</th><td>${s.zMap.toFixed(5)}</td></tr>`
      + `<tr><th>비교</th><td>${s.zMine.toFixed(5)} − ${s.bias.toFixed(5)} ${s.lit ? '≤' : '>'} ${s.zMap.toFixed(5)} → ${s.lit ? '<b class="y">빛 받음</b>' : '<b class="n">그림자</b>'}</td></tr>`
      + `<tr><th>판정(광선–상자)</th><td>${s.inCone ? (s.cpu ? '<b class="y">보임</b>' : '<b class="n">가려짐</b>') : '원뿔 밖'} ${s.inCone ? (s.cpu === s.lit ? '· 화면과 같음' : '· 다름 (경계·해상도 차이)') : ''}</td></tr></table>`
      + `<p class="dim">지도는 실제(1024²)보다 작게 다시 찍은 것이라 경계에서 한두 칸 어긋날 수 있음. 바이어스 = 표면이 자기 자신을 가리는 줄무늬(그림자 여드름)를 막는 여유.</p>`;
  }

  // ③ 발각 판정: 몸 표본점마다 빛 판정 → 보인 비율 → 장치별 게이지
  detectTopic(run, lights, player, boxes) {
    const hs = player.sampleHeights(), P = player.pos, D = CONFIG.detect;
    const pts = hs.map(h => new THREE.Vector3(P.x, P.y + h, P.z));
    for (const p of pts) this.cross(p, 0.06, C.cyan);
    let rows = '';
    lights.forEach((L, i) => {
      const marks = pts.map(p => {
        const I = this.coneInfo(L, p, boxes), seen = L.on && lightSees(L, p, boxes) > 0;
        if (L.on && I.inCone && I.inRange) { const mid = L.pos.clone().lerp(p, I.hitK); this.seg(L.pos, mid, seen ? C.red : C.dim); if (I.blocked) this.seg(mid, p, C.grey); }
        return seen;
      });
      const a = marks.filter(Boolean).length / pts.length, e = run.expoBy[i] ?? 0;
      const rate = a > D.minSeen ? `<b class="n">+${f2(D.rise * (D.riseBase + a))}</b>/초` : `−${f2(D.fall)}/초`;
      rows += `<tr><th>${esc(L.name)}${L.on ? '' : ' <i>꺼짐</i>'}</th><td>${marks.map(m => (m ? '●' : '○')).reverse().join(' ')}</td><td>${Math.round(a * 100)} %</td><td>${rate}</td>`
        + `<td><span class="gbar"><i style="width:${Math.round(e * 100)}%"></i></span> ${Math.round(e * 100)} %</td></tr>`;
    });
    return `<p class="lead">몸의 점 ${pts.length}개(${hs.map(h => f2(h)).join(' · ')} m)마다 '그 빛이 이 점을 비추는가'를 따진다. 화면의 빨간 빛과 같은 규칙(원뿔 + 광선–상자 가림).</p>`
      + `<table class="lt"><tr><th></th><td>표본 (위 → 아래)</td><td>보인 비율</td><td>게이지 변화</td><td>게이지</td></tr>${rows}</table>`
      + `<div class="eq">게이지 += 세상 시간 × ${f2(D.rise)} × (${D.riseBase} + 보인 비율) · 안 보이면 −${f2(D.fall)}/초 · 하나라도 100 %면 발각</div>`
      + `<p class="dim">${run.noDetect ? '발각 끄기 켜짐 (게이지 95 %에서 멈춤) · ' : ''}앉으면 키가 ${CONFIG.player.height} → ${CONFIG.player.crouchHeight} m로 줄어 점들이 함께 낮아짐 → 낮은 상자 뒤에 다 숨음. 빨강 = 보임, 회색 = 상자가 가림.</p>`;
  }

  // ④ 렌더 순서·성능: 패스별 GPU 시간 + 빛 컬링(화면에 안 닿는 빛은 건너뜀)
  renderTopic(run, lights, cam) {
    const pipe = this.pipe;
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let lrows = '';
    lights.forEach((L, i) => {
      const sph = pipe.lightSph[i], seen = L.on && (!pipe.opts.lightCull || this.frustum.intersectsSphere(sph));
      const col = !L.on ? C.grey : seen ? C.cyan : C.dim;
      for (let k = 0; k < 32; k++) {   // 감싸는 구 = 가로·세로 원 두 개
        const a0 = k / 32 * Math.PI * 2, a1 = (k + 1) / 32 * Math.PI * 2, c = sph.center, r = sph.radius;
        this.seg(new THREE.Vector3(c.x + r * Math.cos(a0), c.y, c.z + r * Math.sin(a0)), new THREE.Vector3(c.x + r * Math.cos(a1), c.y, c.z + r * Math.sin(a1)), col);
        this.seg(new THREE.Vector3(c.x + r * Math.cos(a0), c.y + r * Math.sin(a0), c.z), new THREE.Vector3(c.x + r * Math.cos(a1), c.y + r * Math.sin(a1), c.z), col);
      }
      lrows += `<tr><th>${esc(L.name)}</th><td>${!L.on ? '꺼짐' : seen ? '<b class="y">그림</b> (화면에 닿음)' : '<b class="n">건너뜀</b> (화면 밖 → 그림자 맵·조명·부피광 0)'}</td></tr>`;
    });
    const fps = this.fps ?? 0, per = pipe.timer.ext ? pipe.timer.perFrame(fps) : null;
    const order = ['그림자', '사전', 'SSAO', '장면', '부피광', '해킹', '합성'];
    let total = 0;
    const bars = per ? order.filter(k => per[k] != null).map(k => { total += per[k]; return `<tr><th>${k}</th><td><span class="pbar"><i style="width:${Math.min(100, per[k] / 16.7 * 100).toFixed(0)}%"></i></span> ${f2(per[k])} ms</td></tr>`; }).join('') : '';
    const o = pipe.opts;
    return `<p class="lead">한 프레임 = 정해진 순서의 그리기 단계(패스). 단계마다 GPU 시간을 재서 예산 16.7 ms(60 fps) 안에 맞춘다.</p>`
      + `<div class="eq">그림자 맵 → 사전(깊이·법선, 반해상도) → SSAO → 장면(HDR·MSAA) → 부피광 → (해킹 모드) → 합성(톤 매핑) → 화면</div>`
      + `<table class="lt"><tr><th>fps</th><td><b>${Math.round(fps)}</b> · 3D ${Math.round(o.scale * 100)} % · MSAA ${o.msaa} · 깊이 사전 패스 ${o.zpre ? '켬' : '끔'} · 빛 컬링 ${o.lightCull ? '켬' : '끔'}</td></tr>`
      + (per ? `${bars}<tr><th>합</th><td>${f2(total)} ms / 16.7</td></tr>` : `<tr><th>GPU 시간</th><td>이 브라우저에서는 잴 수 없음</td></tr>`) + `</table>`
      + `<table class="lt">${lrows}</table>`
      + `<p class="dim">빛 컬링: 빛 원뿔을 감싸는 구(청록 = 그림, 어두운 빨강 = 건너뜀)가 화면 절두체 밖이면 그 빛이 닿는 화소가 화면에 하나도 없음 → 계산을 건너뜀. 판정(CPU)은 그대로.</p>`;
  }
}
