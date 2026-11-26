// [MINE] 부피광: 카메라에서 장면 표면까지 광선을 N구간으로 나누고, 표본점마다 '원뿔 안 + 빛에서 보임(그림자 맵 1탭)'이면 빛을 더한다.
// 수업 연결: W12 조명, 레이마칭, 그림자 맵 재사용.
import { LIGHTS, VIEWPOS } from './common.js';

export const volumeFrag = /* glsl */`
precision highp float;
${LIGHTS}
in vec2 vUv; out vec4 fragColor;
uniform sampler2D tDepth;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform float uVolK;
uniform int uSteps;
uniform int uSkip;               // 지금 보고 있는 카메라 자신의 빛은 빼기 (렌즈 바로 앞 안개가 화면을 덮음)
${VIEWPOS}
void main() {
  float d = texture(tDepth, vUv).r;
  vec3 wp = (uCamWorld * vec4(viewPos(vUv, min(d, 0.99999)), 1.0)).xyz;
  vec3 rd = wp - uCamPos; float tmax = min(length(rd), 30.0); rd /= max(length(rd), 1e-4);
  // [REF] 인터리브드 그래디언트 노이즈: Jorge Jimenez, "Next Generation Post Processing in Call of Duty: Advanced Warfare" (SIGGRAPH 2014). 식 그대로 사용
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float dt = tmax / float(uSteps);
  vec3 acc = vec3(0.0);
  for (int s = 0; s < 64; s++) {
    if (s >= uSteps) break;
    vec3 p = uCamPos + rd * ((float(s) + jit) * dt);
    for (int i = 0; i < NL; i++) {
      if (uLInt[i] <= 0.0 || i == uSkip) continue;
      vec3 L; float dist; float cone = coneOf(i, p, L, dist);
      if (cone <= 0.0) continue;
      acc += RED * cone * spotShadow(i, p, false) * uLInt[i] / max(dist * dist, 2.0);
    }
  }
  fragColor = vec4(acc * dt * uVolK, 1.0);
}`;
