// [MINE] 깊이만 그리는 패스(그림자 맵)와 법선·깊이 사전 패스(SSAO·부피광 입력).

// 그림자 맵: 빛 시점에서 깊이만 필요 → 색은 쓰지 않음(colorWrite false)
export const depthVert = /* glsl */`void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const depthFrag = /* glsl */`out vec4 fragColor; void main() { fragColor = vec4(1.0); }`;

// 사전 패스: 뷰 공간 법선을 0..1로 담고, 깊이는 깊이 텍스처에 남는다 (반해상도)
export const normalVert = /* glsl */`
out vec3 vVN;
void main() { vVN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const normalFrag = /* glsl */`
in vec3 vVN; out vec4 fragColor;
void main() { fragColor = vec4(normalize(vVN) * 0.5 + 0.5, 1.0); }`;

// 시험실 생성 연출 중에만 쓰는 판 (11/27): 장면 셰이더의 생성 판과 같은 규칙으로 아직 안 생긴 곳은 그리지 않음
//  → 그림자·AO가 면과 함께 자라남 (예전엔 방이 다 생긴 뒤 한꺼번에 켜져서 '튀어나오는' 느낌)
const BUILD_TEST = /* glsl */`
uniform float uBuildR; uniform vec3 uBuildO;
float bh(float n) { return fract(sin(n * 12.9898 + 4.1) * 43758.5453); }
bool unbuilt(vec3 w) { return length(w.xz - uBuildO.xz) + bh(floor(w.y * 36.0)) * 0.9 > uBuildR; }`;
export const depthBuildVert = /* glsl */`out vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const depthBuildFrag = /* glsl */`in vec3 vW; out vec4 fragColor; ${BUILD_TEST}
void main() { if (unbuilt(vW)) discard; fragColor = vec4(1.0); }`;
export const normalBuildVert = /* glsl */`
out vec3 vVN; out vec3 vW;
void main() { vVN = normalize(normalMatrix * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const normalBuildFrag = /* glsl */`in vec3 vVN; in vec3 vW; out vec4 fragColor; ${BUILD_TEST}
void main() { if (unbuilt(vW)) discard; fragColor = vec4(normalize(vVN) * 0.5 + 0.5, 1.0); }`;
