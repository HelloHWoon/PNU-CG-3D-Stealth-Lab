// [MINE] 장면 셰이딩: 감시 빛(원뿔 × 그림자 × 람베르트 / d²) + 천장 확산광(정사영 그림자) + AO + 재질 4종.
// 재질 번호는 render/mat.js. 수업 연결: W12 조명·셰이딩(Flat/Phong), Schlick 프레넬, 그림자 맵.
import { LIGHTS } from './common.js';
import { BUILD_COMMON } from './build.js';

// 장면 패스 정점 셰이더: 월드 위치·법선·재질 번호를 넘긴다
export const worldVert = /* glsl */`
in float aMat;
in vec3 aBMin;          // 이 면이 속한 상자의 최소·최대 좌표 (레벨 상자만, 나머지는 0 → 외곽선 없음)
in vec3 aBMax;
out vec3 vW;
out vec3 vN;
out vec3 vMin;
out vec3 vMax;
flat out int vMat;
invariant gl_Position;   // 깊이 사전 패스(prepass.js zPreVert)와 같은 식·같은 깊이가 보장되게 (11/29)
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vMat = int(aMat + 0.5);
  vMin = aBMin; vMax = aBMax;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const worldFrag = /* glsl */`
precision highp float;
${LIGHTS}
in vec3 vW;
in vec3 vN;
in vec3 vMin;
in vec3 vMax;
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
#ifdef BUILD
// 시험실 생성 연출 전용 판 (11/27). 평소 셰이더에는 discard가 없어야 하므로(있으면 GPU가 early-Z를 끌 수 있음) #define으로 따로 컴파일
// 생성 평면: 시작점 uBuildO에서 보는 방향 uBuildDir(수평) 쪽으로 밀려가는 평면, uBuildR = 평면 위치(m) (11/27: 동심원 → 보는 방향으로)
${BUILD_COMMON}
uniform float uBuildDev;        // 장치 생성 진행도 0..1
#endif

float keyShadow(vec3 wp) {
  vec3 c = toShadowUV(uKeyVP, wp); c.z -= 0.0015;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0) return 1.0;
  // 천장 조명이라 그림자를 넓게 흐림: 하드웨어 PCF 탭 3×3 (예전 직접 비교 5×5 = 25탭 → 9탭, 각 탭이 2×2를 섞어 더 부드러움)
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) sum += texture(uKeyShadow, vec3(c.xy + vec2(x, y) * uKeyTexel * 1.8, c.z));
  return sum / 9.0;
}

// 물체 외곽선 (일반 화면): 해킹 모드 테두리와 같은 판정 — 세 축 중 두 축 이상이 상자 경계에 가까우면 모서리.
// 장면 패스 안에서 바로 계산하므로 추가 패스가 없고, 가려진 모서리는 깊이 검사로 저절로 빠진다.
float boxEdge() {
  if (vMin.y > vMax.y + 0.5) {   // 무게중심 모드 (로우폴리 모양, level/carModel.js): vMin = 무게중심 좌표, vMax + 10 = 진짜 모서리 표시
    vec3 m = vMax + 10.0, w = fwidth(vMin) * 1.1 + 1e-4;
    vec3 e = (1.0 - smoothstep(w * 0.5, w * 1.5, vMin)) * step(0.5, m);
    return max(max(e.x, e.y), e.z);
  }
  if (vMax.x <= vMin.x) return 0.0;
  vec3 d = min(vW - vMin, vMax - vW);
  vec3 w = fwidth(vW) * 1.1 + 1e-4;
  vec3 near = 1.0 - smoothstep(w * 0.5, w * 1.5, d);
  return max(max(near.x * near.y, near.y * near.z), near.z * near.x);
}

// 하얀 컨테이너 무늬 (11/29 성능, 설계 기록 179번): 골판 8줄·위아래 테두리·문 끝(이음매·잠금 막대 4개·손잡이)을 상자 대신 여기서 그림.
//  몸통 상자의 범위(vMin·vMax)에서 긴 축·길이 방향 좌표 u·높이 y·폭 방향 좌표 c를 얻고, 옛 상자 장식의 모서리 자리에 외곽선(boxEdge와 같은 fwidth 픽셀 폭)
//  + 홈·막대에 옅은 그늘. 화면에서 몇 픽셀이든 같은 식이라 거리에 따라 모양이 바뀌지 않음(LOD의 '갑자기 바뀜' 없음)
//  반환: x = 외곽선 세기 0..1, y = 밝기 배율. doorSide = 문 끝면의 방향(+1 / −1, 0 = 문 없음)
float lineAt(float q, float at, float w) { return 1.0 - smoothstep(w * 0.5, w * 1.5, abs(q - at)); }
vec2 containerPattern(vec3 n, float doorSide) {
  vec3 sz = vMax - vMin, mid = (vMin + vMax) * 0.5;
  bool ax = sz.x >= sz.z;                                 // 긴 축이 x인가
  float u = ax ? vW.x - vMin.x : vW.z - vMin.z, L = ax ? sz.x : sz.z;
  float c = ax ? vW.z - mid.z : vW.x - mid.x;              // 폭 방향 (가운데 0)
  float y = vW.y - vMin.y, H = sz.y;
  // 미분은 분기 전에 (화소 묶음 안에서 갈라지면 값이 정의되지 않음)
  float wu = fwidth(u) * 1.1 + 1e-4, wy = fwidth(y) * 1.1 + 1e-4, wc = fwidth(c) * 1.1 + 1e-4;
  float side = ax ? abs(n.z) : abs(n.x), endN = ax ? n.x : n.z;
  float ln = 0.0, shade = 1.0;
  if (side > 0.5) {                                        // 긴 옆면: 골판 + 위아래 테두리
    float m = 0.23, pitch = (L - 2.0 * m) / 8.0, hw = 0.28;   // 옛 장식과 같은 배치 (가장자리 23 cm 띄우고 8줄, 골판 폭 = 간격의 56 %)
    float t = (u - m) / pitch, f = fract(t) - 0.5;
    float inU = step(0.0, t) * step(t, 8.0), inY = step(0.2, y) * step(y, H - 0.2);
    float inRib = step(abs(f), hw) * inU;
    ln = max(ln, (1.0 - smoothstep(wu * 0.5, wu * 1.5, abs(abs(f) - hw) * pitch)) * inU * inY);   // 골판 세로 모서리
    ln = max(ln, max(lineAt(y, 0.2, wy), lineAt(y, H - 0.2, wy)) * inRib);                          // 골판 위아래 끝
    ln = max(ln, max(lineAt(y, 0.16, wy), lineAt(y, H - 0.16, wy)) * step(0.1, u) * step(u, L - 0.1));   // 위아래 테두리 띠
    shade = mix(0.955, 1.0, max(inRib, 1.0 - inY * inU));                                           // 골판 사이 홈은 살짝 어둡게 (옛 AO 그늘 대신)
  } else if (doorSide != 0.0 && endN * doorSide > 0.5) {   // 문 끝면: 가운데 이음매 + 잠금 막대 4개 + 손잡이
    float inY = step(0.2, y) * step(y, H - 0.2);
    ln = max(ln, lineAt(c, 0.0, wc) * inY);
    for (int k = 0; k < 4; k++) {
      float zz = k == 0 ? -0.85 : k == 1 ? -0.42 : k == 2 ? 0.42 : 0.85;
      float inBarY = step(0.15, y) * step(y, H - 0.15);
      float inBar = step(abs(c - zz), 0.022) * inBarY;
      ln = max(ln, max(lineAt(c, zz - 0.022, wc), lineAt(c, zz + 0.022, wc)) * inBarY);
      shade = min(shade, mix(1.0, 0.86, inBar));
      float h0 = zz > 0.0 ? zz + 0.01 : zz - 0.21, h1 = h0 + 0.2;                                   // 손잡이: 막대에서 바깥쪽으로 20 cm, 높이 1.05 m
      float inHx = step(h0, c) * step(c, h1), inHy = step(1.025, y) * step(y, 1.075);
      ln = max(ln, max(lineAt(y, 1.025, wy), lineAt(y, 1.075, wy)) * inHx + max(lineAt(c, h0, wc), lineAt(c, h1, wc)) * inHy);
      shade = min(shade, mix(1.0, 0.86, inHx * inHy));
    }
  }
  return vec2(clamp(ln, 0.0, 1.0), shade);
}

// 수납장 무늬 (11/29 5차, 설계 기록 189번 — level/office.js cabinet). 처음(188번)엔 문짝·서랍·손잡이·위판을 얇은 상자 수백 개로 붙여
//  노트북에서 그림자·장면 패스가 1.5~1.8배로 늘었음 → 상자 하나 + 이 무늬로 (180번 컨테이너 골판과 같은 방법). 반환 (선 세기, 밝기 배율)
//  m = 재질 번호 14~17 = 앞면 방향 +x · −x · +z · −z. 앞면만: 문 이음매(약 0.6 m마다), 아래 걸레받이 선,
//  낮은 장(1.2 m 이하)은 서랍 줄 + 위판 선, 손잡이는 짧은 어두운 막대(문 두 짝씩 가운데로 모이게)
vec2 cabinetPattern(vec3 n, int m) {
  vec3 sz = vMax - vMin, p = vW - vMin;
  vec3 fwd = m == 14 ? vec3(1.0, 0.0, 0.0) : m == 15 ? vec3(-1.0, 0.0, 0.0) : m == 16 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 0.0, -1.0);
  bool fx = abs(fwd.x) > 0.5;
  float a = fx ? p.z : p.x, W = fx ? sz.z : sz.x, y = p.y, H = sz.y;
  float wa = fwidth(a) * 1.1 + 1e-4, wy = fwidth(y) * 1.1 + 1e-4;   // 미분은 분기 전에
  float ln = 0.0, shade = 1.0;
  if (dot(n, fwd) > 0.5) {
    float nd = max(1.0, floor(W / 0.6 + 0.5)), dw = W / nd, k = a / dw, j = floor(k + 0.5);
    bool low = H <= 1.2;
    float top = low ? H - 0.24 : H - 0.04;
    ln = max(ln, lineAt(a, j * dw, wa) * step(0.5, j) * step(j, nd - 0.5));     // 문 이음매 (양끝은 외곽선이 그림)
    ln = max(ln, lineAt(y, 0.08, wy));                                             // 걸레받이
    if (low) ln = max(ln, max(lineAt(y, top, wy), lineAt(y, H - 0.03, wy)));       // 서랍 줄 · 위판
    float di = min(floor(k), nd - 1.0), local = a - di * dw;
    float edge = nd < 1.5 ? local : (mod(di, 2.0) < 0.5 ? dw - local : local);    // 손잡이 쪽 문 가장자리까지
    float hy = low ? top - 0.12 : H * 0.55;
    shade = mix(1.0, 0.72, step(abs(edge - 0.07), 0.012) * step(abs(y - hy), low ? 0.05 : 0.09));
  }
  return vec2(ln, shade);
}
// 물류 창고 소품 무늬 (11/29, 설계 기록 180번 — level/warehouse.js). 반환은 containerPattern과 같이 (선 세기, 밝기 배율)
float hash12(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
//  팔레트 화물: 아래 15 cm = 팔레트(위·아래 판, 받침 블록 3개, 그 사이 포크 구멍은 어둡게), 위 = 상자 2단(이음매 선·테이프 띠).
//  상자마다 랩 유무·상자 배치(2 × 2 / 3 × 2)를 위치 해시로 바꿔 같은 모양만 반복되지 않게. 판정은 바깥 상자 하나 그대로
vec2 palletPattern(vec3 n) {
  vec3 sz = vMax - vMin, p = vW - vMin;
  float wx = fwidth(p.x) * 1.1 + 1e-4, wy = fwidth(p.y) * 1.1 + 1e-4, wz = fwidth(p.z) * 1.1 + 1e-4;
  float h = hash12(vMin.xz), wrap = step(0.45, h), cols = fract(h * 7.0) > 0.5 ? 3.0 : 2.0;
  float PB = sz.y <= 0.2 ? sz.y : 0.15, ln = 0.0, shade = 1.0;
  if (abs(n.y) < 0.5) {                                              // 옆면
    bool fx = abs(n.x) > 0.5;
    float a = fx ? p.z : p.x, Wf = fx ? sz.z : sz.x, wa = fx ? wz : wx, y = p.y;
    if (y < PB) {
      float deck = 0.022, blk = 0.145;
      float inBlk = step(a, blk) + step(abs(a - Wf * 0.5), blk * 0.5) + step(Wf - blk, a);
      float hole = (1.0 - min(inBlk, 1.0)) * step(deck, y) * step(y, PB - deck);   // 포크 구멍
      shade = mix(1.0, 0.5, hole);
      ln = max(max(lineAt(y, deck, wy), lineAt(y, PB - deck, wy)) * (1.0 - min(inBlk, 1.0)), 0.0);
      ln = max(ln, (lineAt(a, blk, wa) + lineAt(a, Wf * 0.5 - blk * 0.5, wa) + lineAt(a, Wf * 0.5 + blk * 0.5, wa) + lineAt(a, Wf - blk, wa)) * step(deck, y) * step(y, PB - deck));
    } else {
      float nc = fx ? 2.0 : cols, layer = (sz.y - PB) * 0.5;
      float ca = a / Wf * nc, cy = (y - PB) / layer;
      float seam = max(lineAt(fract(ca + 0.5) - 0.5, 0.0, wa * nc / Wf) * step(0.5, ca) * step(ca, nc - 0.5), lineAt(y, PB + layer, wy));
      ln = max(ln, seam * mix(1.0, 0.35, wrap));                     // 랩 위로는 이음매가 흐릿하게
      ln = max(ln, lineAt(y, PB, wy));                                 // 팔레트 윗면 선
      shade = 0.97 + 0.03 * hash12(floor(vec2(ca, cy)) + vMin.xz);    // 상자마다 아주 조금 다른 흰색
      shade *= mix(1.0, 0.985 + 0.015 * sin(y * 40.0 + a * 6.0), wrap);   // 랩: 감긴 결
    }
  } else if (n.y > 0.5) {                                            // 윗면
    if (sz.y <= 0.2) {                                               // 빈 팔레트: 윗판 5장 (사이 틈)
      float t = p.x / sz.x * 5.0, g = abs(fract(t) - 0.5) * sz.x / 5.0;
      shade = mix(0.55, 1.0, smoothstep(0.075, 0.08, g)) ;
      ln = lineAt(g, 0.08, wx);
    } else {
      float ca = p.x / sz.x * cols, cb = p.z / sz.z * 2.0;
      float seam = max(lineAt(fract(ca + 0.5) - 0.5, 0.0, wx * cols / sz.x) * step(0.5, ca) * step(ca, cols - 0.5),
                       lineAt(p.z, sz.z * 0.5, wz));
      ln = max(ln, seam * mix(1.0, 0.45, wrap));
      float tape = step(abs(fract(ca) - 0.5) * sz.x / cols, 0.025);   // 상자마다 가운데 테이프 띠
      shade = mix(1.0, 0.9, tape * (1.0 - wrap * 0.5));
    }
  }
  return vec2(clamp(ln, 0.0, 1.0), shade);
}
//  도크 레벨러: 윗면 = 줄무늬 철판(대각선 짧은 돌기 — 멀어서 촘촘해지면 흐려짐) + 벽 쪽 경첩 선, 앞면 = 양 끝 고무 범퍼(어둡게)
vec2 dockPattern(vec3 n) {
  vec3 sz = vMax - vMin, p = vW - vMin;
  float wx = fwidth(p.x) * 1.1 + 1e-4, wy = fwidth(p.y) * 1.1 + 1e-4, wz = fwidth(p.z) * 1.1 + 1e-4;
  float ln = 0.0, shade = 1.0;
  if (n.y > 0.5) {
    vec2 q = p.xz / 0.09, cell = floor(q), f = fract(q) - 0.5;
    vec2 d = mod(cell.x + cell.y, 2.0) < 0.5 ? vec2(f.x + f.y, f.x - f.y) : vec2(f.x - f.y, f.x + f.y);
    float bump = (1.0 - smoothstep(0.08, 0.14, abs(d.y))) * (1.0 - smoothstep(0.3, 0.4, abs(d.x)));
    float fade = 1.0 - smoothstep(0.01, 0.03, max(wx, wz));          // 화면에서 돌기가 몇 픽셀이 안 되면 무늬 끔 (깜빡임 방지)
    shade = 1.0 - 0.07 * bump * fade;
    ln = lineAt(p.z, sz.z - 0.12, wz);                                // 경첩 (벽 쪽)
  } else if (abs(n.z) > 0.5) {
    float bump = step(abs(p.x - 0.25), 0.13) + step(abs(p.x - (sz.x - 0.25)), 0.13);
    float inB = min(bump, 1.0) * step(0.15, p.y) * step(p.y, 0.45);
    shade = mix(1.0, 0.72, inB);
    ln = max(lineAt(p.y, sz.y - 0.05, wy), inB * 0.0);
    ln = max(ln, (lineAt(p.x, 0.12, wx) + lineAt(p.x, 0.38, wx) + lineAt(p.x, sz.x - 0.38, wx) + lineAt(p.x, sz.x - 0.12, wx)) * step(0.15, p.y) * step(p.y, 0.45));
    ln = max(ln, (lineAt(p.y, 0.15, wy) + lineAt(p.y, 0.45, wy)) * min(bump, 1.0));
  }
  return vec2(clamp(ln, 0.0, 1.0), shade);
}
//  하역장 셔터: 가로 살 10 cm (촘촘해지면 흐려짐), 아래 바 15 cm, 양옆 안내 레일
vec2 shutterPattern(vec3 n) {
  vec3 sz = vMax - vMin, p = vW - vMin;
  float wy = fwidth(p.y) * 1.1 + 1e-4, wa = fwidth(abs(n.z) > 0.5 ? p.x : p.z) * 1.1 + 1e-4;
  float a = abs(n.z) > 0.5 ? p.x : p.z, Wf = abs(n.z) > 0.5 ? sz.x : sz.z;
  float fade = 1.0 - smoothstep(0.012, 0.03, wy);
  float slat = lineAt(fract(p.y / 0.1 + 0.5) - 0.5, 0.0, wy / 0.1) * fade * step(0.15, p.y);
  float ln = max(slat * 0.6, lineAt(p.y, 0.15, wy));
  ln = max(ln, lineAt(a, 0.08, wa) + lineAt(a, Wf - 0.08, wa));
  float shade = mix(0.93, 1.0, step(0.15, p.y)) * mix(0.9, 1.0, step(0.08, a) * step(a, Wf - 0.08));
  return vec2(clamp(ln, 0.0, 1.0), shade);
}

void main() {
#ifdef BUILD
  // 2.8 cm 가로 조각마다 다른 시차 → 경계가 매끈한 원이 아니라 가는 선들이 차례로 들어차며 생김 (지직거림과 같은 '선' 언어)
  float jit = bh(floor(vW.y * 36.0));
  #ifdef DEV
  float lead = uBuildDev - jit * 0.85;                    // 장치: 조각이 무작위 순서로
  if (lead < 0.0) discard;
  float glow = 1.0 - smoothstep(0.0, 0.15, lead);
  #else
  float lead = uBuildR - buildDist(vW);                  // 방: 보는 방향으로 밀려가는 평면 (입자와 같은 식)
  if (lead < 0.0) discard;
  float glow = 1.0 - smoothstep(0.0, 0.6, lead);
  #endif
#endif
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
    float vis = cone * spotShadowUV(i, vW + n * uNormalOffset, uPcf > 0.5, luv);
    float e = uLInt[i] * vis * max(dot(n, L), 0.0) / (d * d);   // 받은 빛
    spots += RED * e;
    // 물들이는 정도는 받은 빛의 양이 아니라 '감시 범위 안인가'(원뿔 × 그림자)로: 멀리 있는 카메라도 범위 전체가 진한 빨강
    redAmt = max(redAmt, vis);
    if (i != uHatchOwn) covered = max(covered, vis);
  }
  redAmt = clamp(redAmt, 0.0, 1.0);

  vec3 col;
  if (vMat == 0 || vMat >= 5) { // 흰 무광 (방 껍데기는 1.5 m 판 이음매) / 6 = 바닥 칠(주차선): 같은 조명, 회색 반사율 / 7~9 = 컨테이너 무늬 / 10~12 = 창고 소품 무늬 / 13 = 에어 샤워 회색 칠 / 14~17 = 수납장 무늬
    vec3 alb = vMat == 6 ? vec3(0.6, 0.6, 0.58) : vec3(0.95);
    if (vMat == 13) alb = vec3(0.44);   // 에어 샤워 칸 회색 칠 (11/29 2차: 세로 결 = '텍스처'라 흰색·회색·검정·빨강만 쓰는 화면 언어와 어긋나 단색으로)
    vec2 pat = vec2(0.0, 1.0);
    if (vMat >= 7 && vMat <= 9) pat = containerPattern(n, vMat == 8 ? 1.0 : vMat == 9 ? -1.0 : 0.0);
    else if (vMat == 10) pat = palletPattern(n);
    else if (vMat == 11) pat = dockPattern(n);
    else if (vMat == 12) pat = shutterPattern(n);
    else if (vMat >= 14 && vMat <= 17) pat = cabinetPattern(n, vMat);
    alb *= pat.y;
    if (vMat == 0) {
      vec2 q = abs(n.y) > 0.5 ? vW.xz : (abs(n.x) > 0.5 ? vW.zy : vW.xy);
      vec2 g = abs(fract(q / 1.5) - 0.5);
      alb *= 1.0 - 0.06 * smoothstep(0.494, 0.499, max(g.x, g.y));
    }
    vec3 base = alb * (amb * ao * 0.95 + vec3(1.0, 0.99, 0.97) * kd * 0.45);
    // 감마 보정이 어두운 값을 크게 끌어올리므로(0.03 → 0.2) 초록·파랑을 거의 다 빼야 진한 빨강이 된다
    col = mix(base, base * vec3(0.9, 0.012, 0.01), redAmt * 0.98) + alb * spots * 0.04;
    col *= 1.0 - 0.5 * max(boxEdge(), pat.x * 0.9);   // 물체 외곽선: 벽·바닥과 구분 (+ 컨테이너 무늬 선)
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
#ifdef BUILD
  col = mix(col, vec3(0.05, 0.6, 0.8), glow * 0.6);   // 막 생긴 조각은 하늘색으로 물듦 (밝은 빈 공간 위라 발광 대신 진한 색)
#endif
  fragColor = vec4(col, 1.0);
}`;

// 해킹 모드가 다 켜졌을 때의 장면 패스 (11/27 성능): 조명·그림자·감시 빛 없이 재질 번호와 법선으로 밝기만.
//  합성의 해킹 화면은 장면 밝기를 아주 어둡게(약 5 %)만 써서 형태·손 실루엣을 남기는 용도라, 이 정도면 화면 차이가 거의 없음
export const hackSceneVert = /* glsl */`
in float aMat;
out vec3 vN;
flat out int vMat;
void main() {
  vN = normalize(mat3(modelMatrix) * normal);
  vMat = int(aMat + 0.5);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;
export const hackSceneFrag = /* glsl */`
precision highp float;
in vec3 vN;
flat in int vMat;
out vec4 fragColor;
void main() {
  vec3 n = normalize(vN);
  float l = 0.55 + 0.3 * max(n.y, 0.0) + 0.1 * abs(n.x);    // 흰 면: 위를 보는 면이 조금 밝게
  if (vMat == 1) l = 0.02;                                    // 검은 광택 (장치·단말기·문·손 장치)
  else if (vMat == 2) l = 0.25;                               // 결정 (드론)
  else if (vMat == 3) l = 1.6;                                // 청록 발광
  else if (vMat == 4) l = 2.0;                                // 빨간 발광
  else if (vMat == 6) l = 0.4;                                // 바닥 칠
  else if (vMat == 13) l = 0.3;                               // 스테인리스 판 (에어 샤워)
  fragColor = vec4(vec3(l), 1.0);
}`;
