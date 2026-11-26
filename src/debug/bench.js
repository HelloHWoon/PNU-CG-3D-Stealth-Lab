// [MINE] 30초 성능 측정 (성공 기준 2: 30초 평균 55 fps 이상, 최저 45 fps 이상).
//  · 평균 fps = 프레임 수 / 걸린 시간
//  · 최저 fps = 1초 구간마다 잰 fps 중 가장 낮은 값
//  · 1% low = 프레임 시간을 정렬해 가장 느린 1 %의 경계값 → fps (가끔 끊기는지 보는 참고값)
//  · 끊김 = 50 ms를 넘긴 프레임 수
// 측정 중 바뀐 설정(해상도·MSAA 등)은 결과에 함께 적어, 서로 다른 조건을 한 결과로 섞지 않게 한다(이전 저장소 설계 기록 59번 교훈).
export class Bench {
  constructor() { this.active = false; this.result = null; }
  start(now, label) { this.active = true; this.t0 = now; this.last = now; this.frames = []; this.label = label; this.labels = new Set([label]); this.gpu = {}; this.gpuN = 0; this.result = null; }
  /** 매 프레임: dtMs = 이번 프레임 시간, label = 지금 설정 요약, gpu = 패스별 ms */
  frame(now, label, gpu) {
    if (!this.active) return;
    this.frames.push(now - this.last); this.last = now; this.labels.add(label);
    if (gpu) { for (const k in gpu) this.gpu[k] = (this.gpu[k] || 0) + gpu[k]; this.gpuN++; }
    if (now - this.t0 >= 30000) this.finish(now);
  }
  finish(now) {
    this.active = false;
    const f = this.frames.slice(1), total = (now - this.t0) / 1000;
    const avg = f.length / total;
    let minWin = Infinity, acc = 0, n = 0;
    for (const dt of f) { acc += dt; n++; if (acc >= 1000) { minWin = Math.min(minWin, n / (acc / 1000)); acc = 0; n = 0; } }
    const sorted = [...f].sort((a, b) => b - a);
    const p99 = sorted[Math.max(0, Math.floor(sorted.length * 0.01) - 1)] || 0;
    const gpu = Object.fromEntries(Object.entries(this.gpu).map(([k, v]) => [k, +(v / Math.max(1, this.gpuN)).toFixed(2)]));
    this.result = { avg: +avg.toFixed(1), min1s: +minWin.toFixed(1), low1: +(1000 / p99).toFixed(1), worstMs: +(sorted[0] || 0).toFixed(1),
      hitches: f.filter(x => x > 50).length, frames: f.length, settings: [...this.labels], gpuMs: gpu,
      pass: avg >= 55 && minWin >= 45 };
    console.log('[30초 측정]', JSON.stringify(this.result));
  }
  text(now) {
    if (this.active) return `30초 측정 중… ${((now - this.t0) / 1000).toFixed(0)}초 (B로 취소)`;
    if (!this.result) return 'B: 30초 측정';
    const r = this.result;
    return `30초 결과: 평균 ${r.avg} · 1초 최저 ${r.min1s} · 1% low ${r.low1} · 최악 ${r.worstMs} ms · 끊김 ${r.hitches} → 기준 ${r.pass ? '통과' : '미달'}`
      + `\n설정: ${r.settings.join(' / ')}\nGPU 평균: ${Object.entries(r.gpuMs).map(([k, v]) => `${k} ${v}`).join(' · ')}`;
  }
}
