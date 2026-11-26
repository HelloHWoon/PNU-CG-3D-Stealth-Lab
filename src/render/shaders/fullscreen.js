// [MINE] 전체 화면 사각형 정점 셰이더 (후처리 패스 공통). 클립 공간 −1..1 사각형을 그대로 출력.
export const fsVert = /* glsl */`
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
