// [MINE] 셰이더 공통 조각: 감시 빛 데이터와 그림자 맵 조회(LIGHTS), 깊이 → 뷰 공간 위치 복원(VIEWPOS).
// 빛(감시 장치)은 최대 3개: 0·1 = 감시 카메라, 2 = 드론. 끄면 세기 uLInt[i] = 0.
// 수업 연결: W12 조명(스포트라이트 cos 비교, 1/d² 감쇠), 그림자 맵(PCF), W09 투영·역투영.

export const LIGHTS = /* glsl */`
#define NL 3
uniform vec3 uLPos[NL];
uniform vec3 uLDir[NL];
uniform vec2 uLCos[NL];      // (cos 안쪽, cos 바깥쪽) — 원뿔 가장자리를 부드럽게
uniform float uLInt[NL];     // 0 = 꺼짐
uniform mat4 uLVP[NL];       // 빛 시점의 투영 × 뷰 (그림자 맵을 만든 카메라)
uniform sampler2DShadow uShadow0, uShadow1, uShadow2;   // 비교 샘플러: texture(s, vec3(uv, 내 깊이)) → 0(가려짐)~1(보임)
uniform float uShadowTexel;
uniform float uSpotBias;    // 깊이 바이어스 (config.shadow.spotBias)
uniform float uLRange[NL];  // 빛이 닿는 최대 거리 (부피광 구간 자르기, 판정의 range와 같음)
const vec3 RED = vec3(1.0, 0.06, 0.04);

vec3 toShadowUV(mat4 vp, vec3 wp) { vec4 c = vp * vec4(wp, 1.0); return c.xyz / c.w * 0.5 + 0.5; }
// 그림자 맵 조회: '내 깊이 ≤ 그림자 맵 깊이(빛에서 가장 가까운 표면)'면 보임.
// 비교는 하드웨어가 하고(깊이 텍스처 비교 모드), 선형 필터를 켜 두면 이웃 2×2 텍셀 비교 결과를 쌍선형으로 섞어 준다(하드웨어 PCF).
// 여기서는 그 탭을 2×2개(텍셀 반 칸씩 어긋나게) 더 섞어 3×3 텍셀 폭의 부드러운 경계를 만든다 — 직접 9탭보다 텍스처 읽기 절반 이하.
float pcf4(sampler2DShadow s, vec3 c) {
  float o = uShadowTexel * 0.75;
  return 0.25 * (texture(s, vec3(c.xy + vec2(-o, -o), c.z)) + texture(s, vec3(c.xy + vec2(o, -o), c.z))
               + texture(s, vec3(c.xy + vec2(-o, o), c.z)) + texture(s, vec3(c.xy + vec2(o, o), c.z)));
}
float shadowTap(int i, vec3 c, bool soft) {
  if (i == 0) return soft ? pcf4(uShadow0, c) : texture(uShadow0, c);
  if (i == 1) return soft ? pcf4(uShadow1, c) : texture(uShadow1, c);
  return soft ? pcf4(uShadow2, c) : texture(uShadow2, c);
}
// 빛 i의 그림자 맵 좌표 (xy = 빛 화면 좌표 0..1, z = 깊이). 지직거림 무늬도 이 xy로 만든다
float spotShadowUV(int i, vec3 wp, bool soft, out vec2 luv) {
  vec3 c = toShadowUV(uLVP[i], wp);
  luv = c.xy;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 0.0;
  c.z -= uSpotBias;
  return shadowTap(i, c, soft);
}
float spotShadow(int i, vec3 wp, bool soft) { vec2 luv; return spotShadowUV(i, wp, soft, luv); }

// ---- 감시 빛의 '지직거림' (보이는 것만 흔들고, 원뿔 경계·그림자 = 판정은 그대로) ----
// 빛 화면 좌표(luv)의 가로줄마다 밝기를 24 Hz로 무작위로 흔들고, 가끔 줄을 점선처럼 찢고,
// 밝은 주사선 하나가 원뿔을 훑고 지나가게 한다 → 낡은 프로젝터·스캐너 같은 디지털 노이즈.
// 최소 밝기를 남겨 두어(0.35) 감시 범위는 항상 읽힌다.
uniform float uTime;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float glitchLight(int i, vec2 luv) {
  float fi = float(i);
  float tq = floor(uTime * 24.0);
  float row = floor(luv.y * 70.0);
  float g = 0.7 + 0.3 * hash12(vec2(row + fi * 131.0, tq));                       // 줄마다 밝기 흔들림
  float tear = step(0.93, hash12(vec2(floor(luv.y * 22.0) + fi * 17.0, floor(uTime * 11.0))));   // 가끔 찢어진 띠
  float dash = step(0.4, fract(luv.x * 26.0 + hash12(vec2(row, tq)) * 9.0));
  g *= mix(1.0, 0.35 + 0.65 * dash, tear);
  g *= 0.88 + 0.12 * hash12(vec2(fi * 7.0 + 3.0, tq));                              // 빔 전체 미세 떨림
  float sweep = fract(uTime * 0.45 + fi * 0.37);                                    // 훑고 지나가는 주사선
  g += 0.7 * exp(-abs(luv.y - sweep) * 90.0);
  return g;
}

// 스포트라이트 원뿔: 빛→점 방향과 빛의 축이 이루는 각의 cos을 안쪽/바깥쪽 cos과 비교
float coneOf(int i, vec3 p, out vec3 L, out float dist) {
  L = uLPos[i] - p; dist = length(L); L /= dist;
  return smoothstep(uLCos[i].y, uLCos[i].x, dot(-L, uLDir[i]));
}
`;

// 깊이 버퍼 값(0..1)과 화면 좌표 → 뷰 공간 위치 (투영 행렬의 역행렬)
export const VIEWPOS = /* glsl */`
uniform mat4 uInvProj;
vec3 viewPos(vec2 uv, float d) { vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
`;
