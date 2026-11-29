// [MINE] 에어 샤워 소독 연기 (11/29 본인 요청: '진짜로 연기가 나와서 소독하는 느낌')
//  · 노즐(벽의 검은 띠 위 점)마다 입자 N개를 미리 만들어 두고, 위치는 전부 정점 셰이더에서 시간으로 계산 (CPU 갱신 없음)
//  · 입자 i의 k번째 분사 시각 = 위상 + k·수명 → 나이 = 지금 − 분사 시각. 분사 끝 시각(uEmitEnd) 뒤에 태어난 입자는 안 그림
//    → 분사가 멈춰도 이미 나온 연기는 끝까지 흩어지고 사라짐
//  · 움직임: 노즐 방향으로 빠르게 뿜어져 공기 저항으로 멈춤 d(t) = v0·τ·(1 − e^(−t/τ)), 옆으로 퍼짐, 아래로 가라앉음(바닥 흡입구 쪽 기류), 느린 소용돌이
//  · 크기는 나이에 따라 커지고, 불투명도는 금방 올라갔다 천천히 사라짐
//  · 소프트 파티클: 사전 패스 깊이와 입자 깊이 차이가 작으면 옅게 → 큰 점이 벽·바닥에 꽂히는 날카로운 경계가 안 보임
//  · 판정(감시·충돌)과 무관한 연출 전용. 에어 샤워 안에는 감시 카메라가 없음
import * as THREE from 'three';

const vert = /* glsl */`
in vec3 aDir; in vec4 aSeed;
uniform float uT, uEmitEnd, uLife, uPx;
uniform vec3 uMin, uMax;
out float vA; out float vZ; out float vAge;
void main() {
  float life = uLife * (0.8 + 0.4 * aSeed.w);
  float ph = aSeed.x * life;
  float k = floor((uT - ph) / life);
  float tb = ph + k * life;                    // 지금 보이는 분사의 시각
  float age = uT - tb;
  float ok = step(ph, uT) * step(tb, uEmitEnd);
  vec3 side = normalize(cross(aDir, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(side, aDir);
  float tau = 0.38;
  float d = 3.6 * tau * (1.0 - exp(-age / tau));                      // 뿜어져 나와 공기 저항으로 멈춤
  vec3 p = position + aDir * d
         + (side * (aSeed.y - 0.5) + up * (aSeed.z - 0.5)) * 1.1 * d   // 원뿔처럼 퍼짐
         + vec3(0.0, -0.22, 0.0) * age * age                           // 아래로 가라앉음
         + vec3(sin(age * 2.7 + aSeed.y * 19.0), 0.25 * sin(age * 1.9 + aSeed.w * 7.0), cos(age * 2.3 + aSeed.z * 17.0)) * 0.09 * age;   // 소용돌이
  p = clamp(p, uMin, uMax);                    // 에어 샤워 칸 밖으로 안 나감
  float u = age / life;
  vAge = u;
  vA = ok * smoothstep(0.0, 0.05, age) * pow(1.0 - u, 1.5) * 0.6;
  float r = mix(0.03, 0.34, pow(clamp(u, 0.0, 1.0), 0.6)) * (0.7 + 0.6 * aSeed.w);   // 반지름 (m) — 노즐 가까이는 작고 진한 분사, 멀어질수록 크고 옅은 뭉게
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vZ = -mv.z;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = vA > 0.003 ? clamp(uPx * r / max(-mv.z, 0.05), 1.0, 450.0) : 0.0;
}`;
const frag = /* glsl */`
precision highp float;
in float vA; in float vZ; in float vAge; out vec4 fragColor;
uniform sampler2D tDepth; uniform vec2 uRes; uniform float uNear, uFar;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q) * 2.0;
  float soft = pow(max(0.0, 1.0 - d * d), 2.0);   // 가장자리까지 부드럽게 사라지는 뭉게 (원판 경계가 거품처럼 보이지 않게)
  if (soft <= 0.0 || vA < 0.003) discard;
  // 소프트 파티클: 장면 깊이(선형) − 입자 깊이가 0.35 m보다 작으면 옅게
  float zb = texture(tDepth, gl_FragCoord.xy / uRes).r * 2.0 - 1.0;
  float sceneZ = 2.0 * uNear * uFar / (uFar + uNear - zb * (uFar - uNear));
  float fade = clamp((sceneZ - vZ) / 0.35, 0.0, 1.0);
  // 흰 방 위에서도 덩어리로 보이게 가짜 조명: 위(천장 조명 쪽)는 벽보다 밝게, 아래는 회청색 그늘 (gl_PointCoord.y는 아래로 커짐)
  float lit = clamp(0.5 - q.y * 1.6 + (soft - 0.5) * 0.4, 0.0, 1.0);
  vec3 c = mix(vec3(0.72, 0.76, 0.80), vec3(1.25, 1.28, 1.32), lit);   // 에어 샤워 안은 회색 스테인리스 판이라 흰 연기가 드러남
  fragColor = vec4(c, vA * soft * fade);
}`;

/** nozzles: [{ pos: [x,y,z], dir: [x,y,z] }], box: Box3(에어 샤워 칸 안쪽) → THREE.Points */
export function makeSmoke(nozzles, box, perNozzle = 20) {   // 노즐 25개 × 20 = 입자 500개
  const n = nozzles.length * perNozzle;
  const P = new Float32Array(n * 3), D = new Float32Array(n * 3), S = new Float32Array(n * 4);
  let s = 7; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  nozzles.forEach((nz, j) => {
    const dir = new THREE.Vector3(...nz.dir).normalize();
    for (let i = 0; i < perNozzle; i++) {
      const k = j * perNozzle + i;
      P.set(nz.pos, k * 3); D.set([dir.x, dir.y, dir.z], k * 3);
      S.set([(i + rnd() * 0.8) / perNozzle, rnd(), rnd(), rnd()], k * 4);   // 위상은 고르게 + 흔들림 → 노즐마다 끊김 없이 뿜음
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('aDir', new THREE.BufferAttribute(D, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(S, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, depthTest: true,
    uniforms: { uT: { value: 0 }, uEmitEnd: { value: 0 }, uLife: { value: 1.3 }, uPx: { value: 1000 },
      uMin: { value: box.min.clone() }, uMax: { value: box.max.clone() },
      tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 200 } } });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false;
  return pts;
}
