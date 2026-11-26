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
uniform sampler2D uShadow0, uShadow1, uShadow2;
uniform float uShadowTexel;
uniform float uSpotBias;    // 깊이 바이어스 (config.shadow.spotBias)
const vec3 RED = vec3(1.0, 0.06, 0.04);

vec3 toShadowUV(mat4 vp, vec3 wp) { vec4 c = vp * vec4(wp, 1.0); return c.xyz / c.w * 0.5 + 0.5; }
// 그림자 맵 값(빛에서 가장 가까운 표면 깊이)보다 내 깊이가 크면 가려진 것
float tap(sampler2D s, vec2 uv, float z) { return z <= texture(s, uv).r ? 1.0 : 0.0; }
float pcf3(sampler2D s, vec3 c) {
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) sum += tap(s, c.xy + vec2(x, y) * uShadowTexel, c.z);
  return sum / 9.0;
}
float spotShadow(int i, vec3 wp, bool soft) {
  vec3 c = toShadowUV(uLVP[i], wp);
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 0.0;
  c.z -= uSpotBias;
  if (i == 0) return soft ? pcf3(uShadow0, c) : tap(uShadow0, c.xy, c.z);
  if (i == 1) return soft ? pcf3(uShadow1, c) : tap(uShadow1, c.xy, c.z);
  return soft ? pcf3(uShadow2, c) : tap(uShadow2, c.xy, c.z);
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
