// [MINE] 셰이더 공통 조각: 감시 빛 데이터와 그림자 맵 조회(LIGHTS), 깊이 → 뷰 공간 위치 복원(VIEWPOS).
// 빛(감시 장치)은 최대 5개 (11/29: 3 → 5, 2스테이지 = 감시 카메라 4 + 드론 1): 감시 카메라 먼저, 드론 뒤. 끄면 세기 uLInt[i] = 0.
// 수업 연결: W12 조명(스포트라이트 cos 비교, 1/d² 감쇠), 그림자 맵(PCF), W09 투영·역투영.

export const LIGHTS = /* glsl */`
#define NL 5
uniform vec3 uLPos[NL];
uniform vec3 uLDir[NL];
uniform vec2 uLCos[NL];      // (cos 안쪽, cos 바깥쪽) — 원뿔 가장자리를 부드럽게
uniform float uLInt[NL];     // 0 = 꺼짐
uniform mat4 uLVP[NL];       // 빛 시점의 투영 × 뷰 (그림자 맵을 만든 카메라)
uniform sampler2DShadow uShadow0, uShadow1, uShadow2, uShadow3, uShadow4;   // 비교 샘플러: texture(s, vec3(uv, 내 깊이)) → 0(가려짐)~1(보임)
uniform float uShadowTexel;
uniform float uSpotBias;    // 깊이 바이어스 (config.shadow.spotBias)
uniform float uPcf;         // 1 = 부드러운 그림자(PCF 4탭), 0 = 탭 하나 (실험실 조정 콘솔에서 비교, 11/30)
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
  if (i == 2) return soft ? pcf4(uShadow2, c) : texture(uShadow2, c);
  if (i == 3) return soft ? pcf4(uShadow3, c) : texture(uShadow3, c);
  return soft ? pcf4(uShadow4, c) : texture(uShadow4, c);
}
// 빛 i의 그림자 맵 좌표 (xy = 빛 화면 좌표 0..1, z = 깊이)
float spotShadowUV(int i, vec3 wp, bool soft, out vec2 luv) {
  vec3 c = toShadowUV(uLVP[i], wp);
  luv = c.xy;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 0.0;
  c.z -= uSpotBias;
  return shadowTap(i, c, soft);
}
float spotShadow(int i, vec3 wp, bool soft) { vec2 luv; return spotShadowUV(i, wp, soft, luv); }

// 감시 빛의 '지직거림'은 11/26에 2단계로 줄였다가 본인 요청으로 없앰(설계 기록 127~129번): 빨간 빛만 남김.
uniform float uTime;

// 스포트라이트 원뿔: 빛→점 방향과 빛의 축이 이루는 각의 cos을 안쪽/바깥쪽 cos과 비교
float coneOf(int i, vec3 p, out vec3 L, out float dist) {
  L = uLPos[i] - p; dist = length(L); L /= dist;
  if (dist > uLRange[i]) return 0.0;   // 감시 거리 밖 = 0 (판정 lightSees와 같은 규칙. 11/29: 카메라별 거리 9 m가 생기며 화면 ≠ 판정이던 것 수정, 먼 화소는 그림자 조회도 건너뜀)
  return smoothstep(uLCos[i].y, uLCos[i].x, dot(-L, uLDir[i]));
}
`;

// 깊이 버퍼 값(0..1)과 화면 좌표 → 뷰 공간 위치 (투영 행렬의 역행렬)
export const VIEWPOS = /* glsl */`
uniform mat4 uInvProj;
vec3 viewPos(vec2 uv, float d) { vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
`;
