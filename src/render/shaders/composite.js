// [MINE] 최종 합성: HDR + 부피광 → 노출 → ACES 톤 매핑 → 감마, 그리고 해킹 모드 화면.
//
// 해킹 모드(uHack 0→1로 전환): 스캔 장치에 오류가 난 듯한 화면 (참고: 디트로이트 비컴 휴먼의 스캔 오류 연출 '느낌'만, UI·문구는 가져오지 않음)
//  · 면은 거의 검게(어두운 적갈색) → '면은 투명', 테두리(앞 = 밝은 주황빨강, 벽 너머 = 어두운 빨강)와 대상만 빛남
//  · 가로 글리치: 높이가 제각각인 띠를 무작위로 옆으로 밀고, 줄마다 길이가 다른 가로 번짐(스트릭)
//  · 색수차(빨강·파랑 채널 어긋남), 주사선, 거친 잡음, 강한 비네트
//  · 감시 빛(부피광)은 해킹 모드에서도 남겨 감시 범위를 계획에 쓸 수 있게
// 수업 연결: W12 HDR·톤 매핑, 후처리(화면 공간 효과), W10 렌더 타깃 합성.

export const compositeFrag = /* glsl */`
precision highp float;
#define T(s, uv) textureLod(s, uv, 0.0)
in vec2 vUv; out vec4 fragColor;
uniform sampler2D tHDR, tVol, tHack;
uniform vec2 uVolTexel, uRes;
uniform float uCCTV, uAlarm, uNoiseT, uTimeScale, uExposure;
uniform float uHack;      // 해킹 모드 정도 0..1
uniform float uBurst;     // 전환 순간의 강한 글리치 1→0
uniform float uTime;      // 실제 시간 (글리치 움직임은 세상 시간과 무관하게)
uniform float uDRed, uDTear, uDOff;   // 발각 연출: 붉게 물듦, 찢김·블록 깨짐, 전원 차단 (0..1)
// [REF] ACES 근사식: Krzysztof Narkowicz, "ACES Filmic Tone Mapping Curve" (2016). 계수 그대로 사용
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

vec3 vol(vec2 uv) {
  vec3 v = T(tVol, uv).rgb * 0.4;
  v += (T(tVol, uv + uVolTexel * vec2(1, 1)).rgb + T(tVol, uv + uVolTexel * vec2(-1, 1)).rgb
      + T(tVol, uv + uVolTexel * vec2(1, -1)).rgb + T(tVol, uv + uVolTexel * vec2(-1, -1)).rgb) * 0.15;
  return v;
}
// 빨간 빛줄기: 흰 배경에 빨강을 더하면 분홍이 되어 묻히므로, 빛줄기가 짙은 만큼 배경의 초록·파랑을 빼서(물들임) 붉게 만든 뒤 조금 더한다
vec3 withBeam(vec3 hdr, vec3 v) {
  float a = 1.0 - exp(-9.0 * (v.r + v.g + v.b));
  return mix(hdr, hdr * vec3(0.9, 0.03, 0.025), a * 0.95) + v * 0.4;
}
vec3 normalView(vec2 uv) { return aces(withBeam(T(tHDR, uv).rgb, vol(uv)) * uExposure); }

#ifdef HACK
// 해킹 모드: 장면 밝기는 아주 어두운 적갈색 바탕으로만, 그 위에 테두리·대상·감시 빛
vec3 hackView(vec2 uv, float streak, vec3 v) {
  vec3 hdr = T(tHDR, uv).rgb;
  float lum = dot(aces(hdr * uExposure), vec3(0.299, 0.587, 0.114));
  vec3 col = vec3(0.05, 0.012, 0.01) * (0.25 + 0.75 * lum);                  // 면: 거의 검게
  // 테두리·대상: 가로 번짐 — 왼쪽으로 몇 탭 더 읽어 꼬리를 만든다 (줄마다 길이 다름)
  vec4 h = T(tHack, uv);
  if (streak > 0.0) for (int k = 1; k <= 5; k++) h += T(tHack, uv - vec2(streak * float(k) / 5.0, 0.0)) * (0.32 - 0.05 * float(k));
  h = clamp(h, 0.0, 1.5);
  col += vec3(1.0, 0.34, 0.16) * h.r * 0.9;                                  // 앞 테두리: 주황빨강
  col += vec3(0.55, 0.08, 0.05) * h.g * 0.55;                                // 벽 너머 테두리: 어두운 빨강
  float pulse = 0.8 + 0.2 * sin(uTime * 9.0);
  col += vec3(1.0, 0.12, 0.06) * h.b * 0.9 * pulse;                          // 해킹 대상
  col += vec3(1.0, 0.85, 0.8) * h.a * 0.35;                                  // 고른 대상은 더 하얗게 빛남
  col += v * uExposure * vec3(1.0, 0.4, 0.25) * 0.55;                  // 감시 빛: 주황빛 번짐
  return col;
}
#endif

#ifdef DEATH
// 발각 연출: '내가 해킹당함' — 해킹 모드(어두운 바탕 + 가로 띠 글리치)와 겹치지 않게
//  · 세로 찢김: 폭이 제각각인 세로 띠 일부를 위아래로 밀기 (해킹 모드는 가로)
//  · 블록 깨짐: 손상된 영상처럼 일부 칸을 큰 블록으로 뭉개고 색 채널을 돌림
//  · 붉게 물듦: 밝기만 남기고 빨강으로 (흰 공간이 경고색으로)
//  · 전원 차단: 화면이 가운데 가로선으로 오므라들며 꺼짐(옛 브라운관). 화면 전체가 번쩍이는 효과는 쓰지 않음
vec3 deathView(vec2 uv, vec2 fc) {
  float tq = floor(uTime * 12.0);
  float colW = mix(0.012, 0.07, hash(vec2(tq, 9.7)));
  float cb = floor(uv.x / colW);
  float sel = step(1.0 - 0.45 * uDTear, hash(vec2(cb, tq)));
  vec2 u = uv + vec2(0.0, (hash(vec2(cb, tq + 3.0)) - 0.5) * 0.12 * sel * uDTear);
  vec2 grid = vec2(48.0, 27.0), blk = floor(uv * grid);
  float bh = hash(blk + vec2(tq * 1.7, tq * 0.3)), bsel = step(1.0 - 0.07 * uDTear, bh);
  u = mix(u, (floor(u * grid * 0.5) + 0.5) / (grid * 0.5), bsel);
  // 전원 차단: 화면을 세로로 눌러 가운데 띠에 담음
  float sq = clamp(uDOff / 0.7, 0.0, 1.0), hh = mix(1.0, 0.004, sq * sq);
  u.y = 0.5 + (u.y - 0.5) / hh;
  vec3 c = normalView(clamp(u, 0.0, 1.0));
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  // 초록·파랑을 거의 다 빼야 감마 뒤에도 분홍이 아니라 진한 빨강 (world.js의 감시 범위 빨강과 같은 이유)
  c = mix(c, vec3(l * 0.92, l * 0.015, l * 0.012), min(1.0, uDRed * 1.12));   // 남은 흰빛 10 %만 있어도 감마 뒤 분홍이 됨 → 끝에는 완전히
  // 깨진 블록: 절반은 어둡게, 절반은 밝게 튐 (같은 빨강 계열 — 다른 색이 끼면 해킹 모드와 헷갈리고 산만함)
  c = mix(c, bh > 1.0 - 0.05 * uDTear ? c * 0.25 : min(c * 1.6 + vec3(0.15, 0.02, 0.02), 1.0), bsel);
  c += (hash(fc + fract(uTime) * 57.0) - 0.5) * 0.12 * uDTear;
  float band = abs(uv.y - 0.5) * 2.0;
  c *= step(band, hh);
  c += vec3(0.9, 0.04, 0.03) * step(band, hh) * sq * 0.6;             // 오므라든 띠는 밝은 빨강으로
  c *= 1.0 - smoothstep(0.7, 1.0, uDOff);
  return c;
}
#endif

void main() {
  vec2 uv = vUv, fc = gl_FragCoord.xy, q = vUv;
  if (uCCTV > 0.5) { vec2 c = uv * 2.0 - 1.0; c *= (1.0 + 0.07 * dot(c, c)) / 1.14; uv = c * 0.5 + 0.5; }

  vec3 col;
#if defined(DEATH)
  col = deathView(uv, fc);
#elif !defined(HACK)
  col = normalView(uv);
#else
  {
    float H = uHack, B = uBurst;
    // 가로 띠 밀기: 띠 높이·위치는 초당 ~14번 바뀜, 일부 띠만 옆으로
    float tq = floor(uTime * 14.0);
    float bandH = mix(0.006, 0.045, hash(vec2(tq, 3.1)));
    float band = floor(uv.y / bandH);
    float r = hash(vec2(band, tq));
    float sel = smoothstep(0.80 - 0.5 * B, 1.0, r);
    vec2 huv = uv + vec2((hash(vec2(band, tq + 7.0)) - 0.5) * 0.08 * sel * (0.5 + B), 0.0);
    // 가로 번짐은 일부 줄(약 30 %)에만, 길이는 대부분 짧고 가끔 길게
    float rr = hash(vec2(floor(uv.y * 270.0), floor(uTime * 9.0)));
    float streak = rr > 0.7 - 0.3 * B ? (0.004 + 0.06 * pow(hash(vec2(floor(uv.y * 270.0), 5.0 + floor(uTime * 9.0))), 4.0)) * (1.0 + 2.0 * B) : 0.0;
    vec3 v = vol(huv);                         // 부피광은 한 번만 읽음 (1차: 해킹 화면·일반 화면에서 두 번씩 → 합성 4.4 ms)
    vec3 hc = hackView(huv, streak, v);
    // 색수차: 테두리를 좌우로 어긋나게 한 번씩 더 읽어 빨강·파랑 테두리 번짐 (전체를 세 번 그리면 비싸서 테두리만)
    float ca = 0.0025 + 0.01 * B;
    vec4 hl = T(tHack, huv + vec2(ca, 0.0)), hr = T(tHack, huv - vec2(ca, 0.0));
    hc.r += (hl.r + hl.b) * 0.3; hc.gb += hr.r * vec2(0.02, 0.12);
    hc *= 0.86 + 0.14 * sin(fc.y * 3.14159 * 0.5);                               // 주사선
    hc += (hash(fc + fract(uTime) * 91.0) - 0.5) * 0.035;                        // 잡음
    hc *= 0.35 + 0.65 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.45); // 비네트
    // 전환: 화면이 위에서부터가 아니라 띠 단위로 깜빡이며 바뀜. 다 바뀐 뒤에는 일반 화면을 계산하지 않음
    float m = clamp((H - 0.6 * r) / 0.4, 0.0, 1.0);
    col = m >= 1.0 ? hc : mix(normalView(uv), hc, m);
  }
#endif
  if (uCCTV > 0.5) {
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    float redness = clamp((col.r - max(col.g, col.b)) * 2.0, 0.0, 1.0);
    col = mix(vec3(l) * vec3(0.92, 1.0, 0.98), col, redness);
    col *= 0.92 + 0.08 * sin(fc.y * 3.14159 * 0.5);
    col += (hash(fc * 1.7 + uNoiseT) - 0.5) * 0.06;
    col *= 0.55 + 0.45 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.35);
  } else {
    col *= mix(0.94 + 0.06 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.25), 1.0, uHack);
  }
  col = mix(col, vec3(1.0, 0.1, 0.08), uAlarm * 0.45);
  fragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
}`;
