// [MINE] 해킹 모드 패스: ① 벽 테두리(X-ray) ② 해킹 대상 강조. 결과는 한 렌더 타깃의 채널로 나눠 담고, 합성 패스가 글리치와 함께 칠한다.
//  R = 앞에 보이는 테두리, G = 다른 물체에 가려진 테두리(벽 너머), B = 해킹 대상(감시 장치), A = 고른 대상
//
// 테두리 판정(직접 구현): 레벨이 전부 축 정렬 상자라서, 각 정점에 '그 면이 속한 상자의 최소·최대 좌표'를 넣어 두고
//   화소마다 x·y·z 세 축에서 상자 경계까지 거리를 본다. 면 위의 점은 한 축만 경계에 붙어 있고, 모서리 위의 점은 두 축이 붙어 있다.
//   → '경계에서 w 이내인 축이 2개 이상'이면 모서리. w는 fwidth(화면 한 칸이 월드에서 몇 m인가)로 잡아 멀어도 선 굵기가 같다.
// 깊이 검사 없이 그리고(X-ray), 사전 패스 깊이와 비교해 '앞에 보이는 선'과 '가려진 선'을 나눈다.
// 수업 연결: W10 깊이 검사·블렌딩, 화면 공간 미분(fwidth), W09 깊이 버퍼.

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
  float e;
  if (vMin.y > vMax.y + 0.5) {                        // 무게중심 모드 (로우폴리 모양): 진짜 모서리 쪽 무게중심 좌표가 0에 가까우면 선
    vec3 m = vMax + 10.0, wb = fwidth(vMin) * uWidth + 1e-4;
    vec3 eb = (1.0 - smoothstep(wb * 0.5, wb * 1.5, vMin)) * step(0.5, m);
    e = max(max(eb.x, eb.y), eb.z);
  } else {
    if (vMax.x <= vMin.x) discard;                    // 상자 경계가 없는 면(바닥 칠 등)은 테두리 없음
    vec3 hs = vMax - vMin;
    if (min(min(hs.x, hs.y), hs.z) < 0.05) discard;   // 두께 5 cm 미만 판(컨테이너 골판·테두리 등 장식)은 빼기 — 벽 너머까지 다 겹쳐 그리면 화면이 선으로 덮임 (11/29 2스테이지)
    vec3 d = min(vW - vMin, vMax - vW);               // 축마다 가장 가까운 경계까지 거리
    vec3 w = fwidth(vW) * uWidth + 1e-4;              // 화면 픽셀 → 월드 거리
    vec3 near = 1.0 - smoothstep(w * 0.5, w * 1.5, d);   // 축마다 '경계에 붙어 있음' 정도
    e = max(max(near.x * near.y, near.y * near.z), near.z * near.x);
  }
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
// 감시 범위 표시 (해킹 모드, 분석한 감시 카메라만 — 11/27)
// 1) 감시 범위 지도 (한 번만 만듦): 방을 위에서 내려다본 텍스처(위를 보는 면 중 가장 높은 면, 천장 윗면 제외)에, 카메라가 좌우로 도는
//    전체 범위를 담는다. 회전 각을 여러 개로 나눠 각도마다 ① 그 방향의 그림자 맵을 그리고 ② 원뿔 × 그림자로 칠해 최댓값으로 누적
//    → 텍셀 = '이 카메라가 회전하는 동안 한 번이라도 보는 곳'. R·G·B = 빛 0·1·2, A = 그 자리 가장 높은 면의 높이
//    방과 카메라 회전은 고정이라 지도도 고정 → 매 프레임에는 텍스처 한 번 읽기 (11/27 1차: 화소마다 그림자 맵 3번 → 해킹 4.7 ms)
// 2) 매 프레임 (해킹 모드): 위를 보는 면을 깊이 검사 없이 그리며 지도를 읽어 빗금·경계선 → covRT
//    R = 보이는 바닥, G = 벽 너머 바닥, B = 원뿔 모선·드론 순찰 경로
export const covGenVert = /* glsl */`
uniform vec2 uMin;               // 지도 범위 (월드 x, z 최소)
uniform vec2 uSize;              // 지도 범위 크기 (m)
out vec3 vW;
out vec3 vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  vec2 uv = (w.xz - uMin) / uSize;
  gl_Position = vec4(uv * 2.0 - 1.0, 1.0 - 2.0 * clamp((w.y + 1.0) / 12.0, 0.0, 1.0), 1.0);   // 높은 면일수록 앞(깊이 작음)
}`;
export const covGenFrag = /* glsl */`
precision highp float;
in vec3 vW;
in vec3 vN;
out vec4 fragColor;
uniform vec4 uChan;              // 이 카메라가 쓸 채널 (빛 번호 0·1·2 → R·G·B)
uniform vec3 uPos;
uniform vec3 uDir;               // 이번 회전 각의 빛 방향
uniform vec2 uCos;               // (cos 안쪽, cos 바깥쪽)
uniform float uRange;
uniform mat4 uVP;                // 이번 방향의 그림자 맵 카메라
uniform sampler2DShadow uShadow;
uniform float uBias;
uniform float uMaxY;             // 이보다 높은 면(천장 윗면·벽 꼭대기 = 방 바깥)은 뺌 — 방의 천장 높이 (11/27: 4.2 고정 → 방마다. 천장 3.2 m 방에서 천장 윗면 3.7 m가 '가장 높은 면'이 되어 감시 범위가 안 보이던 버그)
void main() {
  if (vN.y < 0.7 || vW.y > uMaxY) discard;                     // 위를 보는 면만, 천장 윗면·벽 꼭대기(방 바깥)는 제외
  vec3 p = vW + vec3(0.0, 0.03, 0.0);
  vec3 d = p - uPos; float dist = length(d);
  float cone = dist > uRange ? 0.0 : smoothstep(uCos.y, uCos.x, dot(d / dist, uDir));
  vec4 c = uVP * vec4(p, 1.0); vec3 s = c.xyz / c.w * 0.5 + 0.5;
  // 그림자 비교는 분기 밖에서 (분기 안의 texture()는 미분이 정의되지 않아 결과가 0이 될 수 있음 — SwiftShader에서 실제로 0)
  float sh = texture(uShadow, vec3(clamp(s.xy, 0.0, 1.0), s.z - uBias));
  float inside = step(0.0, s.x) * step(s.x, 1.0) * step(0.0, s.y) * step(s.y, 1.0) * step(s.z, 1.0);
  float vis = sh * inside;
  fragColor = vec4(uChan.rgb * cone * vis, vW.y);
}`;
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
in vec3 vW;
in vec3 vN;
out vec4 fragColor;
uniform sampler2D tCovMap;       // 감시 범위 지도
uniform vec2 uMin, uSize;
uniform vec3 uCovMask;           // 빛 0·1·2 중 표시할 것 (분석한 감시 카메라)
uniform sampler2D tCovMap2;      // 두 번째 지도: 빛 3·4 (R·G) — 카메라 4대 이상인 방 (11/29)
uniform vec3 uCovMask2;
uniform float uHatch;            // 빗금 촘촘함 (1 m당 줄)
uniform sampler2D tDepth;        // 사전 패스 깊이 (반해상도)
uniform vec2 uRes;
uniform vec2 uNearFar;
uniform float uMaxY;
float linZ(float d) { float n = uNearFar.x, f = uNearFar.y; return 2.0 * n * f / (f + n - (d * 2.0 - 1.0) * (f - n)); }
void main() {
  vec4 m = texture(tCovMap, (vW.xz - uMin) / uSize);
  vec4 m2 = texture(tCovMap2, (vW.xz - uMin) / uSize);
  float cov = max(max(max(m.r * uCovMask.x, m.g * uCovMask.y), m.b * uCovMask.z), max(m2.r * uCovMask2.x, m2.g * uCovMask2.y));
  float fcv = fwidth(cov);
  float q = (vW.x + vW.z) * uHatch, fq = fwidth(q);                 // 미분은 분기 전에
  if (vN.y < 0.7 || vW.y > uMaxY || vW.y < m.a - 0.08) discard;      // 위를 보는 면 중 지도에 담긴 가장 높은 면만 (상자 밑 바닥·천장 윗면 제외)
  float edge = 1.0 - smoothstep(0.0, fcv * 1.5 + 1e-4, abs(cov - 0.5));   // 범위 경계선 (값이 0.5를 지나는 곳)
  float hatch = smoothstep(0.36 - fq, 0.36 + fq, abs(fract(q) - 0.5));
  float v = max(hatch * smoothstep(0.3, 0.6, cov) * 0.7, edge);
  if (v < 0.02) discard;
  float zf = linZ(gl_FragCoord.z), zs = linZ(texture(tDepth, gl_FragCoord.xy / uRes).r);
  bool hidden = zf > zs * 1.04 + 0.12;                               // 앞에 다른 표면 → 벽 너머 바닥
  fragColor = hidden ? vec4(0.0, v, 0.0, 0.0) : vec4(v, 0.0, 0.0, 0.0);
}`;
// 선(원뿔 모선·드론 순찰 경로): aT = 밝기, aDash ≥ 0이면 그 거리(m)로 점선
export const coneLineVert = /* glsl */`
in float aT;
in float aDash;
out float vT;
out float vDash;
void main() { vT = aT; vDash = aDash; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const coneLineFrag = /* glsl */`
precision highp float;
in float vT;
in float vDash;
out vec4 fragColor;
void main() {
  if (vDash >= 0.0 && fract(vDash * 2.5) > 0.5) discard;
  fragColor = vec4(0.0, 0.0, vT, 0.0);
}`;
// 지도 깊이 패스: 같은 조건(위를 보는 면, 천장 아래)의 가장 높은 면 깊이만 남김
export const covGenDepthFrag = /* glsl */`
precision highp float;
in vec3 vW;
in vec3 vN;
out vec4 fragColor;
uniform float uMaxY;
void main() { if (vN.y < 0.7 || vW.y > uMaxY) discard; fragColor = vec4(0.0); }`;

// 단말기 연결 경로 (11/27 본인 요청: 스캔한 단말기가 여는 문까지 바닥에 선) — covRT의 A 채널, 합성에서 청록(조작 가능한 것의 색)
//  흐르는 화살표 무늬: fract(거리·1.4 − 시간·1.2 + |가로 위치|·0.35) — 가장자리가 뒤로 밀려 '>' 모양이 되고 문 쪽으로 흘러감
//  깊이 검사 없이 그리고 사전 패스 깊이와 비교해 벽 너머 부분은 흐리게 (감시 범위 빗금과 같은 방법)
export const termPathVert = /* glsl */`
in float aDist;
in float aSide;
out float vD;
out float vS;
void main() { vD = aDist; vS = aSide; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
export const termPathFrag = /* glsl */`
precision highp float;
in float vD;
in float vS;
out vec4 fragColor;
uniform sampler2D tDepth;
uniform vec2 uRes;
uniform vec2 uNearFar;
uniform float uTime;
float linZ(float d) { float n = uNearFar.x, f = uNearFar.y; return 2.0 * n * f / (f + n - (d * 2.0 - 1.0) * (f - n)); }
void main() {
  float a = abs(vS);
  float chev = fract(vD * 1.4 - uTime * 1.2 + a * 0.35);
  float arrow = 1.0 - smoothstep(0.22, 0.32, chev);
  float edge = smoothstep(0.72, 0.92, a);
  float v = max(0.3, max(arrow, edge * 0.6));
  float zf = linZ(gl_FragCoord.z), zs = linZ(texture(tDepth, gl_FragCoord.xy / uRes).r);
  bool hidden = zf > zs * 1.04 + 0.12;
  fragColor = vec4(0.0, 0.0, 0.0, v * (hidden ? 0.4 : 1.0));
}`;
