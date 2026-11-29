// [MINE] 옵션(그래픽 품질 하/중/상, 광과민성 보호, 마우스 감도, 소리 크기)과 진행 저장(이어하기).
// 둘 다 브라우저 localStorage에 저장 — 개인정보 없음. 저장이 막힌 환경(사생활 보호 창 등)에서는 기본값으로 동작.
//
// 그래픽 품질: 한 번에 여러 렌더 설정을 묶어 바꾼다 (값은 노트북 MX550 측정 근거, 설계 기록 126·127·130번)
//  · 중 = 측정으로 60 fps가 확인된 기본값 (3D 85 %, MSAA 2). 11/29: 부피광 ½ × 12 → ¼ × 8 (2스테이지 측정: 해킹 모드 부피광 4.21 → 1.18 ms,
//    평균 52.2 → 60 fps. 본인이 ½·¼, 표본 12·8을 직접 비교해 차이를 못 느낌 → 고정, 설계 기록 182번)
//  · 상 = 3D 100 %, MSAA 4 — 같은 노트북에서 평균 56.5 / 1초 최저 49 (기준은 통과, 여유 적음)
//  · 하 = 3D 70 %, MSAA 끔, SSAO 끔, 부피광 ¼ 해상도·8표본 — 사각지대 판단에 필요한 그림자·감시 빛은 유지, 꾸밈(AO)만 끔
// 광과민성 보호: 켜면 넓은 면적이 1초에 3번 넘게 밝기가 바뀌는 효과를 줄인다 (WCAG 2.3.1 기준, 설계 기록 136번)
import { setLang } from './i18n.js';
import { setKeys, DEFAULT_KEYS } from './input/keymap.js';
const KEY_SET = 'stealth-lab.settings.v1', KEY_SAVE = 'stealth-lab.save.v1';

export const QUALITY = {
  low:  { label: '하', scale: 0.7,  msaa: 0, ao: false, volume: true, volScale: 0.25, volSteps: 8 },
  mid:  { label: '중', scale: 0.85, msaa: 2, ao: true,  volume: true, volScale: 0.25, volSteps: 8 },
  high: { label: '상', scale: 1.0,  msaa: 4, ao: true,  volume: true, volScale: 0.5,  volSteps: 16 },
};
export const MOUSE = { min: 0.25, max: 3, step: 0.05 };
export const VOLUME = { min: 0, max: 1, step: 0.05, def: 0.8 };   // 소리 크기 (11/27 효과음 추가와 함께, 0 = 끔)

const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 불가 환경: 이번 실행에서만 유지 */ } };

/** 저장된 옵션 (없으면 기본값). OS에서 '애니메이션 줄이기'를 켰으면 광과민성 보호가 기본으로 켜짐 */
export function loadSettings() {
  const s = read(KEY_SET) ?? {};
  return {
    quality: QUALITY[s.quality] ? s.quality : 'mid',
    safeFlash: typeof s.safeFlash === 'boolean' ? s.safeFlash : reducedMotion(),
    mouse: Number.isFinite(s.mouse) ? Math.min(MOUSE.max, Math.max(MOUSE.min, s.mouse)) : 1,
    volume: Number.isFinite(s.volume) ? Math.min(VOLUME.max, Math.max(VOLUME.min, s.volume)) : VOLUME.def,
    lang: s.lang === 'en' ? 'en' : 'ko',                                   // 언어 (11/29): 기본 한국어
    keys: { ...DEFAULT_KEYS, ...(s.keys && typeof s.keys === 'object' ? s.keys : {}) },   // 조작 키 (11/29)
  };
}
export const saveSettings = (s) => write(KEY_SET, s);

/** 옵션을 실제로 적용: 렌더 설정 묶음, 광과민성 보호, 마우스 감도, 소리 크기 */
export function applySettings(s, { pipe, player, run, sound }) {
  const q = QUALITY[s.quality], o = pipe.opts;
  const sizeChanged = o.scale !== q.scale || o.msaa !== q.msaa || o.volScale !== q.volScale;
  Object.assign(o, { scale: q.scale, msaa: q.msaa, ao: q.ao, volume: q.volume, volScale: q.volScale, volSteps: q.volSteps });
  if (sizeChanged) pipe.resize();
  pipe.safe = s.safeFlash; run.safe = s.safeFlash;
  document.body.classList.toggle('safe', s.safeFlash);
  player.sens = s.mouse;
  sound?.setVolume(s.volume);
  setKeys(s.keys); setLang(s.lang);
}

/** 진행 저장: 캠페인에서 어느 스테이지(id 문자열)까지 왔는지와 발각 횟수. 실험실은 저장하지 않음 (11/27)
 *  옛 저장({ room: 0 } = TEST 01)은 스테이지 id가 없으므로 이어하기 때 첫 스테이지로 (main.js continueGame) */
export const loadProgress = () => { const p = read(KEY_SAVE); return p && (typeof p.stage === 'string' || Number.isInteger(p.room)) ? p : null; };
export const saveProgress = (p) => write(KEY_SAVE, { ...p, at: new Date().toISOString() });
