// [MINE] 시험실 생성 연출의 입자와 빈 공간 격자 (11/27 본인 요청: 하늘색 입자가 지직거리며 보는 방향으로 차례로 생성, 밝은 빈 공간)
//  · 입자: 방 표면에서 넓이에 비례해 뽑은 점들(JS, render/buildFx.js). 점마다 '생성 평면까지 남은 거리' f를 장면 셰이더와 같은 규칙으로 계산:
//      f = 생성 위치 − (보는 방향 성분 거리 + 2.8 cm 조각 시차)  — 장면 셰이더의 discard 규칙과 같아서 입자가 내려앉는 순간 그 조각이 굳음
//    f < 0(아직 안 생김): 생성 평면 앞쪽 uBand m 안에서 나타나 표면 바깥쪽(법선 + 무작위 방향)에 떠 있다가 평면이 다가올수록 표면으로 날아와 붙음
//    f > 0(생김): 0.3 m 안에 사라짐.  재시작 때 생성 위치가 거꾸로 움직이면 같은 식으로 '표면에서 떨어져 흩어지며 사라짐'이 됨
//    지직거림: 1/20초마다 일부 입자가 옆으로 몇 cm 튐 (광과민성 보호면 없음)
//  · 격자: 바닥 바로 아래(−5 mm) 큰 판. 아직 안 생긴 바닥 자리에만 보임(생긴 바닥이 깊이로 가림) — 3D 편집기의 빈 작업 공간처럼
export const BUILD_COMMON = /* glsl */`
uniform float uBuildR; uniform vec3 uBuildO; uniform vec2 uBuildDir;
float bh(float n) { return fract(sin(n * 12.9898 + 4.1) * 43758.5453); }
float buildDist(vec3 w) { return dot(w.xz - uBuildO.xz, uBuildDir) + bh(floor(w.y * 36.0)) * 0.9; }`;

export const particleVert = /* glsl */`
${BUILD_COMMON}
in vec3 aN; in vec3 aSeed;
uniform float uBand, uTime, uPx, uSafe;
out float vA; out float vHot;
float h1(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float f = uBuildR - buildDist(position);
  float pre = clamp(-f / uBand, 0.0, 1.0);                 // 1 = 막 나타남(멀리 떠 있음), 0 = 표면에 닿음
  vA = smoothstep(1.0, 0.75, pre) * step(f, 0.3) * (1.0 - smoothstep(0.0, 0.3, f));
  vec3 rnd = aSeed * 2.0 - 1.0;
  vec3 p = position + (aN * 0.7 + rnd * 0.9) * pow(pre, 1.4) * 1.3;
  float tq = floor(uTime * 20.0);
  float jump = step(0.9, h1(aSeed.x * 91.7 + tq)) * (1.0 - uSafe) * step(0.02, vA);
  p.x += (h1(aSeed.y * 37.1 + tq) - 0.5) * 0.12 * jump;  // 지직: 가끔 옆으로 튐
  p.z += (h1(aSeed.z * 53.3 + tq) - 0.5) * 0.12 * jump;
  vHot = jump;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uPx * 0.04 / -mv.z, 1.8, 5.5) * (vA > 0.01 ? 1.0 : 0.0);
}`;
export const particleFrag = /* glsl */`
precision highp float;
in float vA; in float vHot; out vec4 fragColor;
void main() {
  if (vA < 0.01) discard;
  // 밝은 빈 공간 위에서도 보이게 짙은 하늘색, 튄 입자는 조금 밝게
  //  (11/27 본인: 더 진하게 → HDR 값을 낮추고 빨강을 0으로: 노출·ACES·감마 뒤 대략 (0, 0.5, 0.75) — 이전 (0.1, 0.75, 0.86))
  vec3 c = mix(vec3(0.0, 0.2, 0.4), vec3(0.03, 0.5, 0.8), vHot);
  fragColor = vec4(c, vA);
}`;

export const gridVert = /* glsl */`out vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const gridFrag = /* glsl */`
precision highp float;
in vec3 vW; out vec4 fragColor;
uniform vec3 uVoid; uniform vec3 uCamPos;
float lineAA(float x, float w) { float d = abs(fract(x - 0.5) - 0.5); float fw = fwidth(x); return 1.0 - smoothstep(w * fw, (w + 1.0) * fw, d); }
void main() {
  float l1 = max(lineAA(vW.x, 0.6), lineAA(vW.z, 0.6));            // 1 m 격자
  float l5 = max(lineAA(vW.x / 5.0, 0.9), lineAA(vW.z / 5.0, 0.9));  // 5 m 굵은 격자
  float fade = 1.0 - smoothstep(6.0, 26.0, length(vW.xz - uCamPos.xz));
  vec3 c = uVoid * (1.0 - (l1 * 0.06 + l5 * 0.12) * fade) + vec3(0.0, 0.03, 0.04) * l5 * fade;
  fragColor = vec4(c, 1.0);
}`;
