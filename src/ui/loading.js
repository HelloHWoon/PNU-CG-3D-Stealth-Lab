// [MINE] 스테이지 로딩 화면 (11/27 본인 요청): 검은 화면 + 맨 아래 얇은 빨간 줄(진행률).
//  줄은 가끔 짧게 어긋나는 글리치가 있음(CSS 애니메이션, style.css #loading). 광과민성 보호를 켜면 글리치 없음.
//  면적이 화면 높이의 0.3 % 정도인 선이라 깜빡임 기준(WCAG 2.3.1의 '넓은 면적')에는 걸리지 않지만, 보호 옵션에서는 그래도 끔.
const $ = (id) => document.getElementById(id);

export class Loading {
  constructor() { this.el = $('loading'); this.fill = $('loadFill'); }
  show() { this.set(0, true); this.el.hidden = false; document.body.classList.add('nohud'); }
  /** p = 0..1. instant = 애니메이션 없이 바로 */
  set(p, instant = false) {
    if (instant) { this.fill.style.transition = 'none'; void this.fill.offsetWidth; }
    this.fill.style.width = `${(Math.min(1, Math.max(0, p)) * 100).toFixed(1)}%`;
    if (instant) { void this.fill.offsetWidth; this.fill.style.transition = ''; }
  }
  hide() { this.el.hidden = true; }
  get visible() { return !this.el.hidden; }
}
