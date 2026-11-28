// [MINE] 하얀 20 ft 컨테이너 (11/28 본인 요청: 사진 같은 컨테이너를 하얀색으로 — 2스테이지 물류 창고)
//  11/29 성능 1차(설계 기록 177번): 둥근 모서리 상자 → 각진 상자, 골판 18 → 8줄, 지붕 골판 없앰 (삼각형 43,776 → 8,352)
//  11/29 성능 2차(179번): 골판·위아래 테두리·문 끝(이음매·잠금 막대·손잡이)을 상자 대신 **장면 셰이더 무늬**로 (shaders/world.js containerPattern)
//   이유: 측정상 병목은 삼각형 수가 아니라 화소 계산 — 3 cm 튀어나온 골판은 화면에서 1~2픽셀 폭의 가는 옆면·모서리를 수백 개 만들어
//   2×2 화소 묶음 낭비(quad overshading)·MSAA 모서리 화소를 늘리고, 해킹 모드 X-ray 테두리(깊이 검사 없음)에서 벽 너머 골판까지 다 그려졌음.
//   무늬는 몸통 상자의 범위(aBMin·aBMax)와 재질 번호(문 방향)만으로 그림 → 거리마다 같은 모양(LOD처럼 갑자기 바뀌지 않음).
//   잃은 것: 비스듬히 볼 때 골판의 입체감(3 cm), 골판 사이 AO 그늘. 모서리 기둥(17 cm, 실루엣에 보임)만 상자로 남김
//  판정(충돌·빛)은 그대로 단마다 상자 하나(props). 모두 흰색(세계 색 규칙: 흰색 = 환경)
import { MAT } from '../render/mat.js';

export const CT = { L: 6.058, Wd: 2.438, H: 2.591 };   // ISO 20 ft 바깥 치수 (m)
const W = MAT.WHITE;
/** 문 방향(+1 / −1 / 0) → 몸통 재질 번호 (셰이더가 어느 끝면에 문 무늬를 그릴지) */
const bodyMat = (door) => door > 0 ? MAT.CONTAINER_DOOR_P : door < 0 ? MAT.CONTAINER_DOOR_N : MAT.CONTAINER;

/** 한 단의 모서리 기둥 4개 (decals, 그리기만) — 길이 방향 x */
function posts(x, y0, z) {
  const out = [], hx = CT.L / 2, hz = CT.Wd / 2, H = CT.H;
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    out.push([[x + sx * (hx - 0.07), y0 + H / 2, z + sz * (hz - 0.07)], [0.085, H / 2, 0.085], W, 0]);
  return out;
}

/** 닫힌 컨테이너 (길이 방향 x). tiers = 1 | 2, door = 문 끝 방향 +1(동) / −1(서) */
export function container(x, z, { tiers = 1, door = 1 } = {}) {
  const props = [], decals = [];
  for (let t = 0; t < tiers; t++) {
    const y0 = t * CT.H;
    // 몸통 크기는 전과 같게(바깥 치수 − 2 cm) — 판정(충돌·빛)이 바뀌지 않아 분석 도구로 검증한 길이 그대로. 옆 컨테이너와의 4 cm 틈은 모서리 기둥이 덮음
    props.push([[x, y0 + CT.H / 2, z], [CT.L / 2 - 0.02, CT.H / 2, CT.Wd / 2 - 0.02], bodyMat(door), 0]);
    decals.push(...posts(x, y0, z));
  }
  return { props, decals };
}

/** 문이 열린 컨테이너 (안이 빈 상자 — 옆벽·안쪽 끝벽·지붕은 얇은 판, 문짝 2장은 90° 젖혀 옆벽 바깥에). open = 열린 끝 +1 / −1 */
export function openContainer(x, z, open = 1) {
  const t = 0.05, hx = CT.L / 2, hz = CT.Wd / 2, h = CT.H / 2;
  const props = [
    [[x, h, z - hz + t], [hx, h, t], MAT.CONTAINER, 0], [[x, h, z + hz - t], [hx, h, t], MAT.CONTAINER, 0],   // 옆벽 (안팎 모두 골판 무늬)
    [[x - open * (hx - t), h, z], [t, h, hz], W, 0],                                        // 안쪽 끝벽
    [[x, CT.H - t, z], [hx, t, hz], W, 0],                                                  // 지붕
    [[x + open * (hx + 0.6), h, z - hz - 0.03], [0.6, h - 0.05, 0.03], W, 0],               // 젖힌 문짝
    [[x + open * (hx + 0.6), h, z + hz + 0.03], [0.6, h - 0.05, 0.03], W, 0],
  ];
  return { props, decals: posts(x, 0, z) };
}
