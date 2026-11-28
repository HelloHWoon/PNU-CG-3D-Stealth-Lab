// [MINE] 하얀 20 ft 컨테이너 (11/28 본인 요청: 사진 같은 컨테이너를 하얀색으로 — 2스테이지 물류 창고)
//  모양은 상자만으로: 몸통 + 옆면 골판(세로 판 18줄씩) + 지붕 골판 + 모서리 기둥 + 위아래 테두리 + 문 끝(문짝 이음매, 잠금 막대 4개)
//  판정(충돌·빛)은 단마다 상자 하나(props) — 골판은 그리기만(decals, 3 cm 튀어나옴 → 판정과 거의 같음). 1스테이지 차처럼 '그리기 ↔ 판정' 분리
//  모두 흰색(세계 색 규칙: 흰색 = 환경). 사진의 골판은 사다리꼴이지만 로우폴리에 맞게 얇은 판으로 단순화
import { MAT } from '../render/mat.js';

export const CT = { L: 6.058, Wd: 2.438, H: 2.591 };   // ISO 20 ft 바깥 치수 (m)
const W = MAT.WHITE;

/** 한 단의 겉모양 (decals): 길이 방향 x, 문 끝 = door 쪽(+1 / −1, 0 = 문 장식 없음) */
function skin(x, y0, z, door) {
  const out = [], hx = CT.L / 2, hz = CT.Wd / 2, H = CT.H;
  const ribs = 18, pitch = (CT.L - 0.5) / ribs;
  for (let i = 0; i < ribs; i++) {                                       // 옆면 골판 (양쪽)
    const xx = x - hx + 0.25 + (i + 0.5) * pitch;
    out.push([[xx, y0 + H / 2, z + hz + 0.012], [pitch * 0.26, H / 2 - 0.2, 0.014], W, 0], [[xx, y0 + H / 2, z - hz - 0.012], [pitch * 0.26, H / 2 - 0.2, 0.014], W, 0]);
  }
  for (let i = 0; i < 12; i++) {                                         // 지붕 골판
    const xx = x - hx + 0.3 + (i + 0.5) * (CT.L - 0.6) / 12;
    out.push([[xx, y0 + H + 0.012, z], [(CT.L - 0.6) / 12 * 0.28, 0.014, hz - 0.15], W, 0]);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1])                    // 모서리 기둥
    out.push([[x + sx * (hx - 0.07), y0 + H / 2, z + sz * (hz - 0.07)], [0.085, H / 2, 0.085], W, 0.005]);
  for (const yy of [0.08, H - 0.08]) for (const sz of [-1, 1])           // 위아래 긴 테두리
    out.push([[x, y0 + yy, z + sz * (hz + 0.005)], [hx - 0.1, 0.08, 0.02], W, 0]);
  if (!door) return out;
  const xd = x + door * (hx + 0.012);                                     // 문 끝: 문짝 이음매 + 잠금 막대 4개 + 손잡이
  out.push([[xd, y0 + H / 2, z], [0.012, H / 2 - 0.2, 0.012], W, 0]);
  for (const zz of [-0.85, -0.42, 0.42, 0.85]) {
    out.push([[xd + door * 0.02, y0 + H / 2, z + zz], [0.02, H / 2 - 0.15, 0.022], W, 0]);
    out.push([[xd + door * 0.04, y0 + 1.05, z + zz + (zz > 0 ? 0.11 : -0.11)], [0.02, 0.025, 0.1], W, 0]);
  }
  return out;
}

/** 닫힌 컨테이너 (길이 방향 x). tiers = 1 | 2, door = 문 끝 방향 +1(동) / −1(서) */
export function container(x, z, { tiers = 1, door = 1 } = {}) {
  const props = [], decals = [];
  for (let t = 0; t < tiers; t++) {
    const y0 = t * CT.H;
    props.push([[x, y0 + CT.H / 2, z], [CT.L / 2 - 0.02, CT.H / 2, CT.Wd / 2 - 0.02], W, 0.02]);
    decals.push(...skin(x, y0, z, door));
  }
  return { props, decals };
}

/** 문이 열린 컨테이너 (안이 빈 상자 — 옆벽·안쪽 끝벽·지붕은 얇은 판, 문짝 2장은 90° 젖혀 옆벽 바깥에). open = 열린 끝 +1 / −1 */
export function openContainer(x, z, open = 1) {
  const t = 0.05, hx = CT.L / 2, hz = CT.Wd / 2, h = CT.H / 2;
  const props = [
    [[x, h, z - hz + t], [hx, h, t], W, 0.01], [[x, h, z + hz - t], [hx, h, t], W, 0.01],     // 옆벽
    [[x - open * (hx - t), h, z], [t, h, hz], W, 0.01],                                        // 안쪽 끝벽
    [[x, CT.H - t, z], [hx, t, hz], W, 0.01],                                                  // 지붕
    [[x + open * (hx + 0.6), h, z - hz - 0.03], [0.6, h - 0.05, 0.03], W, 0.01],               // 젖힌 문짝
    [[x + open * (hx + 0.6), h, z + hz + 0.03], [0.6, h - 0.05, 0.03], W, 0.01],
  ];
  const decals = skin(x, 0, z, 0);   // 골판·기둥·테두리만 (문짝은 위 판정 판이 그대로 보임)
  return { props, decals };
}
