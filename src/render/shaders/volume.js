// [MINE] 부피광 (빛줄기). 카메라 광선이 감시 빛 원뿔 안을 지나는 구간에서만 표본을 찍어 산란광을 더한다.
//
// 1차(시제품): 카메라 → 표면 전체를 32구간으로 나누고, 구간마다 빛 3개의 원뿔을 검사 → 대부분의 표본이 원뿔 밖에서 버려짐.
//    노트북(MX550, 반해상도 960×540) 실측 13.35 ms — 혼자서 예산(16.7 ms)의 80 %.
// 2차(지금): 빛마다 ① 광선–원뿔 교차로 '원뿔 안 구간 [t0, t1]'을 해석적으로 구하고 ② 그 구간만 N개 표본.
//    원뿔을 지나지 않는 광선은 표본 0개. 표본이 원뿔 안에만 모이므로 같은 수로도 줄무늬가 덜함.
//    또 그림자 맵 좌표는 투영 전(동차 좌표)에서 t에 대해 직선이라 c(t) = c0 + t·cd로 한 번만 행렬을 곱한다.
// 수업 연결: W09 광선(광선–이차곡면 교차), W12 스포트라이트·그림자 맵, 레이마칭.
import { LIGHTS, VIEWPOS } from './common.js';

export const volumeFrag = /* glsl */`
precision highp float;
${LIGHTS}
in vec2 vUv; out vec4 fragColor;
uniform sampler2D tDepth;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform float uVolK;
uniform int uSteps;              // 빛 하나의 원뿔 구간당 표본 수
uniform int uSkip;               // 지금 보고 있는 카메라 자신의 빛은 빼기 (렌즈 바로 앞 안개가 화면을 덮음)
uniform float uJitter;           // 1 = 표본 위치를 화소마다 흔듦(줄무늬 → 잡음), 0 = 모든 화소 같은 위치 (실험실 비교, 11/30)
uniform float uFloorClip;        // 1 = 바닥 높이(y = 0)에서 광선을 자름 — 빈 공간·생성 연출처럼 깊이 버퍼에 바닥이 아직 없을 때 (11/30 본인: 빛이 바닥을 뚫고 계속 내려감)
${VIEWPOS}

// 점 p가 빛 i의 원뿔(바깥쪽 각) 안이고 축 방향 거리가 range 이내인가
bool insideCone(int i, vec3 p) {
  vec3 v = p - uLPos[i]; float d = dot(v, uLDir[i]);
  float c = uLCos[i].y;
  return d > 0.0 && d < uLRange[i] && d * d >= c * c * dot(v, v);
}

// 광선 ro + t·rd (0 ≤ t ≤ tmax)가 빛 i의 원뿔 안을 지나는 구간.
// 원뿔 면: (v·D)² = cos²θ |v|²  (v = p − 꼭짓점) → t에 대한 이차식 a t² + b t + k = 0.
// 반각 < 90°인 한쪽 원뿔을 축 방향 거리 range에서 자른 모양은 볼록 → 광선과의 교집합은 구간 하나.
// 경계 후보(0, 이차식 근 2개, 끝면 평면과의 교점, tmax)로 나눈 소구간마다 가운데 점이 안인지 보고 합친다.
bool coneSegment(int i, vec3 ro, vec3 rd, float tmax, out float t0, out float t1) {
  vec3 D = uLDir[i]; float c2 = uLCos[i].y * uLCos[i].y;
  vec3 co = ro - uLPos[i];
  float dv = dot(rd, D), dco = dot(co, D);
  float a = dv * dv - c2;
  float b = 2.0 * (dv * dco - dot(rd, co) * c2);
  float k = dco * dco - dot(co, co) * c2;
  float r1 = tmax, r2 = tmax;
  if (abs(a) > 1e-6) {
    float det = b * b - 4.0 * a * k;
    if (det >= 0.0) { float s = sqrt(det); r1 = (-b - s) / (2.0 * a); r2 = (-b + s) / (2.0 * a); }
  } else if (abs(b) > 1e-6) { r1 = r2 = -k / b; }
  float rc = abs(dv) > 1e-6 ? (uLRange[i] - dco) / dv : tmax;        // 끝면(축 거리 = range)과의 교점
  // 후보 5개를 정렬 (작은 삽입 정렬)
  float ts[5]; ts[0] = 0.0; ts[1] = clamp(min(r1, r2), 0.0, tmax); ts[2] = clamp(max(r1, r2), 0.0, tmax); ts[3] = clamp(rc, 0.0, tmax); ts[4] = tmax;
  for (int x = 1; x < 4; x++) for (int y = x; y > 0; y--) if (ts[y] < ts[y - 1]) { float tmp = ts[y]; ts[y] = ts[y - 1]; ts[y - 1] = tmp; }
  t0 = 1e9; t1 = -1.0;
  for (int x = 0; x < 4; x++) {
    if (ts[x + 1] - ts[x] < 1e-4) continue;
    if (insideCone(i, ro + rd * (0.5 * (ts[x] + ts[x + 1])))) { t0 = min(t0, ts[x]); t1 = max(t1, ts[x + 1]); }
  }
  return t1 > t0;
}

void main() {
  float d = texture(tDepth, vUv).r;
  vec3 wp = (uCamWorld * vec4(viewPos(vUv, min(d, 0.99999)), 1.0)).xyz;
  vec3 rd = wp - uCamPos; float tmax = min(length(rd), 30.0); rd /= max(length(rd), 1e-4);
  if (uFloorClip > 0.5 && rd.y < -1e-4) tmax = min(tmax, max(0.0, -uCamPos.y / rd.y));   // 광선–평면(y = 0) 교차
  // [REF] 인터리브드 그래디언트 노이즈: Jorge Jimenez, "Next Generation Post Processing in Call of Duty: Advanced Warfare" (SIGGRAPH 2014). 식 그대로 사용
  float jit = uJitter > 0.5 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) : 0.5;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < NL; i++) {
    if (uLInt[i] <= 0.0 || i == uSkip) continue;
    float t0, t1;
    if (!coneSegment(i, uCamPos, rd, tmax, t0, t1)) continue;
    float dt = (t1 - t0) / float(uSteps);
    vec4 c0 = uLVP[i] * vec4(uCamPos, 1.0), cd = uLVP[i] * vec4(rd, 0.0);   // 그림자 맵 동차 좌표: c(t) = c0 + t·cd
    float sum = 0.0;
    for (int s = 0; s < 32; s++) {
      if (s >= uSteps) break;
      float t = t0 + (float(s) + jit) * dt;
      vec3 p = uCamPos + rd * t;
      vec3 L; float dist; float cone = coneOf(i, p, L, dist);
      vec4 ch = c0 + t * cd; vec3 sc = ch.xyz / ch.w * 0.5 + 0.5;
      if (sc.z > 1.0) continue;
      sc.z -= uSpotBias;
      sum += cone * shadowTap(i, sc, false) / max(dist * dist, 2.0);
    }
    acc += RED * uLInt[i] * sum * dt;
  }
  fragColor = vec4(acc * uVolK, 1.0);
}`;
