// [MINE] 직접 쓴 셰이더 모음 (GLSL ES 3.00). three.js는 메시·행렬·렌더 타깃 관리에만 쓰고, 조명·그림자·AO·부피광·후처리는 전부 여기서 계산한다.
// 빛(감시 장치)은 최대 3개: 0 = CAM-01, 1 = CAM-02, 2 = 드론. 끄면 세기 uLInt[i] = 0.

// ---------------- 공통: 감시 빛 데이터 + 그림자 맵 조회 ----------------
const LIGHTS = /* glsl */`
#define NL 3
uniform vec3 uLPos[NL];
uniform vec3 uLDir[NL];
uniform vec2 uLCos[NL];      // (cos 안쪽, cos 바깥쪽) — 원뿔 가장자리를 부드럽게
uniform float uLInt[NL];     // 0 = 꺼짐
uniform mat4 uLVP[NL];       // 빛 시점의 투영 × 뷰 (그림자 맵을 만든 카메라)
uniform sampler2D uShadow0, uShadow1, uShadow2;
uniform float uShadowTexel;
const vec3 RED = vec3(1.0, 0.06, 0.04);

vec3 toShadowUV(mat4 vp, vec3 wp) { vec4 c = vp * vec4(wp, 1.0); return c.xyz / c.w * 0.5 + 0.5; }
// 그림자 맵 값(빛에서 가장 가까운 표면 깊이)보다 내 깊이가 크면 가려진 것
float tap(sampler2D s, vec2 uv, float z) { return z <= texture(s, uv).r ? 1.0 : 0.0; }
float pcf3(sampler2D s, vec3 c) {
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) sum += tap(s, c.xy + vec2(x, y) * uShadowTexel, c.z);
  return sum / 9.0;
}
float spotShadow(int i, vec3 wp, bool soft) {
  vec3 c = toShadowUV(uLVP[i], wp);
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 0.0;
  c.z -= 0.0003;
  if (i == 0) return soft ? pcf3(uShadow0, c) : tap(uShadow0, c.xy, c.z);
  if (i == 1) return soft ? pcf3(uShadow1, c) : tap(uShadow1, c.xy, c.z);
  return soft ? pcf3(uShadow2, c) : tap(uShadow2, c.xy, c.z);
}
// 스포트라이트 원뿔: 빛→점 방향과 빛의 축이 이루는 각의 cos을 안쪽/바깥쪽 cos과 비교
float coneOf(int i, vec3 p, out vec3 L, out float dist) {
  L = uLPos[i] - p; dist = length(L); L /= dist;
  return smoothstep(uLCos[i].y, uLCos[i].x, dot(-L, uLDir[i]));
}
`;

// ---------------- 장면 셰이딩 ----------------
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
uniform sampler2D uKeyShadow;
uniform float uKeyTexel;
uniform int uHatchOwn;          // −2 = 빗금 끔, −1 = 빗금 켬(제외할 빛 없음), 0..2 = 이 빛은 빗금에서 제외(지금 보고 있는 카메라 자신)
uniform float uAOOn;

float keyShadow(vec3 wp) {
  vec3 c = toShadowUV(uKeyVP, wp); c.z -= 0.0015;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0) return 1.0;
  float sum = 0.0;   // 5×5 PCF: 직사광이 아니라 천장 조명이라 그림자를 넓게 흐린다
  for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) sum += tap(uKeyShadow, c.xy + vec2(x, y) * uKeyTexel * 1.5, c.z);
  return sum / 25.0;
}

void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uCamPos - vW);
  if (vMat == 2) { n = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(n, v) < 0.0) n = -n; }   // 결정: 면마다 법선 하나(플랫 셰이딩)
  if (vMat == 3) { fragColor = vec4(vec3(0.1, 0.9, 1.0) * 1.6, 1.0); return; }
  if (vMat == 4) { fragColor = vec4(RED * 2.6, 1.0); return; }

  float ao = mix(1.0, texture(uAO, gl_FragCoord.xy / uRes).r, uAOOn);
  vec3 amb = mix(vec3(0.33, 0.34, 0.36), vec3(0.6, 0.61, 0.62), n.y * 0.5 + 0.5);
  float kd = max(dot(n, uKeyDir), 0.0) * keyShadow(vW + n * 0.03);

  // 감시 빛: 원뿔 × 그림자 × 람베르트 / 거리²
  vec3 spots = vec3(0.0); float covered = 0.0;
  for (int i = 0; i < NL; i++) {
    if (uLInt[i] <= 0.0) continue;
    vec3 L; float d; float cone = coneOf(i, vW, L, d);
    if (cone <= 0.0) continue;
    float vis = cone * spotShadow(i, vW + n * 0.04, true);
    spots += RED * uLInt[i] * vis * max(dot(n, L), 0.0) / (d * d);
    if (i != uHatchOwn) covered = max(covered, vis);
  }

  vec3 col;
  if (vMat == 0 || vMat == 5) {               // 흰 무광 (방 껍데기는 1.5 m 판 이음매)
    vec3 alb = vec3(0.86);
    if (vMat == 0) {
      vec2 q = abs(n.y) > 0.5 ? vW.xz : (abs(n.x) > 0.5 ? vW.zy : vW.xy);
      vec2 g = abs(fract(q / 1.5) - 0.5);
      alb *= 1.0 - 0.10 * smoothstep(0.494, 0.499, max(g.x, g.y));
    }
    col = alb * (amb * ao * 0.8 + vec3(1.0, 0.99, 0.97) * kd * 0.7) + alb * spots;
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

// ---------------- 그림자 맵(깊이만) ----------------
export const depthVert = /* glsl */`void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const depthFrag = /* glsl */`out vec4 fragColor; void main() { fragColor = vec4(1.0); }`;

// ---------------- 법선·깊이 사전 패스 (SSAO·부피광 입력, 반해상도) ----------------
export const normalVert = /* glsl */`
out vec3 vVN;
void main() { vVN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const normalFrag = /* glsl */`
in vec3 vVN; out vec4 fragColor;
void main() { fragColor = vec4(normalize(vVN) * 0.5 + 0.5, 1.0); }`;

// ---------------- 전체 화면 패스 공통 ----------------
export const fsVert = /* glsl */`
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const VIEWPOS = /* glsl */`
uniform mat4 uInvProj;
vec3 viewPos(vec2 uv, float d) { vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
`;

// SSAO: 법선 쪽 반구 안 표본점 12개를 화면에 투영해, 깊이 버퍼의 표면이 표본점보다 앞에 있으면 가려진 것으로 센다
export const ssaoFrag = /* glsl */`
precision highp float;
in vec2 vUv; out vec4 fragColor;
uniform sampler2D tDepth, tNormal;
uniform mat4 uProj;
uniform vec3 uKernel[12];
uniform float uRadius;
${VIEWPOS}
void main() {
  float d = texture(tDepth, vUv).r;
  if (d >= 1.0) { fragColor = vec4(1.0); return; }
  vec3 P = viewPos(vUv, d);
  vec3 N = normalize(texture(tNormal, vUv).xyz * 2.0 - 1.0);
  // 4×4 화소마다 다른 회전 (뒤의 4×4 흐림이 이 무늬를 지운다)
  vec2 fc = mod(gl_FragCoord.xy, 4.0);
  float a = (fc.x * 4.0 + fc.y) / 16.0 * 6.2831853 + 0.37;
  vec3 rv = vec3(cos(a), sin(a), 0.0);
  vec3 T = normalize(rv - N * dot(rv, N)); vec3 Bt = cross(N, T);
  mat3 TBN = mat3(T, Bt, N);
  float occ = 0.0;
  for (int i = 0; i < 12; i++) {
    vec3 S = P + TBN * uKernel[i] * uRadius;
    vec4 c = uProj * vec4(S, 1.0); vec2 suv = c.xy / c.w * 0.5 + 0.5;
    float sz = viewPos(suv, texture(tDepth, suv).r).z;
    float range = smoothstep(0.0, 1.0, uRadius / abs(P.z - sz));
    occ += (sz >= S.z + 0.02 ? 1.0 : 0.0) * range;
  }
  fragColor = vec4(vec3(pow(1.0 - occ / 12.0, 2.2)), 1.0);
}`;
export const blur4Frag = /* glsl */`
precision highp float;
in vec2 vUv; out vec4 fragColor;
uniform sampler2D tIn; uniform vec2 uTexel;
void main() {
  float s = 0.0;
  for (int x = -2; x < 2; x++) for (int y = -2; y < 2; y++) s += texture(tIn, vUv + (vec2(x, y) + 0.5) * uTexel).r;
  fragColor = vec4(vec3(s / 16.0), 1.0);
}`;

// 부피광: 카메라에서 장면 표면까지 광선을 N구간으로 나누고, 표본점마다 '원뿔 안 + 빛에서 보임(그림자 맵 1탭)'이면 빛을 더한다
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
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));   // 인터리브드 그래디언트 노이즈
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

// 최종 합성: HDR + 부피광 → ACES 톤 매핑 → 감마. 해킹 카메라 화면이면 렌즈 왜곡·흑백(빨강 유지)·주사선·잡음
export const compositeFrag = /* glsl */`
precision highp float;
in vec2 vUv; out vec4 fragColor;
uniform sampler2D tHDR, tVol;
uniform vec2 uVolTexel, uRes;
uniform float uCCTV, uAlarm, uNoiseT, uTimeScale;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 uv = vUv;
  if (uCCTV > 0.5) { vec2 c = uv * 2.0 - 1.0; c *= (1.0 + 0.07 * dot(c, c)) / 1.14; uv = c * 0.5 + 0.5; }
  vec3 col = texture(tHDR, uv).rgb;
  vec3 vol = texture(tVol, uv).rgb * 0.4;
  vol += (texture(tVol, uv + uVolTexel * vec2(1, 1)).rgb + texture(tVol, uv + uVolTexel * vec2(-1, 1)).rgb
        + texture(tVol, uv + uVolTexel * vec2(1, -1)).rgb + texture(tVol, uv + uVolTexel * vec2(-1, -1)).rgb) * 0.15;
  col += vol;
  col = aces(col * (uCCTV > 0.5 ? 0.85 : 1.0));
  vec2 fc = gl_FragCoord.xy, q = vUv;
  if (uCCTV > 0.5) {
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    float redness = clamp((col.r - max(col.g, col.b)) * 2.0, 0.0, 1.0);
    col = mix(vec3(l) * vec3(0.92, 1.0, 0.98), col, redness);
    col *= 0.92 + 0.08 * sin(fc.y * 3.14159 * 0.5);
    col += (hash(fc * 1.7 + uNoiseT) - 0.5) * 0.06;
    col *= 0.55 + 0.45 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.35);
  } else {
    col *= 0.9 + 0.1 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.25);
    // 시간이 거의 멈췄을 때 가장자리를 살짝 식힌다 (멈춤 상태를 화면으로 알림)
    float edge = 1.0 - pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.6);
    col = mix(col, col * vec3(0.93, 0.96, 1.0), (1.0 - uTimeScale) * edge);
  }
  col = mix(col, vec3(1.0, 0.1, 0.08), uAlarm * 0.45);
  fragColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}`;
