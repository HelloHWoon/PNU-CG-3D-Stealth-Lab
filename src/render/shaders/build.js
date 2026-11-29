// [MINE] 시험실 생성 연출의 입자와 빈 공간 격자 (11/27 본인 요청: 하늘색 입자가 지직거리며 보는 방향으로 차례로 생성, 밝은 빈 공간)
//  · 입자: 방 표면에서 넓이에 비례해 뽑은 점들(JS, render/buildFx.js). 점마다 '생성 평면까지 남은 거리' f를 장면 셰이더와 같은 규칙으로 계산:
//      f = 생성 위치 − (보는 방향 성분 거리 + 2.8 cm 조각 시차)  — 장면 셰이더의 discard 규칙과 같아서 입자가 내려앉는 순간 그 조각이 굳음
//    f < 0(아직 안 생김): 생성 평면 앞쪽 uBand m 안에서 나타나 표면 바깥쪽(법선 + 무작위 방향)에 떠 있다가 평면이 다가올수록 표면으로 날아와 붙음
//      진한 하늘색으로 떠 있다가 다가올수록 밝아져 닿는 순간 흰 면 색, 평면 가까이에 몰림, 둥근 흐린 점·먼 입자는 옅게 (11/27 수정)
//    f > 0(생김): 0.3 m 안에 사라짐.  재시작 때 생성 위치가 거꾸로 움직이면 같은 식으로 '표면에서 떨어져 흩어지며 사라짐'이 됨
//    지직거림: 1/20초마다 일부 입자가 옆으로 몇 cm 튐 (광과민성 보호면 없음)
//  · 격자: 바닥 바로 아래(−5 mm) 큰 판. 아직 안 생긴 바닥 자리에만 보임(생긴 바닥이 깊이로 가림) — 3D 편집기의 빈 작업 공간처럼
import { LIGHTS } from './common.js';

export const BUILD_COMMON = /* glsl */`
uniform float uBuildR; uniform vec3 uBuildO; uniform vec2 uBuildDir;
float bh(float n) { return fract(sin(n * 12.9898 + 4.1) * 43758.5453); }
float buildDist(vec3 w) { return dot(w.xz - uBuildO.xz, uBuildDir) + bh(floor(w.y * 36.0)) * 0.9; }`;

export const particleVert = /* glsl */`
${BUILD_COMMON}
in vec3 aN; in vec3 aSeed;
uniform float uBand, uTime, uPx, uSafe;
out float vA; out float vHot; out float vPre;
float h1(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float f = uBuildR - buildDist(position);
  float pre = clamp(-f / uBand, 0.0, 1.0);                 // 1 = 막 나타남(멀리 떠 있음), 0 = 표면에 닿음
  // (11/27 C) 생성 평면 가까이에 몰리게: 멀리 떠 있는 입자는 옅고, 평면에 다가올수록 진해짐 → 넓은 잡음 대신 밀려오는 띠
  vA = (0.5 + 0.5 * pow(1.0 - pre, 1.2)) * smoothstep(1.0, 0.85, pre) * step(f, 0.3) * (1.0 - smoothstep(0.0, 0.3, f));
  vPre = pre;
  vec3 rnd = aSeed * 2.0 - 1.0;
  vec3 p = position + (aN * 0.7 + rnd * 0.9) * pow(pre, 1.4) * 1.3;
  float tq = floor(uTime * 20.0);
  float jump = step(0.9, h1(aSeed.x * 91.7 + tq)) * (1.0 - uSafe) * step(0.02, vA);
  p.x += (h1(aSeed.y * 37.1 + tq) - 0.5) * 0.12 * jump;  // 지직: 가끔 옆으로 튐
  p.z += (h1(aSeed.z * 53.3 + tq) - 0.5) * 0.12 * jump;
  vHot = jump;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  // (11/27 B) 먼 입자는 작고 옅게, 가까운 입자는 크게 — 공간에 떠 있는 깊이감
  vA *= mix(1.0, 0.65, smoothstep(4.0, 20.0, -mv.z));
  gl_PointSize = clamp(uPx * 0.05 / -mv.z, 2.0, 7.0) * (vA > 0.01 ? 1.0 : 0.0);
}`;
export const particleFrag = /* glsl */`
precision highp float;
in float vA; in float vHot; in float vPre; out vec4 fragColor;
void main() {
  if (vA < 0.01) discard;
  // (11/27 B) 네모 대신 가장자리가 흐린 둥근 점
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float soft = 1.0 - smoothstep(0.55, 1.0, d);
  if (soft <= 0.0) discard;
  // (11/27 A) 수명에 따라 색: 멀리 떠 있을 때 진한 하늘색 → 표면에 다가올수록 밝아져 닿는 순간 흰 면과 거의 같은 색 ('입자가 응축해 면이 됨')
  vec3 deep = mix(vec3(0.0, 0.2, 0.4), vec3(0.03, 0.5, 0.8), vHot);
  vec3 c = mix(vec3(0.78, 0.84, 0.88), deep, smoothstep(0.0, 0.3, vPre));   // 마지막 30 % 구간에서만 밝아짐
  fragColor = vec4(c, vA * soft);
}`;

export const gridVert = /* glsl */`out vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const gridFrag = /* glsl */`
precision highp float;
${LIGHTS}
in vec3 vW; out vec4 fragColor;
uniform vec3 uVoid; uniform vec3 uCamPos;
float lineAA(float x, float w) { float d = abs(fract(x - 0.5) - 0.5); float fw = fwidth(x); return 1.0 - smoothstep(w * fw, (w + 1.0) * fw, d); }
void main() {
  float l1 = max(lineAA(vW.x, 0.6), lineAA(vW.z, 0.6));            // 1 m 격자
  float l5 = max(lineAA(vW.x / 5.0, 0.9), lineAA(vW.z / 5.0, 0.9));  // 5 m 굵은 격자
  float fade = 1.0 - smoothstep(6.0, 26.0, length(vW.xz - uCamPos.xz));
  vec3 c = uVoid * (1.0 - (l1 * 0.06 + l5 * 0.12) * fade) + vec3(0.0, 0.03, 0.04) * l5 * fade;
  // 감시 빛이 닿는 바닥 (11/30 본인: 빈 공간에서는 바닥이 없어 빛이 아래로 계속 내려갔음 — 부피광은 y = 0에서 자르고, 격자 바닥에 빛 웅덩이)
  //  장면 셰이더(world.js)와 같은 규칙: 원뿔 × 그림자 × 람베르트(법선 = 위) / 거리², 감시 범위 안은 빨강으로 물듦
  float red = 0.0; vec3 spots = vec3(0.0);
  for (int i = 0; i < NL; i++) {
    if (uLInt[i] <= 0.0) continue;
    vec3 L; float d; float cone = coneOf(i, vW, L, d);
    if (cone <= 0.0) continue;
    float vis = cone * spotShadow(i, vW + vec3(0.0, 0.03, 0.0), uPcf > 0.5);
    spots += RED * uLInt[i] * vis * max(L.y, 0.0) / (d * d);
    red = max(red, vis);
  }
  c = c * mix(vec3(1.0), vec3(1.0, 0.16, 0.13), clamp(red, 0.0, 1.0) * 0.8) + spots * 0.35;
  fragColor = vec4(c, 1.0);
}`;
