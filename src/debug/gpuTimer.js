// [MINE] 패스별 GPU 시간 측정 (EXT_disjoint_timer_query_webgl2) — 미용실 저장소 src/debug/gpuTimer.js에서 그대로 가져옴
// begin(이름) … end()로 감싼 GL 명령이 GPU에서 걸린 시간을 비동기로 받아 0.5초 평균을 낸다.
// 쿼리는 겹칠 수 없으므로 패스를 차례대로만 감싼다. 확장이 없는 환경에서는 아무것도 하지 않는다.
export class GpuTimer {
  constructor(gl) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.pending = [];        // { q, name }
    this.acc = {};            // name → { sum, n, last }
    this.active = null;
    this.avg = {};
    this.t0 = performance.now();
  }
  get ok() { return !!this.ext; }
  begin(name) {
    if (!this.ext || this.active) return;
    const q = this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = { q, name };
  }
  end() {
    if (!this.ext || !this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }
  // 매 프레임 한 번: 끝난 쿼리 결과를 모은다
  poll(now) {
    if (!this.ext) return;
    const gl = this.gl;
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.pending.length) {
      const { q, name } = this.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
      gl.deleteQuery(q);
      this.pending.shift();
      if (disjoint) continue;
      const a = this.acc[name] || (this.acc[name] = { sum: 0, n: 0, frames: 0 });
      a.sum += ns / 1e6; a.n++;
    }
    if (now - this.t0 > 500) {
      const span = (now - this.t0) / 1000;
      this.avg = {};
      for (const [k, a] of Object.entries(this.acc)) this.avg[k] = { perCall: a.sum / Math.max(a.n, 1), perSec: a.sum / span, calls: a.n / span };
      this.acc = {};
      this.t0 = now;
    }
  }
  /** 패스별 프레임당 평균 ms (30초 측정에 넘김) */
  perFrame(fps) { return Object.fromEntries(Object.entries(this.avg).map(([k, v]) => [k, v.perSec / Math.max(fps, 1)])); }
  // 프레임당 평균 ms(= 초당 합 / fps)로 보여 준다
  text(fps) {
    if (!this.ext) return 'GPU 시간: 이 환경에서 측정 불가';
    const e = Object.entries(this.avg);
    if (!e.length) return 'GPU 시간: 측정 중…';
    let total = 0;
    const parts = e.map(([k, v]) => { const perFrame = v.perSec / Math.max(fps, 1); total += perFrame; return `${k} ${perFrame.toFixed(2)}`; });
    return `GPU ms/프레임: ${parts.join(' · ')} · 합 ${total.toFixed(2)} (예산 16.7)`;
  }
}
