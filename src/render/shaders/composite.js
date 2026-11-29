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
uniform sampler2D tHDR, tVol, tHack, tCov;   // tCov = 분석한 장치의 감시 범위 (R 보이는 바닥, G 벽 너머 바닥, B 원뿔 윤곽선)
uniform vec2 uVolTexel, uRes;
uniform float uCCTV, uAlarm, uNoiseT, uTimeScale, uExposure;
uniform float uHack;      // 해킹 모드 정도 0..1
uniform float uSmooth;    // 1 = 해킹 ↔ 일반 전환을 화면 전체 크로스페이드로 (생성 연출: 줄마다 번갈아 바뀌는 전환이 눈부심)
uniform float uGlitch;    // 생성 연출(BUILDFX 판) 지직거림 세기 0..1
uniform float uBurst;     // 전환 순간의 강한 글리치 1→0
uniform float uTime;      // 실제 시간 (글리치 움직임은 세상 시간과 무관하게)
uniform float uDRed, uDTear, uDOff;   // 발각 연출: 붉게 물듦, 선 지직거림, 전원 차단 (0..1)
uniform float uSafe;      // 광과민성 보호 0/1: 넓은 면적이 초당 3번 넘게 밝기가 바뀌는 효과를 줄임 (WCAG 2.3.1)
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
  // 감시 범위 (분석한 장치만): 테두리보다 어둡게 — 빗금이 끊긴 자리가 사각지대
  vec4 cv = T(tCov, uv);
  col += vec3(1.0, 0.16, 0.07) * cv.r * 0.65 + vec3(0.65, 0.07, 0.04) * cv.g * 0.4 + vec3(1.0, 0.32, 0.16) * cv.b * 0.55;
  col += vec3(0.12, 0.85, 1.0) * cv.a * 0.8;   // 스캔한 단말기 → 문 연결 경로 (청록 = 조작 가능한 것)
  return col;
}
#endif

#ifdef DEATH
// 발각 연출: '내가 해킹당함' — 신호가 잡히지 않는 화면 (해킹 모드의 '두꺼운 띠 + 어두운 바탕'과 구분: 가는 선 + 빨강)
//  · 가는 선 지직거림: 2~3픽셀 높이 줄 일부를 옆으로 밀고 밝게·어둡게 (11/26 본인 요청: 블록 모자이크 → 선)
//    줄을 고르는 확률을 느린 큰 띠 잡음으로 묶어, 선이 한곳에 몰려 생겼다 사라지게
//  · 굴러가는 띠: 화면을 위로 천천히 지나가는 넓은 띠 안에서 선이 더 많이·크게 밀림 (아날로그 신호가 어긋날 때처럼)
//  · 붉게 물듦: 밝기만 남기고 빨강으로 (흰 공간이 경고색으로)
//  · 전원 차단: 화면이 가운데 가로선으로 오므라들며 꺼짐(옛 브라운관). 화면 전체가 번쩍이는 효과는 쓰지 않음
vec3 deathView(vec2 uv, vec2 fc) {
  float tq = floor(uTime * 24.0), tq2 = floor(uTime * 6.0);
  float row = floor(fc.y / 2.5);                                         // 가는 줄 (약 2.5픽셀)
  float roll = fract(uTime * 0.45), dy = abs(uv.y - roll); dy = min(dy, 1.0 - dy);
  float inRoll = 1.0 - smoothstep(0.02, 0.07, dy);                      // 굴러가는 띠 안
  float cluster = smoothstep(0.55, 1.0, hash(vec2(floor(uv.y * 14.0), tq2)));   // 선이 몰리는 큰 띠
  // 보호 켬: 동시에 바뀌는 줄을 12 %로 묶음(어느 시야 10° 범위에서도 25 % 미만), 몰림·굴러가는 띠 없음
  float p = uDTear * mix(0.04 + 0.35 * cluster + 0.5 * inRoll, 0.12, uSafe);
  float r = hash(vec2(row, tq)), sel = step(1.0 - p, r);
  float shift = (hash(vec2(row, tq + 7.0)) - 0.5) * (0.025 + 0.06 * inRoll) * uDTear;
  vec2 u = uv + vec2(shift * sel, 0.0);
  // 전원 차단: 화면을 세로로 눌러 가운데 띠에 담음
  float sq = clamp(uDOff / 0.7, 0.0, 1.0), hh = mix(1.0, 0.004, sq * sq);
  u.y = 0.5 + (u.y - 0.5) / hh;
  vec3 c = normalView(clamp(u, 0.0, 1.0));
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  // 초록·파랑을 거의 다 빼야 감마 뒤에도 분홍이 아니라 진한 빨강 (world.js의 감시 범위 빨강과 같은 이유)
  c = mix(c, vec3(l * 0.92, l * 0.015, l * 0.012), min(1.0, uDRed * 1.12));   // 남은 흰빛 10 %만 있어도 감마 뒤 분홍이 됨 → 끝에는 완전히
  // 고른 줄: 절반은 어둡게, 절반은 밝게 (같은 빨강 계열)
  float lit = hash(vec2(row, tq + 3.0));
  // 보호 켬: 밝기 변화를 ±7 %로 (번쩍임 기준은 10 % 이상) — 선은 '옆으로 밀림'으로만 보임
  vec3 strong = lit > 0.5 ? c * 0.3 : min(c * 1.5 + vec3(0.12, 0.015, 0.01), 1.0);
  vec3 mild = c * (lit > 0.5 ? 0.93 : 1.07);
  c = mix(c, mix(strong, mild, uSafe), sel * 0.85);
  c *= 1.0 - 0.18 * inRoll * uDTear * (1.0 - uSafe);                    // 굴러가는 띠는 살짝 어둡게
  c += (hash(fc + fract(uTime) * 57.0) - 0.5) * 0.1 * uDTear;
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
#elif defined(BUILDFX)
  {
    // 시험실 생성 중 일반 화면: 1~3픽셀 가는 선 일부(최대 약 9 %)가 옆으로 밀리고 청록으로 살짝 물듦 ('맵을 불러오는 중')
    //  넓은 면적이 번쩍이지 않게 선만, 광과민성 보호면 선 수·밀림 줄임
    float tq = floor(uTime * 18.0);
    float lh = mix(1.0, 3.0, hash(vec2(tq, 1.7))) / uRes.y;
    float ln = floor(uv.y / lh);
    float sel = step(1.0 - 0.09 * uGlitch * (1.0 - 0.7 * uSafe), hash(vec2(ln, tq)));
    vec2 guv = uv + vec2((hash(vec2(ln, tq + 3.0)) - 0.5) * 0.05 * sel * uGlitch * (1.0 - 0.6 * uSafe), 0.0);
    col = normalView(guv);
    col = mix(col, col * vec3(0.7, 1.0, 1.06) + vec3(0.0, 0.04, 0.05), sel * 0.7);
  }
#elif !defined(HACK)
  // 감시 카메라 화면 (11/29 2차): 해상도 낮은 영상 느낌 — 화면을 약 400줄 기준 블록으로 묶어 읽음 (1080p에서 약 2.7픽셀).
  //  보이는 것만 거칠어지고 계산은 그대로(비용 ≈ 0). 일반 화면에는 이 줄이 없음(uCCTV 분기)
  if (uCCTV > 0.5) { vec2 bpx = vec2(max(1.5, uRes.y / 400.0)); uv = (floor(uv * uRes / bpx) + 0.5) * bpx / uRes; }
  col = normalView(uv);
#else
  {
    float H = uHack, B = uBurst;
    // 가는 선 밀기 (11/27: 화면 높이의 0.6~4.5 % 두꺼운 띠 → 1~3픽셀 선. 두꺼운 띠가 세로 테두리를 계단처럼 끊어 네모 모자이크로 보였음)
    //  선 높이·위치는 초당 ~14번 바뀜, 일부 선(약 7 %, 전환 순간엔 더 많이)만 옆으로 짧게 밀림
    //  발각 화면(선이 한곳에 몰려 굴러가는 띠, 빨갛게 물듦, 마지막에 꺼짐)과는 '드문드문·주황·어두운 바탕'으로 구분
    float tq = floor(uTime * 14.0);
    float bandH = mix(1.0, 3.0, hash(vec2(tq, 3.1))) / uRes.y;
    float band = floor(uv.y / bandH);
    float r = hash(vec2(band, tq));
    float sel = smoothstep(0.93 - 0.3 * B, 1.0, r);
    vec2 huv = uv + vec2((hash(vec2(band, tq + 7.0)) - 0.5) * 0.035 * sel * (0.5 + B) * (1.0 - 0.6 * uSafe), 0.0);
    // 가로 번짐은 일부 줄(약 30 %)에만, 길이는 대부분 짧고 가끔 길게
    float rr = hash(vec2(floor(uv.y * 270.0), floor(uTime * 9.0)));
    float streak = rr > 0.7 - 0.3 * B ? (0.004 + 0.06 * pow(hash(vec2(floor(uv.y * 270.0), 5.0 + floor(uTime * 9.0))), 4.0)) * (1.0 + 2.0 * B) : 0.0;
    vec3 v = vol(huv);                         // 부피광은 한 번만 읽음 (1차: 해킹 화면·일반 화면에서 두 번씩 → 합성 4.4 ms)
    vec3 hc = hackView(huv, streak, v);
    // 색수차: 테두리를 좌우로 어긋나게 한 번씩 더 읽어 빨강·파랑 테두리 번짐 (전체를 세 번 그리면 비싸서 테두리만)
    float ca = 0.0025 + 0.01 * B;
    vec4 hl = T(tHack, huv + vec2(ca, 0.0)), hr = T(tHack, huv - vec2(ca, 0.0));
    hc.r += (hl.r + hl.b) * 0.3; hc.gb += hr.r * vec2(0.02, 0.12);
    hc *= 1.0 + 0.35 * sel * (1.0 - 0.8 * uSafe);                               // 밀린 선은 살짝 밝게
    hc *= 0.86 + 0.14 * sin(fc.y * 3.14159 * 0.5);                               // 주사선
    hc += (hash(fc + fract(uTime) * 91.0) - 0.5) * 0.035;                        // 잡음
    hc *= 0.35 + 0.65 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.45); // 비네트
    // 전환: 화면이 위에서부터가 아니라 띠 단위로 깜빡이며 바뀜. 다 바뀐 뒤에는 일반 화면을 계산하지 않음
    // 광과민성 보호 켬: 띠마다 앞뒤로 깜빡이지 않고 화면 전체가 한 번에 부드럽게 바뀜 (띠의 r이 초당 14번 바뀌어 흰 화면 ↔ 어두운 화면이 오가므로)
    float m = mix(clamp((H - 0.6 * r) / 0.4, 0.0, 1.0), H, max(uSafe, uSmooth));
    // 전환 중의 일반 화면은 이미 읽은 부피광(v)을 다시 써서 계산 (11/27 성능: 분기를 펼치는 ANGLE에서 다 바뀐 뒤에도 부피광 5탭 + HDR을 한 번 더 읽고 있었음)
    vec3 nv = aces(withBeam(T(tHDR, uv).rgb, v) * uExposure);
    col = mix(nv, hc, m);
  }
#endif
  if (uCCTV > 0.5) {
    // 감시 카메라 화면 효과(흑백 + 빨강 유지 · 주사선 · 잡음 · 비네트). 해킹 화면에서는 빼서 1인칭 해킹 모드와 같은 색감
    //  (11/27: 메뉴 컷 2에서 해킹 화면의 적갈색 바탕이 흑백으로 바뀌어 검게 보였음 → 해킹 정도만큼 원래 색으로)
    // 11/29 2차: 세계가 원래 흰색·회색이라 흑백만으로는 일반 화면과 거의 같았음(본인 지적) →
    //  ① 대비를 키운 단색 회색 '모니터 밝기': 흰 벽이 중간 회색(약 0.35 선형 ≈ sRGB 160)으로, 어두운 곳은 더 눌림. 아주 약간 차가운 쪽 (색은 회색 범위 안)
    //  ② 빨강(감시 범위)과 청록(조작 가능한 것)은 원래 색 그대로 — 시점 보기로 다른 카메라 범위·키패드 등을 읽을 수 있게
    //  ③ 주사선은 고정(깜빡이지 않음, 광과민성 기준), 2픽셀 간격 밝기 ±6 %
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    float l2 = smoothstep(0.12, 0.97, l);
    vec3 mono = mix(vec3(0.012), vec3(0.4), l2) * vec3(0.96, 1.0, 1.04);
    float redness = clamp((col.r - max(col.g, col.b)) * 2.0, 0.0, 1.0);
    float cyanness = clamp((min(col.g, col.b) - col.r) * 2.0, 0.0, 1.0);
    vec3 cc = mix(mono, col, max(redness, cyanness));
    cc *= 0.94 + 0.06 * sign(sin(fc.y * 3.14159 * 0.5));
    cc += (hash(fc * 1.7 + uNoiseT) - 0.5) * 0.06;
    cc *= 0.55 + 0.45 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.35);
    col = mix(cc, col, uHack);
  } else {
    col *= mix(0.94 + 0.06 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.25), 1.0, uHack);
  }
  col = mix(col, vec3(1.0, 0.1, 0.08), uAlarm * 0.45);
  fragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
}`;
