// [MINE] 화면 공간 AO(SSAO) + 4×4 흐림. 수업 연결: W12 AO, 깊이 버퍼, 역투영.
// 표본 커널 아이디어: Crytek SSAO(2007)의 반구 표본 방식을 일반적으로 쓰는 형태로 직접 작성.
import { VIEWPOS } from './common.js';

// SSAO: 법선 쪽 반구 안 표본점 12개를 화면에 투영해, 깊이 버퍼의 표면이 표본점보다 앞에 있으면 가려진 것으로 센다
export const ssaoFrag = /* glsl */`
precision highp float;
in vec2 vUv; out vec4 fragColor;
uniform sampler2D tDepth, tNormal;
uniform mat4 uProj;
uniform vec3 uKernel[12];
uniform float uRadius;
uniform float uPower;
${VIEWPOS}
void main() {
  float d = texture(tDepth, vUv).r;
  if (d >= 1.0) { fragColor = vec4(1.0); return; }
  vec3 P = viewPos(vUv, d);
  vec3 N = normalize(texture(tNormal, vUv).xyz * 2.0 - 1.0);
  // 4×4 화소마다 다른 회전 (뒤의 4×4 흐림이 이 무늬를 지운다)
  vec2 fc = mod(gl_FragCoord.xy, 4.0);
  float a = (fc.x * 4.0 + fc.y) / 16.0 * 6.2831853 + 0.37;
  vec3 rv = vec3(cos(a), sin(a), 0.0);
  vec3 T = normalize(rv - N * dot(rv, N)); vec3 Bt = cross(N, T);
  mat3 TBN = mat3(T, Bt, N);
  float occ = 0.0;
  for (int i = 0; i < 12; i++) {
    vec3 S = P + TBN * uKernel[i] * uRadius;
    vec4 c = uProj * vec4(S, 1.0); vec2 suv = c.xy / c.w * 0.5 + 0.5;
    float sz = viewPos(suv, texture(tDepth, suv).r).z;
    float range = smoothstep(0.0, 1.0, uRadius / abs(P.z - sz));
    occ += (sz >= S.z + 0.02 ? 1.0 : 0.0) * range;
  }
  fragColor = vec4(vec3(pow(1.0 - occ / 12.0, uPower)), 1.0);
}`;

// 4×4 상자 흐림: SSAO의 4×4 회전 무늬를 지운다 (지금은 깊이를 보지 않음 → 윤곽에 테두리, 개선 예정)
export const blur4Frag = /* glsl */`
precision highp float;
in vec2 vUv; out vec4 fragColor;
uniform sampler2D tIn; uniform vec2 uTexel;
void main() {
  float s = 0.0;
  for (int x = -2; x < 2; x++) for (int y = -2; y < 2; y++) s += texture(tIn, vUv + (vec2(x, y) + 0.5) * uTexel).r;
  fragColor = vec4(vec3(s / 16.0), 1.0);
}`;
