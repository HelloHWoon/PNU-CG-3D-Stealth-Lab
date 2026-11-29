// [MINE] 실험실 조정 콘솔의 수치 목록 (11/30 본인: 실험실에서 값을 바꿔 가며 원리를 확인 — 조작 기계에 다가가 E)
//  · 값마다 { 탭, 이름, 범위, 지금 값 읽기(get), 바꾸기(set) }. 화면(lab/labUi.js)은 이 목록으로 슬라이더·버튼을 만듦 — 값을 늘리면 여기만 고침
//  · 실험실에 들어올 때 지금 값(= 옵션의 그래픽 품질 등)을 기억했다가, 실험실을 나가면 모두 되돌림 (캠페인에 실험 값이 남지 않게)
//  · 감시 장치 값(원뿔 각·감시 거리·세기·회전 속도)은 이 방의 장치 데이터(def)를 바꿈. 감시 범위 빗금(분석 표시)은 방을 불러올 때 구운 지도라
//    각을 바꿔도 빗금은 그대로 — 콘솔에 안내
//  · 수업 연결은 lab/labUi.js 원리 노트에
import { CONFIG } from '../config.js';

const SAMPLES = { 3: [0.3, 0.8, 1.3], 1: [0.8], 5: [0.2, 0.5, 0.8, 1.05, 1.3] };   // 몸 표본점 높이 (m, 선 자세)

/**
 * ctx = { pipe, run, devices(): 지금 방의 Devices }
 * 반환: { tabs, list, snapshot(), restore(), values(), apply(vals) }
 */
export function makeParams(ctx) {
  const P = () => ctx.pipe, U = () => ctx.pipe.lightU;
  const cams = () => ctx.devices()?.spotCams ?? [], drones = () => ctx.devices()?.drones ?? [];
  let orig = null;   // 장치 원래 값 (실험실 들어올 때)
  const rememberDevices = () => {
    orig = {
      cams: cams().map(c => ({ c, outer: c.def.outer, inner: c.def.inner, range: c.def.range, intensity: c.def.intensity, period: c.def.period })),
      drones: drones().map(d => ({ d, speed: d.def.speed })),
    };
  };
  const camState = { dOuter: 0, soft: null, range: null, power: 1, speed: 1, droneSpeed: 1 };
  const applyCams = () => {
    if (!orig) return;
    for (const o of orig.cams) {
      const outer = Math.max(3, o.outer + camState.dOuter);
      o.c.def.outer = outer;
      o.c.def.inner = Math.max(1, outer - (camState.soft ?? (o.outer - o.inner)));
      o.c.def.range = camState.range ?? o.range;
      o.c.def.intensity = o.intensity * camState.power;
      o.c.def.period = camState.speed > 0 ? o.period / camState.speed : 1e9;   // 0배 = 가운데에 멈춤
    }
    for (const o of orig.drones) o.d.def.speed = o.speed * camState.droneSpeed;
  };
  const resize = () => P().resize();
  const deg = (v) => `${v > 0 ? '+' : ''}${v}°`;

  // kind: range(슬라이더) / seg(버튼 몇 개) / toggle(켬·끔)
  const list = [
    // ---- 빛·그림자 ----
    { id: 'dOuter', tab: 'light', label: '원뿔 바깥 각 (원래 값에서)', kind: 'range', min: -6, max: 15, step: 1, fmt: deg,
      note: () => cams().map(c => `${c.def.name} ${c.def.outer}°`).join(' · '), get: () => camState.dOuter, set: (v) => { camState.dOuter = v; applyCams(); } },
    { id: 'soft', tab: 'light', label: '원뿔 가장자리 폭 (바깥 − 안쪽)', kind: 'range', min: 0, max: 10, step: 0.5, fmt: (v) => `${v}°`,
      get: () => camState.soft ?? (orig?.cams[0] ? orig.cams[0].outer - orig.cams[0].inner : 3), set: (v) => { camState.soft = v; applyCams(); } },
    { id: 'range', tab: 'light', label: '감시 거리', kind: 'range', min: 4, max: 26, step: 0.5, fmt: (v) => `${v} m`,
      get: () => camState.range ?? (orig?.cams[0]?.range ?? 26), set: (v) => { camState.range = v; applyCams(); } },
    { id: 'power', tab: 'light', label: '빛 세기 (화면만 — 판정은 그대로)', kind: 'range', min: 0.25, max: 2, step: 0.05, fmt: (v) => `×${v.toFixed(2)}`,
      get: () => camState.power, set: (v) => { camState.power = v; applyCams(); } },
    { id: 'bias', tab: 'light', label: '그림자 깊이 바이어스', kind: 'range', min: 0, max: 0.003, step: 0.00005, fmt: (v) => v.toFixed(5),
      hint: '0에 가까우면 줄무늬(그림자 여드름), 크면 그림자가 물체에서 떠 보임',
      get: () => U()[0].uSpotBias.value, set: (v) => { for (const u of U()) u.uSpotBias.value = v; } },
    { id: 'normal', tab: 'light', label: '법선 방향으로 밀기 (normal offset)', kind: 'range', min: 0, max: 0.2, step: 0.005, fmt: (v) => `${(v * 100).toFixed(1)} cm`,
      get: () => P().worldMat.uniforms.uNormalOffset.value, set: (v) => { P().worldMat.uniforms.uNormalOffset.value = v; } },
    { id: 'smSize', tab: 'light', label: '그림자 맵 해상도', kind: 'seg', options: [[256, '256'], [512, '512'], [1024, '1024'], [2048, '2048']],
      hint: '작으면 그림자 경계가 계단, 크면 그림자 패스 비용 증가',
      get: () => P().shadowSize ?? CONFIG.shadow.spotSize, set: (v) => P().setShadowSize(v) },
    { id: 'pcf', tab: 'light', label: '부드러운 그림자 (PCF)', kind: 'toggle',
      get: () => U()[0].uPcf.value > 0.5, set: (v) => { for (const u of U()) u.uPcf.value = v ? 1 : 0; } },
    // ---- 발각 판정 ----
    { id: 'samples', tab: 'detect', label: '몸 표본점', kind: 'seg', options: [[1, '1점 (가슴)'], [3, '3점 (발·가슴·머리)'], [5, '5점']],
      get: () => CONFIG.detect.sampleHeights.length, set: (v) => { CONFIG.detect.sampleHeights = [...SAMPLES[v]]; } },
    { id: 'rise', tab: 'detect', label: '게이지 차는 속도', kind: 'range', min: 0.2, max: 3, step: 0.02, fmt: (v) => v.toFixed(2),
      hint: '보이는 동안 초당 속도 × (0.35 + 보인 비율)', get: () => CONFIG.detect.rise, set: (v) => { CONFIG.detect.rise = v; } },
    { id: 'fall', tab: 'detect', label: '게이지 빠지는 속도', kind: 'range', min: 0.1, max: 2, step: 0.05, fmt: (v) => `${v.toFixed(2)}/초`,
      get: () => CONFIG.detect.fall, set: (v) => { CONFIG.detect.fall = v; } },
    { id: 'noDetect', tab: 'detect', label: '발각 끄기 (게이지는 95 %에서 멈춤)', kind: 'toggle',
      get: () => !!ctx.run.noDetect, set: (v) => { ctx.run.noDetect = v; } },
    // ---- 부피광·SSAO ----
    { id: 'volume', tab: 'fx', label: '부피광 (빛줄기)', kind: 'toggle', get: () => P().opts.volume, set: (v) => { P().opts.volume = v; } },
    { id: 'volSteps', tab: 'fx', label: '부피광 원뿔당 표본 수', kind: 'seg', options: [[4, '4'], [8, '8'], [12, '12'], [16, '16']],
      hint: '적으면 줄무늬, 많으면 비용 ∝ 표본 수', get: () => P().opts.volSteps, set: (v) => { P().opts.volSteps = v; } },
    { id: 'volScale', tab: 'fx', label: '부피광 해상도', kind: 'seg', options: [[0.25, '¼'], [0.5, '½']],
      get: () => P().opts.volScale, set: (v) => { P().opts.volScale = v; resize(); } },
    { id: 'density', tab: 'fx', label: '공기 산란 (빛줄기 진하기)', kind: 'range', min: 0, max: 3, step: 0.05, fmt: (v) => `×${v.toFixed(2)}`,
      get: () => P().volMat.uniforms.uVolK.value / CONFIG.volume.density, set: (v) => { P().volMat.uniforms.uVolK.value = CONFIG.volume.density * v; } },
    { id: 'jitter', tab: 'fx', label: '표본 위치 흔들기 (지터)', kind: 'toggle', hint: '끄면 줄무늬, 켜면 줄무늬 대신 고른 잡음',
      get: () => P().volMat.uniforms.uJitter.value > 0.5, set: (v) => { P().volMat.uniforms.uJitter.value = v ? 1 : 0; } },
    { id: 'ao', tab: 'fx', label: 'SSAO (구석 그늘)', kind: 'toggle', get: () => P().opts.ao, set: (v) => { P().opts.ao = v; } },
    { id: 'aoR', tab: 'fx', label: 'SSAO 반지름', kind: 'range', min: 0.1, max: 1.5, step: 0.05, fmt: (v) => `${v.toFixed(2)} m`,
      get: () => P().ssaoMat.uniforms.uRadius.value, set: (v) => { P().ssaoMat.uniforms.uRadius.value = v; } },
    { id: 'aoP', tab: 'fx', label: 'SSAO 진하기', kind: 'range', min: 0.5, max: 4, step: 0.1, fmt: (v) => v.toFixed(1),
      get: () => P().ssaoMat.uniforms.uPower.value, set: (v) => { P().ssaoMat.uniforms.uPower.value = v; } },
    // ---- 렌더 ----
    { id: 'scale', tab: 'render', label: '3D 해상도', kind: 'seg', options: [[0.7, '70 %'], [0.85, '85 %'], [1, '100 %']],
      get: () => P().opts.scale, set: (v) => { P().opts.scale = v; resize(); } },
    { id: 'msaa', tab: 'render', label: 'MSAA (계단 현상 줄이기)', kind: 'seg', options: [[0, '끔'], [2, '2×'], [4, '4×']],
      get: () => P().opts.msaa, set: (v) => { P().opts.msaa = v; resize(); } },
    { id: 'zpre', tab: 'render', label: '깊이 사전 패스', kind: 'toggle', hint: '먼저 깊이만 그려, 가려질 화소의 조명 계산을 건너뜀',
      get: () => P().opts.zpre, set: (v) => { P().opts.zpre = v; } },
    { id: 'cull', tab: 'render', label: '빛 컬링', kind: 'toggle', hint: '화면에 닿지 않는 감시 빛은 그림자 맵·조명·부피광에서 뺌',
      get: () => P().opts.lightCull, set: (v) => { P().opts.lightCull = v; } },
    { id: 'exposure', tab: 'render', label: '노출 (톤 매핑 전 밝기)', kind: 'range', min: 0.5, max: 2.5, step: 0.05, fmt: (v) => v.toFixed(2),
      get: () => P().compMat.uniforms.uExposure.value, set: (v) => { P().compMat.uniforms.uExposure.value = v; } },
    // ---- 장치·해킹 ----
    { id: 'speed', tab: 'device', label: '감시 카메라 회전 속도', kind: 'range', min: 0, max: 2, step: 0.1, fmt: (v) => (v === 0 ? '멈춤' : `×${v.toFixed(1)}`),
      get: () => camState.speed, set: (v) => { camState.speed = v; applyCams(); } },
    { id: 'droneSpeed', tab: 'device', label: '드론 속도', kind: 'range', min: 0, max: 2, step: 0.1, fmt: (v) => (v === 0 ? '멈춤' : `×${v.toFixed(1)}`),
      get: () => camState.droneSpeed, set: (v) => { camState.droneSpeed = v; applyCams(); } },
    { id: 'hackScale', tab: 'device', label: '해킹 모드 세상 시간', kind: 'range', min: 0.05, max: 1, step: 0.05, fmt: (v) => `×${v.toFixed(2)}`,
      get: () => CONFIG.time.hackScale, set: (v) => { CONFIG.time.hackScale = v; } },
    { id: 'hackRange', tab: 'device', label: '해킹 거리 (벽 너머 포함)', kind: 'range', min: 5, max: 25, step: 1, fmt: (v) => `${v} m`,
      get: () => CONFIG.hack.range, set: (v) => { CONFIG.hack.range = v; } },
    { id: 'edge', tab: 'device', label: '해킹 모드 테두리 굵기', kind: 'range', min: 0.5, max: 3, step: 0.1, fmt: (v) => `${v.toFixed(1)} px`,
      get: () => P().edgeMat.uniforms.uWidth.value, set: (v) => { P().edgeMat.uniforms.uWidth.value = v; } },
  ];
  const byId = Object.fromEntries(list.map(p => [p.id, p]));
  let base = null;   // 실험실에 들어올 때 값 (= '기본값' 버튼, 나갈 때 되돌릴 값)
  const values = () => Object.fromEntries(list.map(p => [p.id, p.get()]));
  const apply = (vals) => { for (const [k, v] of Object.entries(vals)) if (byId[k] && byId[k].get() !== v) byId[k].set(v); };
  return {
    list, byId,
    tabs: [['light', '빛·그림자'], ['detect', '발각 판정'], ['fx', '부피광·SSAO'], ['render', '렌더'], ['device', '장치·해킹'], ['measure', '측정']],
    /** 실험실 방을 불러온 뒤: 지금 값을 기억 */
    snapshot() { rememberDevices(); Object.assign(camState, { dOuter: 0, soft: null, range: null, power: 1, speed: 1, droneSpeed: 1 }); base = values(); },
    get active() { return !!base; },
    values, apply,
    reset() { if (base) apply(base); },
    /** 실험실을 나갈 때: 모두 되돌림 (장치 데이터는 방을 다시 불러오면 새로 만들어지지만, 전역 설정·렌더 값은 남으므로) */
    restore() { if (!base) return; apply(base); base = null; orig = null; ctx.run.noDetect = false; },
  };
}
