// [MINE] 광과민성 경고 (11/30 본인 결정: 보호 모드 기본값은 '끔', 대신 게임을 처음 열 때 한 번 경고를 띄움)
//  · 처음 실행(브라우저 저장소에 '봤음'이 없음)에만, 메인 화면이 뜬 뒤 그 위에 — 고른 뒤에는 다시 안 나옴(옵션에서 언제든 바꿀 수 있음)
//  · [보호 켜고 시작] = 옵션의 광과민성 보호를 켬(발각 지직거림·해킹 모드 전환 띠를 줄임) / [그대로 시작]
//  · 저장소를 못 쓰는 환경(사생활 보호 창 등)이면 열 때마다 나옴 — 경고가 안 나오는 쪽보다 안전
import { L } from '../i18n.js';

const KEY = 'stealth-lab.photosensitive-warning.v1';
const seen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const mark = () => { try { localStorage.setItem(KEY, '1'); } catch { /* 저장 불가 */ } };

/** 처음이면 경고를 띄우고, 고르면 onChoose(protect: boolean)를 부름 */
export function photoWarning(onChoose) {
  if (seen()) return;
  const el = document.createElement('div');
  el.id = 'psWarn';
  el.innerHTML = `<div class="pw" role="dialog" aria-modal="true" aria-labelledby="psT">
    <div class="pk">${L('광과민성 경고', 'PHOTOSENSITIVITY WARNING')}</div>
    <h2 id="psT">${L('이 게임에는 빠른 깜빡임과 화면 지직거림이 있습니다', 'This game contains flashing and screen glitch effects')}</h2>
    <p>${L('감시 카메라에 발각될 때의 화면 찢어짐·깜빡임, 해킹 모드로 들어가고 나올 때의 띠 효과가 나옵니다. 빛에 민감하거나 광과민성 발작을 겪은 적이 있다면 보호 모드를 켜 주세요.',
      'Being detected tears and flickers the screen, and switching hack mode shows glitch bands. If you are sensitive to light or have experienced photosensitive seizures, turn on protection.')}</p>
    <p class="dim">${L('옵션 → 광과민성 보호에서 언제든 바꿀 수 있습니다.', 'You can change this anytime in Options → Photosensitivity protection.')}</p>
    <div class="pb"><button type="button" data-p="1">${L('보호 켜고 시작', 'Turn on protection')}</button><button type="button" data-p="0" class="sub">${L('그대로 시작', 'Continue without')}</button></div>
  </div>`;
  document.body.appendChild(el);
  el.querySelector('button[data-p="1"]').focus();
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    mark(); el.remove(); onChoose(b.dataset.p === '1');
  });
}
