// [MINE] 장면 셰이딩: 감시 빛(원뿔 × 그림자 × 람베르트 / d²) + 천장 확산광(정사영 그림자) + AO + 재질 4종.
// 재질 번호는 render/mat.js. 수업 연결: W12 조명·셰이딩(Flat/Phong), Schlick 프레넬, 그림자 맵.
import { LIGHTS } from './common.js';

// 장면 패스 정점 셰이더: 월드 위치·법선·재질 번호를 넘긴다
export const worldVert = /* glsl */`
in float aMat;
out vec3 vW;
out vec3 vN;
flat out int vMat;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vMat = int(aMat + 0.5);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const worldFrag = /* glsl */`
precision highp float;
${LIGHTS}
in vec3 vW;
in vec3 vN;
flat in int vMat;
out vec4 fragColor;
uniform vec3 uCamPos;
uniform sampler2D uAO;          // 화면 공간 AO (반해상도, 흐림 처리 끝난 것)
uniform vec2 uRes;              // 지금 렌더 타깃 크기 (AO 좌표 계산)
uniform vec3 uKeyDir;           // 천장 확산광 방향 (빛이 오는 쪽)
uniform mat4 uKeyVP;
uniform sampler2DShadow uKeyShadow;
uniform float uKeyTexel;
uniform int uHatchOwn;          // −2 = 빗금 끔, −1 = 빗금 켬(제외할 빛 없음), 0..2 = 이 빛은 빗금에서 제외(지금 보고 있는 카메라 자신)
uniform float uAOOn;
uniform float uNormalOffset;    // 그림자 조회 전에 표면을 법선 쪽으로 미는 거리 (config.shadow.normalOffset)

float keyShadow(vec3 wp) {
  vec3 c = toShadowUV(uKeyVP, wp); c.z -= 0.0015;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0) return 1.0;
  // 천장 조명이라 그림자를 넓게 흐림: 하드웨어 PCF 탭 3×3 (예전 직접 비교 5×5 = 25탭 → 9탭, 각 탭이 2×2를 섞어 더 부드러움)
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) sum += texture(uKeyShadow, vec3(c.xy + vec2(x, y) * uKeyTexel * 1.8, c.z));
  return sum / 9.0;
}

void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uCamPos - vW);
  if (vMat == 2) { n = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(n, v) < 0.0) n = -n; }   // 결정: 면마다 법선 하나(플랫 셰이딩)
  if (vMat == 3) { fragColor = vec4(vec3(0.1, 0.9, 1.0) * 1.6, 1.0); return; }
  if (vMat == 4) { fragColor = vec4(RED * 2.6, 1.0); return; }

  float ao = mix(1.0, texture(uAO, gl_FragCoord.xy / uRes).r, uAOOn);
  // 흰 공간: 흰 바닥·벽에서 되튄 빛이 많아 아래쪽(천장 면)도 꽤 밝다 → 하늘/땅 색 차이를 작게
  vec3 amb = mix(vec3(0.74, 0.75, 0.78), vec3(1.0), n.y * 0.5 + 0.5);
  float kd = max(dot(n, uKeyDir), 0.0) * keyShadow(vW + n * 0.03);

  // 감시 빛: 원뿔 × 그림자 × 람베르트 / 거리²
  // 빨간 빛은 흰색에 더하면 분홍이 되므로, 빛이 닿은 만큼 표면 색을 빨강으로 '물들이고'(곱) 조금 더한다.
  vec3 spots = vec3(0.0); float covered = 0.0, redAmt = 0.0;
  for (int i = 0; i < NL; i++) {
    if (uLInt[i] <= 0.0) continue;
    vec3 L; float d; float cone = coneOf(i, vW, L, d);
    if (cone <= 0.0) continue;
    vec2 luv;
    float vis = cone * spotShadowUV(i, vW + n * uNormalOffset, true, luv);
    float e = uLInt[i] * vis * glitchLight(i, luv) * max(dot(n, L), 0.0) / (d * d);   // 받은 빛 (지직거림 포함)
    spots += RED * e;
    redAmt += 1.0 - exp(-4.0 * e);
    if (i != uHatchOwn) covered = max(covered, vis);
  }
  redAmt = clamp(redAmt, 0.0, 1.0);

  vec3 col;
  if (vMat == 0 || vMat == 5) {               // 흰 무광 (방 껍데기는 1.5 m 판 이음매)
    vec3 alb = vec3(0.95);
    if (vMat == 0) {
      vec2 q = abs(n.y) > 0.5 ? vW.xz : (abs(n.x) > 0.5 ? vW.zy : vW.xy);
      vec2 g = abs(fract(q / 1.5) - 0.5);
      alb *= 1.0 - 0.06 * smoothstep(0.494, 0.499, max(g.x, g.y));
    }
    vec3 base = alb * (amb * ao * 0.95 + vec3(1.0, 0.99, 0.97) * kd * 0.45);
    col = mix(base, base * vec3(1.0, 0.05, 0.035), redAmt * 0.95) + alb * spots * 0.15;
    if (uHatchOwn > -2 && covered > 0.08) {    // 해킹한 카메라 화면: 다른 감시 빛이 닿는 곳에 빗금
      float hatch = step(0.7, fract((vW.x + vW.z) * 1.6));
      col += RED * hatch * 0.9 * clamp(covered * 3.0, 0.0, 1.0);
    }
  } else if (vMat == 1) {                     // 검은 광택: 프레넬 반사(Schlick) + 하이라이트
    vec3 r = reflect(-v, n);
    float fr = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    col = vec3(0.012) * (amb * ao + kd) + fr * mix(vec3(0.55), vec3(0.85), r.y * 0.5 + 0.5) * 0.6 * ao;
    col += vec3(1.0) * pow(max(dot(reflect(-uKeyDir, n), v), 0.0), 60.0) * 0.6 * kd;
    col += spots * 0.004;
  } else {                                    // 빨간 결정 (드론)
    float fr = 0.06 + 0.94 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
    vec3 base = vec3(0.85, 0.03, 0.02);
    col = base * (0.35 + 0.65 * max(dot(n, uKeyDir), 0.0)) * (0.6 + 0.4 * ao) + base * 0.25;
    col += vec3(1.0, 0.75, 0.7) * pow(max(dot(reflect(-uKeyDir, n), v), 0.0), 40.0) * 0.8 + fr * vec3(1.0, 0.3, 0.25) * 0.35;
  }
  fragColor = vec4(col, 1.0);
}`;
