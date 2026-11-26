// [MINE] 해킹 모드 패스: ① 벽 테두리(X-ray) ② 해킹 대상 강조. 결과는 한 렌더 타깃의 채널로 나눠 담고, 합성 패스가 글리치와 함께 칠한다.
//  R = 앞에 보이는 테두리, G = 다른 물체에 가려진 테두리(벽 너머), B = 해킹 대상(감시 장치), A = 고른 대상
//
// 테두리 판정(직접 구현): 레벨이 전부 축 정렬 상자라서, 각 정점에 '그 면이 속한 상자의 최소·최대 좌표'를 넣어 두고
//   화소마다 x·y·z 세 축에서 상자 경계까지 거리를 본다. 면 위의 점은 한 축만 경계에 붙어 있고, 모서리 위의 점은 두 축이 붙어 있다.
//   → '경계에서 w 이내인 축이 2개 이상'이면 모서리. w는 fwidth(화면 한 칸이 월드에서 몇 m인가)로 잡아 멀어도 선 굵기가 같다.
// 깊이 검사 없이 그리고(X-ray), 사전 패스 깊이와 비교해 '앞에 보이는 선'과 '가려진 선'을 나눈다.
// 수업 연결: W10 깊이 검사·블렌딩, 화면 공간 미분(fwidth), W09 깊이 버퍼.
import { LIGHTS } from './common.js';

export const edgeVert = /* glsl */`
in vec3 aBMin;
in vec3 aBMax;
out vec3 vW;
out vec3 vMin;
out vec3 vMax;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vMin = aBMin; vMax = aBMax;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const edgeFrag = /* glsl */`
precision highp float;
in vec3 vW;
in vec3 vMin;
in vec3 vMax;
out vec4 fragColor;
uniform sampler2D tDepth;        // 사전 패스 깊이 (반해상도)
uniform vec2 uRes;               // 이 패스 렌더 타깃 크기
uniform float uWidth;            // 선 굵기 (화면 픽셀)
uniform vec3 uOrigin;            // 진입 파동 중심 (플레이어)
uniform float uWave;             // 파동 반지름 (m) — 지나간 곳부터 선이 나타남
uniform vec2 uNearFar;           // 카메라 near·far (깊이 버퍼 값 → 거리)
float linZ(float d) { float n = uNearFar.x, f = uNearFar.y; return 2.0 * n * f / (f + n - (d * 2.0 - 1.0) * (f - n)); }
void main() {
  vec3 d = min(vW - vMin, vMax - vW);                 // 축마다 가장 가까운 경계까지 거리
  vec3 w = fwidth(vW) * uWidth + 1e-4;                // 화면 픽셀 → 월드 거리
  vec3 near = 1.0 - smoothstep(w * 0.5, w * 1.5, d);  // 축마다 '경계에 붙어 있음' 정도
  float e = max(max(near.x * near.y, near.y * near.z), near.z * near.x);
  if (e < 0.02) discard;
  float sceneZ = texture(tDepth, gl_FragCoord.xy / uRes).r;
  float zf = linZ(gl_FragCoord.z), zs = linZ(sceneZ);
  bool hidden = zf > zs * 1.04 + 0.12;                // 앞에 다른 표면이 있으면 '벽 너머' (반해상도 깊이라 거리에 비례한 여유)
  float wave = smoothstep(uWave, uWave - 1.5, length(vW - uOrigin));
  e *= wave;
  fragColor = hidden ? vec4(0.0, e, 0.0, 0.0) : vec4(e, 0.0, 0.0, 0.0);
}`;

// 해킹 대상: 깊이 검사 없이 몸체 전체를 칠함 (벽 너머에서도 보임). 고른 대상은 A 채널에도
export const targetVert = /* glsl */`
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const targetFrag = /* glsl */`
precision highp float;
out vec4 fragColor;
uniform float uSel;      // 1 = 지금 고른 대상
uniform float uAvail;    // 1 = 해킹 가능(시야·거리 안), 0.35 = 보이기만
void main() { fragColor = vec4(0.0, 0.0, uAvail, uSel); }`;

// ---------------------------------------------------------------------------------------------
// 감시 범위 표시 (해킹 모드, 분석한 장치만 — 11/27): 결과는 covRT에 R = 보이는 바닥, G = 벽 너머 바닥, B = 원뿔 윤곽선
//  · 위를 보는 면(바닥·상자 윗면)만, 깊이 검사 없이 그림 → 벽 너머 바닥의 감시 범위도 보임 (테두리 패스와 같은 X-ray)
//  · 화소마다 발각 판정과 같은 규칙: 원뿔(cos 비교) × 그림자 맵. 그래서 빗금이 끊긴 자리 = 실제 사각지대 ('화면 = 판정')
//  · 빗금은 월드 좌표 대각선(x + z)으로 → 원근에 맞게 줄어듦. fwidth로 계단 없이
//  · 바닥 윤곽: 원뿔 경계(cos = 바깥 cos) 근처 띠. 그림자 경계에도 선(그림자 값이 바뀌는 곳)
// 미분(fwidth)은 분기 밖에서 먼저 계산 (분기 안 미분은 값이 정의되지 않음)
export const covVert = /* glsl */`
out vec3 vW;
out vec3 vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
export const covFrag = /* glsl */`
precision highp float;
${LIGHTS}
in vec3 vW;
in vec3 vN;
out vec4 fragColor;
uniform float uCovMask[NL];      // 1 = 분석한 장치(이 빛의 범위를 표시)
uniform float uHatch;            // 빗금 촘촘함 (1 m당 줄)
uniform sampler2D tDepth;        // 사전 패스 깊이 (반해상도)
uniform vec2 uRes;
uniform vec2 uNearFar;
float linZ(float d) { float n = uNearFar.x, f = uNearFar.y; return 2.0 * n * f / (f + n - (d * 2.0 - 1.0) * (f - n)); }
void main() {
  // 미분이 필요한 값은 먼저 (빛마다 cos, 빗금 좌표)
  float c[NL]; float fc[NL];
  for (int i = 0; i < NL; i++) { c[i] = dot(normalize(vW - uLPos[i]), uLDir[i]); fc[i] = fwidth(c[i]); }
  float q = (vW.x + vW.z) * uHatch, fq = fwidth(q);
  if (vN.y < 0.7) discard;                                   // 위를 보는 면만
  float cov = 0.0, edge = 0.0;
  vec3 p = vW + vec3(0.0, 0.03, 0.0);                        // 바닥에서 살짝 띄워 그림자 여드름 방지
  for (int i = 0; i < NL; i++) {
    if (uCovMask[i] < 0.5 || uLInt[i] <= 0.0) continue;
    if (length(vW - uLPos[i]) > uLRange[i]) continue;
    float vis = spotShadow(i, p, false);
    float cone = smoothstep(uLCos[i].y, uLCos[i].x, c[i]);
    cov = max(cov, cone * vis);
    edge = max(edge, (1.0 - smoothstep(0.0, fc[i] * 1.6 + 1e-5, abs(c[i] - uLCos[i].y))) * vis);   // 원뿔 가장자리 선
  }
  if (cov < 0.02 && edge < 0.02) discard;
  float d = abs(fract(q) - 0.5);                             // 0(줄 사이) ~ 0.5(줄 위)
  float hatch = smoothstep(0.36 - fq, 0.36 + fq, d);
  float v = max(hatch * cov * 0.7, edge);
  float zf = linZ(gl_FragCoord.z), zs = linZ(texture(tDepth, gl_FragCoord.xy / uRes).r);
  bool hidden = zf > zs * 1.04 + 0.12;                       // 앞에 다른 표면 → 벽 너머 바닥
  fragColor = hidden ? vec4(0.0, v, 0.0, 0.0) : vec4(v, 0.0, 0.0, 0.0);
}`;
// 원뿔 윤곽선: 꼭짓점(장치)에서 원뿔 바깥 면을 따라 뻗는 선 8개, 처음 닿는 물체까지 (CPU에서 광선–상자로 길이 계산, hack/coverage.js)
export const coneLineVert = /* glsl */`
in float aT;                     // 0 = 장치 쪽, 1 = 닿은 쪽
out float vT;
void main() { vT = aT; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const coneLineFrag = /* glsl */`
precision highp float;
in float vT;
out vec4 fragColor;
void main() { fragColor = vec4(0.0, 0.0, 0.35 + 0.65 * vT, 0.0); }`;
