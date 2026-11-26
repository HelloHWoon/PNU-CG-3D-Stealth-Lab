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
