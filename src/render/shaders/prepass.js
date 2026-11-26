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
