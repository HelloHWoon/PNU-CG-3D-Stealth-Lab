// [MINE] 시간 두 개: 실제 시간(플레이어 시점·UI)과 세상 시간(감시 장치·드론·노출도·효과 타이머).
// 세상 시간 = 실제 시간 × 배율. 배율은 목표값으로 지수적으로 다가간다(갑자기 멈추거나 튀지 않게).
import { CONFIG } from './config.js';

export class Clock {
  constructor() {
    this.real = 0;        // 실제 경과 시간 (s)
    this.world = 0;       // 세상 경과 시간 (s)
    this.scale = 1;       // 지금 배율
    this.dtReal = 0;
    this.dtWorld = 0;
  }
  reset() { this.world = 0; }
  /** dt: 이번 프레임 실제 시간, target: 원하는 배율 */
  tick(dt, target) {
    this.scale += (target - this.scale) * Math.min(1, dt * CONFIG.time.response);
    this.dtReal = dt;
    this.dtWorld = dt * this.scale;
    this.real += dt;
    this.world += this.dtWorld;
    return this.dtWorld;
  }
}
