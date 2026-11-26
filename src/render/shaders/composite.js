// [MINE] 최종 합성: HDR + 부피광(5탭 흐림) → ACES 톤 매핑 → 감마.
// 해킹한 카메라 화면이면 렌즈 왜곡(배럴)·흑백(빨강만 유지)·주사선·잡음·비네트.
// 수업 연결: W12 HDR·톤 매핑, 후처리.

export const compositeFrag = /* glsl */`
precision highp float;
in vec2 vUv; out vec4 fragColor;
uniform sampler2D tHDR, tVol;
uniform vec2 uVolTexel, uRes;
uniform float uCCTV, uAlarm, uNoiseT, uTimeScale, uExposure;
// [REF] ACES 근사식: Krzysztof Narkowicz, "ACES Filmic Tone Mapping Curve" (2016). 계수 그대로 사용
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 uv = vUv;
  if (uCCTV > 0.5) { vec2 c = uv * 2.0 - 1.0; c *= (1.0 + 0.07 * dot(c, c)) / 1.14; uv = c * 0.5 + 0.5; }
  vec3 col = texture(tHDR, uv).rgb;
  vec3 vol = texture(tVol, uv).rgb * 0.4;
  vol += (texture(tVol, uv + uVolTexel * vec2(1, 1)).rgb + texture(tVol, uv + uVolTexel * vec2(-1, 1)).rgb
        + texture(tVol, uv + uVolTexel * vec2(1, -1)).rgb + texture(tVol, uv + uVolTexel * vec2(-1, -1)).rgb) * 0.15;
  col += vol;
  col = aces(col * uExposure * (uCCTV > 0.5 ? 0.85 : 1.0));
  vec2 fc = gl_FragCoord.xy, q = vUv;
  if (uCCTV > 0.5) {
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    float redness = clamp((col.r - max(col.g, col.b)) * 2.0, 0.0, 1.0);
    col = mix(vec3(l) * vec3(0.92, 1.0, 0.98), col, redness);
    col *= 0.92 + 0.08 * sin(fc.y * 3.14159 * 0.5);
    col += (hash(fc * 1.7 + uNoiseT) - 0.5) * 0.06;
    col *= 0.55 + 0.45 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.35);
  } else {
    col *= 0.9 + 0.1 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.25);
    // 시간이 거의 멈췄을 때 가장자리를 살짝 식힌다 (멈춤 상태를 화면으로 알림)
    float edge = 1.0 - pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.6);
    col = mix(col, col * vec3(0.93, 0.96, 1.0), (1.0 - uTimeScale) * edge);
  }
  col = mix(col, vec3(1.0, 0.1, 0.08), uAlarm * 0.45);
  fragColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}`;
