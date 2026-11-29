// [MINE] 스테이지 목록 (11/27). 스테이지를 추가·삭제할 때는 이 파일의 배열만 고친다.
//  · CAMPAIGN: 새 게임으로 순서대로 진행하는 스테이지 (통과하면 다음 것)
//  · LAB: 실험실(메인 메뉴 → 실험실)에서 고르는 방 — 수치 조절 실험용 (캠페인 진행·저장과 따로)
//  · MENU_ROOM: 메인 메뉴 뒤 연출용 방
// 새 스테이지 만들기: stages/ 아래에 파일 하나(kit.js의 makeRoom 등으로) → 여기 import + 배열에 한 줄.
// 진행 저장은 스테이지 id(문자열)로 하므로 순서를 바꾸거나 중간을 지워도 저장이 엉뚱한 방을 가리키지 않음 (없는 id면 첫 스테이지).
import { checkStage } from './kit.js';
import { MAX_LIGHTS } from '../render/pipeline.js';
import { STAGE1 } from './stages/stage1.js';
import { STAGE2 } from './stages/stage2.js';
import { STAGE3 } from './stages/stage3.js';
import { TEST01 } from './stages/test01.js';
import { MENU_ROOM } from './stages/menu.js';

export const CAMPAIGN = [STAGE1, STAGE2, STAGE3];
export const LAB = [TEST01];
export { MENU_ROOM };

for (const s of [...CAMPAIGN, ...LAB, MENU_ROOM]) checkStage(s, MAX_LIGHTS);   // 잘못 적은 데이터는 시작할 때 바로 오류

export const findStage = (id) => [...CAMPAIGN, ...LAB].find(s => s.id === id) ?? null;
export const isLab = (def) => LAB.includes(def);
/** 캠페인에서 다음 스테이지 (마지막이거나 실험실 방이면 null) */
export const nextStage = (def) => { const i = CAMPAIGN.indexOf(def); return i >= 0 ? CAMPAIGN[i + 1] ?? null : null; };
