// [MINE] 렌더링 파이프라인. 한 프레임 = 그림자 맵(빛마다) → 법선·깊이 사전 패스 → SSAO → 장면 → 부피광 → 합성.
// 반해상도 패스: 사전 패스·SSAO·부피광 (MX550 예산 때문에). 장면 패스만 원래 해상도 + MSAA.
// three.js가 해 주는 것: 메시 그리기 호출, 행렬 계산, 렌더 타깃(FBO) 생성. 조명·그림자 비교·AO·부피광·톤 매핑은 셰이더에서 직접.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GpuTimer } from '../debug/gpuTimer.js';
import { worldVert, worldFrag, hackSceneVert, hackSceneFrag } from './shaders/world.js';
import { depthVert, depthFrag, zPreVert, normalVert, normalFrag, depthBuildVert, depthBuildFrag, normalBuildVert, normalBuildFrag } from './shaders/prepass.js';
import { particleVert, particleFrag, gridVert, gridFrag } from './shaders/build.js';
import { sampleSurface } from './buildFx.js';
import { fsVert } from './shaders/fullscreen.js';
import { ssaoFrag, blur4Frag } from './shaders/ssao.js';
import { volumeFrag } from './shaders/volume.js';
import { compositeFrag } from './shaders/composite.js';
import { edgeVert, edgeFrag, targetVert, targetFrag, covGenVert, covGenFrag, covGenDepthFrag, covVert, covFrag, coneLineVert, coneLineFrag, termPathVert, termPathFrag } from './shaders/hack.js';

// 레이어: WORLD = 모든 카메라, BODY = 플레이어 몸(감시 카메라 화면·그림자에만), HAND = 1인칭 장치(1인칭 화면에만)
export const LAYER = { WORLD: 0, BODY: 1, HAND: 2 };
// 감시 범위 표시: 바닥이 겹쳐 그려져도 밝기가 더해지지 않게 최댓값 혼합
const MAXB = { blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendEquationAlpha: THREE.MaxEquation, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide };
const ADD = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  depthTest: false, depthWrite: false, transparent: true };   // 해킹 모드 패스: 깊이 검사 없이 더하기
export const MAX_LIGHTS = 5;   // 셰이더 배열 크기(NL)와 같아야 함 (11/29: 3 → 5)

function depthTarget(size) {
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
  rt.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
  // 비교 모드: 셰이더에서 sampler2DShadow로 읽으면 하드웨어가 깊이를 비교하고, 선형 필터로 이웃 2×2 결과를 섞어 줌(하드웨어 PCF)
  rt.depthTexture.compareFunction = THREE.LessEqualCompare;
  rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.LinearFilter;
  return rt;
}
// 실험을 되풀이할 수 있게 고정 시드 난수 (SSAO 커널이 실행마다 달라지지 않게)
function seeded(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export class Pipeline {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = scene;
    this.timer = new GpuTimer(renderer.getContext());
    this.opts = { ao: CONFIG.ssao.on, volume: CONFIG.volume.on, volSteps: CONFIG.volume.steps, half: CONFIG.render.half,
      scale: CONFIG.render.scale, msaa: CONFIG.render.msaa, volScale: CONFIG.volume.scale, zpre: CONFIG.render.zPrepass, lightCull: CONFIG.render.lightCull };
    const S = CONFIG.shadow;

    // 감시 빛의 그림자 맵과 그 시점 카메라 (원근 투영)
    this.lightCams = Array.from({ length: MAX_LIGHTS }, () => { const c = new THREE.PerspectiveCamera(45, 1, S.spotNear, S.spotFar); c.layers.enable(LAYER.BODY); return c; });
    this.shadowRTs = Array.from({ length: MAX_LIGHTS }, () => depthTarget(S.spotSize));
    // 빛이 MAX_LIGHTS보다 적은 방(메뉴 방 = 2개)에서는 남는 그림자 맵이 한 번도 그려지지 않아, GPU에 '비교용 깊이 텍스처'로 만들어지지 않은 채
    // 셰이더의 sampler2DShadow에 묶임 → 'texture format과 sampler type 불일치' 오류. 시작할 때 모두 한 번 지워서 미리 만들어 둠 (11/27)
    for (const rt of this.shadowRTs) { renderer.setRenderTarget(rt); renderer.clear(); }
    renderer.setRenderTarget(null);
    this.lightOn = new Array(MAX_LIGHTS).fill(false);
    // 빛 컬링(11/29, 설계 기록 179번): 빛마다 '감시 거리까지 자른 원뿔'을 감싸는 구 → 화면 카메라의 절두체와 안 겹치면 그 프레임엔 그림자 맵·화면 조명·부피광에서 뺌
    this.lightSph = Array.from({ length: MAX_LIGHTS }, () => new THREE.Sphere());
    this.lightDrawn = 0;   // 성능 표시용: 이번 프레임에 실제로 그린 빛 수
    this._frustum = new THREE.Frustum(); this._vp = new THREE.Matrix4(); this._keepInt = new Array(MAX_LIGHTS).fill(0);
    // 천장 확산광: 방 전체를 덮는 정사영 그림자 맵
    this.keyDir = new THREE.Vector3(-0.35, 1.0, 0.45).normalize();
    this.keyCam = new THREE.OrthographicCamera(-13, 13, 13, -13, 0.5, 40);
    this.keyCam.layers.enable(LAYER.BODY);
    this.keyCam.position.copy(this.keyDir).multiplyScalar(18); this.keyCam.lookAt(0, 0, 0); this.keyCam.updateMatrixWorld();
    this.keyRT = depthTarget(S.keySize);

    const mat = (v, f, extra = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: v, fragmentShader: f, ...extra });
    this.depthMat = mat(depthVert, depthFrag); this.depthMat.colorWrite = false;
    this.zPreMat = mat(zPreVert, depthFrag); this.zPreMat.colorWrite = false;   // 장면 패스 앞 깊이 사전 패스 (같은 해상도)
    this.normalMat = mat(normalVert, normalFrag);

    const lightUniforms = () => ({
      uLPos: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3()) },
      uLDir: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3(0, -1, 0)) },
      uLCos: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector2(1, 1)) },
      uLInt: { value: new Array(MAX_LIGHTS).fill(0) },
      uLVP: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Matrix4()) },
      uShadow0: { value: this.shadowRTs[0].depthTexture }, uShadow1: { value: this.shadowRTs[1].depthTexture }, uShadow2: { value: this.shadowRTs[2].depthTexture },
      uShadow3: { value: this.shadowRTs[3].depthTexture }, uShadow4: { value: this.shadowRTs[4].depthTexture },
      uShadowTexel: { value: 1 / S.spotSize }, uSpotBias: { value: S.spotBias }, uPcf: { value: 1 }, uLRange: { value: new Array(MAX_LIGHTS).fill(26) },
    });
    // 장면 재질 (모든 메시가 이 하나를 공유, 재질 차이는 정점 속성 aMat)
    this.worldMat = mat(worldVert, worldFrag, {
      uniforms: { ...lightUniforms(), uCamPos: { value: new THREE.Vector3() }, uAO: { value: null }, uRes: { value: new THREE.Vector2() },
        uKeyDir: { value: this.keyDir }, uKeyVP: { value: new THREE.Matrix4() }, uKeyShadow: { value: this.keyRT.depthTexture }, uKeyTexel: { value: 1 / S.keySize },
        uHatchOwn: { value: -2 }, uAOOn: { value: 1 }, uNormalOffset: { value: S.normalOffset }, uTime: { value: 0 } },
    });
    this.lightU = [this.worldMat.uniforms];
    // 시험실 생성 연출용 판 2개 (#define BUILD: 방 / BUILD+DEV: 장치). 균일 변수는 장면 재질과 공유 — 연출 중에만 바꿔 끼움
    Object.assign(this.worldMat.uniforms, { uBuildR: { value: 1e6 }, uBuildO: { value: new THREE.Vector3() }, uBuildDir: { value: new THREE.Vector2(0, -1) }, uBuildDev: { value: 1 } });
    this.worldBuildMat = mat(worldVert, worldFrag, { uniforms: this.worldMat.uniforms, defines: { BUILD: 1 } });
    this.worldBuildDevMat = mat(worldVert, worldFrag, { uniforms: this.worldMat.uniforms, defines: { BUILD: 1, DEV: 1 } });
    this.buildDevMeshes = [];
    const W0 = this.worldMat.uniforms, BU = { uBuildR: W0.uBuildR, uBuildO: W0.uBuildO, uBuildDir: W0.uBuildDir };   // 같은 균일 변수 객체를 공유
    // 생성 입자(방 표면에서 뽑은 점, 방마다 setBuildDevices 때 다시 뽑음)와 빈 공간 격자 판 — 연출 중에만 장면 패스 뒤에 따로 그림
    this.particleMat = mat(particleVert, particleFrag, { uniforms: { ...BU, uBand: { value: 3.0 }, uTime: { value: 0 }, uPx: { value: 1000 }, uSafe: { value: 0 } },
      transparent: true, depthWrite: false });
    this.particles = null;
    this.voidColor = new THREE.Color(0.5, 0.53, 0.57);   // 빈 공간(HDR 값, 노출·ACES 뒤 옅은 푸른 회색 — 흰 면과 구분되게 조금 어둡게)
    this.gridMesh = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2),
      mat(gridVert, gridFrag, { uniforms: { uVoid: { value: new THREE.Vector3(0.5, 0.53, 0.57) }, uCamPos: { value: new THREE.Vector3() },
        ...Object.fromEntries(Object.entries(this.worldMat.uniforms).filter(([k]) => /^(uL|uShadow|uSpotBias|uPcf|uTime)/.test(k))) } }));   // 감시 빛 균일 변수는 장면 재질과 같은 객체(11/30 격자 바닥의 빛 웅덩이)
    this.gridMesh.position.y = -0.005; this.gridMesh.frustumCulled = false;
    this.depthBuildMat = mat(depthBuildVert, depthBuildFrag, { uniforms: BU }); this.depthBuildMat.colorWrite = false;
    // 해킹 모드가 다 켜졌을 때의 장면 패스 (11/27 본인 측정: 해킹 모드에서 고정 카메라 쪽을 보면 평균 50.9 fps — 장면 5.95 ms)
    //  해킹 화면은 장면 밝기를 5 % 정도로만 써서(면 = 거의 검게) 조명·그림자·감시 빛 계산이 보이지 않음 → 재질 번호로 밝기만 정하는 싼 셰이더로 바꿔 그림
    //  (검은 물체·손 장치는 어둡게, 발광은 밝게 → 해킹 화면의 형태·손 실루엣은 그대로)
    this.hackSceneMat = mat(hackSceneVert, hackSceneFrag);
    this.normalBuildMat = mat(normalBuildVert, normalBuildFrag, { uniforms: BU });

    // 전체 화면 패스
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.fsQuad.frustumCulled = false;
    const fs = (frag, uniforms) => mat(fsVert, frag, { uniforms, depthTest: false, depthWrite: false });
    const rnd = seeded(7), kernel = [];
    for (let i = 0; i < 12; i++) {   // 반구(z > 0) 안 표본: 가운데에 더 몰리게 (i/12)² 비율로 길이를 줄인다
      const v = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 0.9 + 0.1).normalize();
      const s = i / 12; v.multiplyScalar(rnd() * (0.1 + 0.9 * s * s)); kernel.push(v);
    }
    this.ssaoMat = fs(ssaoFrag, { tDepth: { value: null }, tNormal: { value: null }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() },
      uKernel: { value: kernel }, uRadius: { value: CONFIG.ssao.radius }, uPower: { value: CONFIG.ssao.power } });
    this.blurMat = fs(blur4Frag, { tIn: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.volMat = fs(volumeFrag, { ...lightUniforms(), tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() }, uVolK: { value: CONFIG.volume.density }, uSteps: { value: CONFIG.volume.steps }, uSkip: { value: -1 }, uFloorClip: { value: 0 }, uJitter: { value: 1 }, uTime: { value: 0 } });
    this.lightU.push(this.volMat.uniforms);
    this.compMat = fs(compositeFrag, { tHDR: { value: null }, tVol: { value: null }, uVolTexel: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() },
      uCCTV: { value: 0 }, uAlarm: { value: 0 }, uNoiseT: { value: 0 }, uTimeScale: { value: 1 }, uExposure: { value: CONFIG.render.exposure },
      tHack: { value: null }, tCov: { value: null }, uHack: { value: 0 }, uBurst: { value: 0 }, uTime: { value: 0 },
      uDRed: { value: 0 }, uDTear: { value: 0 }, uDOff: { value: 0 }, uSafe: { value: 0 } });
    // 합성은 셰이더 두 개: 일반 화면용과 해킹 모드용(#define HACK). 한 셰이더 안 if로 나누면 ANGLE(D3D)이 텍스처 읽기가 든
    // 분기를 펼쳐 양쪽을 모두 실행해서, 일반 화면에서도 합성이 1.3 → 4.3 ms로 늘었음(11/26 실측). 균일 변수는 공유
    this.compHackMat = fs(compositeFrag, this.compMat.uniforms); this.compHackMat.defines = { HACK: 1 };
    // 발각 연출(신호 손상·전원 차단)도 같은 이유로 세 번째 판(#define DEATH) — 일반 화면은 이 코드 비용을 내지 않음
    this.compDeathMat = fs(compositeFrag, this.compMat.uniforms); this.compDeathMat.defines = { DEATH: 1 };
    // 생성 연출(일반 화면)용 네 번째 판(#define BUILDFX): '맵을 불러오는 중' 느낌의 가는 선 지직거림 — 평소 일반 화면은 이 코드 비용을 내지 않음
    this.compBuildMat = fs(compositeFrag, this.compMat.uniforms); this.compBuildMat.defines = { BUILDFX: 1 };
    Object.assign(this.compMat.uniforms, { uSmooth: { value: 0 }, uGlitch: { value: 0 } });
    // 해킹 모드: 벽 테두리(X-ray)와 대상 강조
    this.edgeMat = mat(edgeVert, edgeFrag, { ...ADD, uniforms: { tDepth: { value: null }, uRes: { value: new THREE.Vector2() }, uWidth: { value: CONFIG.hack.edgeWidth },
      uOrigin: { value: new THREE.Vector3() }, uWave: { value: 0 }, uNearFar: { value: new THREE.Vector2() } } });
    // 해킹 모드: 분석한 감시 카메라의 감시 범위 (지도에서 읽어 바닥 빗금·경계선, 벽 너머 포함) + 선(원뿔 모선·드론 경로) → covRT
    this.covMap = null;          // 감시 범위 지도 (buildCoverageMap에서 만듦)
    this.covMat = mat(covVert, covFrag, { ...MAXB, uniforms: { tCovMap: { value: null }, uMin: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2(1, 1) },
      tCovMap2: { value: null }, uCovMask: { value: new THREE.Vector3() }, uCovMask2: { value: new THREE.Vector3() }, uHatch: { value: CONFIG.hack.covHatch }, tDepth: { value: null }, uRes: { value: new THREE.Vector2() }, uNearFar: { value: new THREE.Vector2() },
      uMaxY: { value: 4.2 } } });
    this.lineMat = mat(coneLineVert, coneLineFrag, { ...MAXB });
    // 스캔한 단말기의 연결 경로 (바닥 띠, level/terminals.js가 메시를 만들고 이 재질을 씀)
    this.ribbonMat = mat(termPathVert, termPathFrag, { ...MAXB, uniforms: { tDepth: { value: null }, uRes: { value: new THREE.Vector2() }, uNearFar: { value: new THREE.Vector2() }, uTime: { value: 0 } } });
    this.hackLines = null;      // hack/coverage.js의 HackLines (main.js가 넣어 줌)
    this.hackTargets = []; this.staticMesh = null;
    this.screenW = this.screenH = 1;
    this.resize(1, 1);
  }

  /** w, h: 화면(캔버스) 크기. 3D는 scale 배, 사전 패스·SSAO는 그 half 배, 부피광은 volScale 배로 그린다 */
  resize(w = this.screenW, h = this.screenH) {
    this.screenW = w; this.screenH = h;
    const o = this.opts, sz = (f) => [Math.max(1, Math.round(w * f)), Math.max(1, Math.round(h * f))];
    [this.w, this.h] = sz(o.scale);
    [this.hw, this.hh] = sz(o.scale * o.half);
    [this.vw, this.vh] = sz(o.scale * o.volScale);
    for (const k of ['hdrRT', 'preRT', 'aoRT', 'ao2RT', 'volRT', 'hackRT', 'covRT']) this[k]?.dispose();
    this.hackRT = new THREE.WebGLRenderTarget(this.w, this.h);
    this.covRT = new THREE.WebGLRenderTarget(this.w, this.h);
    this.hdrRT = new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, samples: o.msaa });
    this.preRT = new THREE.WebGLRenderTarget(this.hw, this.hh);
    this.preRT.depthTexture = new THREE.DepthTexture(this.hw, this.hh, THREE.UnsignedIntType);
    this.preRT.depthTexture.minFilter = this.preRT.depthTexture.magFilter = THREE.NearestFilter;
    this.aoRT = new THREE.WebGLRenderTarget(this.hw, this.hh);
    this.ao2RT = new THREE.WebGLRenderTarget(this.hw, this.hh);
    this.volRT = new THREE.WebGLRenderTarget(this.vw, this.vh, { type: THREE.HalfFloatType });
  }

  /** lights: [{on, pos, dir, inner, outer, intensity}] (각도는 도). MAX_LIGHTS개를 넘으면 뒤는 무시 */
  setLights(lights) {
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const L = lights[i];
      this.lightOn[i] = !!(L && L.on);
      for (const u of this.lightU) u.uLInt.value[i] = this.lightOn[i] ? L.intensity : 0;
      if (!L) continue;
      const cam = this.lightCams[i];
      cam.fov = Math.min(170, L.outer * 2 + 6); cam.updateProjectionMatrix();   // 원뿔을 모두 담는 시야각 + 여유 6°
      cam.up.set(0, Math.abs(L.dir.y) > 0.99 ? 0 : 1, Math.abs(L.dir.y) > 0.99 ? 1 : 0);
      cam.position.copy(L.pos); cam.lookAt(L.pos.clone().add(L.dir)); cam.updateMatrixWorld();
      // 원뿔(꼭짓점 = 빛, 반각 θ = 바깥 각, 길이 R = 감시 거리)을 감싸는 가장 작은 구:
      //  θ ≤ 45°: 꼭짓점과 바닥 테두리를 지나는 구 — 축 위 t = R / (2cos θ), 반지름 t / θ > 45°: 바닥 원의 중심 R cos θ, 반지름 R sin θ
      { const th = THREE.MathUtils.degToRad(Math.min(89, L.outer)), R = L.range ?? 26, d = L.dir.clone().normalize();
        const t = th <= Math.PI / 4 ? R / (2 * Math.cos(th)) : R * Math.cos(th), rad = th <= Math.PI / 4 ? t : R * Math.sin(th);
        this.lightSph[i].center.copy(L.pos).addScaledVector(d, t); this.lightSph[i].radius = rad + 0.3; }   // 여유 0.3 m (부드러운 경계·법선 오프셋)
      for (const u of this.lightU) {
        u.uLPos.value[i].copy(L.pos); u.uLDir.value[i].copy(L.dir).normalize(); u.uLRange.value[i] = L.range ?? 26;
        u.uLCos.value[i].set(Math.cos(THREE.MathUtils.degToRad(L.inner)), Math.cos(THREE.MathUtils.degToRad(L.outer)));
        u.uLVP.value[i].multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      }
    }
  }

  /** 생성 연출에서 '장치'로 다룰 메시들 (감시 카메라·드론·레이저) */
  setBuildDevices(groups) {
    if (this.staticMesh) {   // 방이 바뀌었으면 입자도 새로 뽑음
      this.particles?.geometry.dispose();
      this.particles = new THREE.Points(sampleSurface(this.staticMesh.geometry), this.particleMat);
      this.particles.frustumCulled = false;
    }
    this.buildDevMeshes = [];
    for (const g of groups) g.traverse(o => { if (o.isMesh) this.buildDevMeshes.push(o); });
  }
  /** 해킹 모드에 그릴 것: 레벨 정적 메시(테두리)와 대상 목록 [{ group, sel, avail }] */
  setHackScene(staticMesh, targets, extra = []) {
    this.staticMesh = staticMesh;
    this.hackExtra = extra;      // 레벨 메시 말고도 테두리를 그릴 것 (닫힌 문 판 — 상자 경계가 있는 메시)
    for (const t of targets) if (!t.hackMat) t.hackMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: targetVert, fragmentShader: targetFrag, ...ADD,
      uniforms: { uSel: { value: 0 }, uAvail: { value: 1 } } });
    this.hackTargets = targets;
  }
  /** 테두리·대상을 hackRT에 그림 (깊이 검사 없음, 더하기) */
  renderHack(cam, view) {
    const r = this.r;
    r.setRenderTarget(this.hackRT); r.setClearColor(0x000000, 0); r.clear();
    const eu = this.edgeMat.uniforms;
    eu.tDepth.value = this.preRT.depthTexture; eu.uRes.value.set(this.w, this.h);
    eu.uOrigin.value.copy(view.origin); eu.uWave.value = view.wave; eu.uNearFar.value.set(cam.near, cam.far);
    const sm = this.staticMesh, keep = sm.material;
    // 방이 아직 안 생겼으면(빈 공간 튜토리얼·생성 연출) 방 테두리는 그리지 않음 (11/30: 빈 공간에서 해킹 모드를 켜면 아직 없는 주차장 벽이 보였음)
    if (!view.roomHidden) {
      sm.material = this.edgeMat; r.render(sm, cam); sm.material = keep;
      for (const m of this.hackExtra ?? []) if (m.visible && m.position.lengthSq() === 0) { const k = m.material; m.material = this.edgeMat; r.render(m, cam); m.material = k; }   // 닫혀 멈춘 문만(움직이면 구운 경계와 어긋남)
    }
    if (!view.noTargets) for (const t of this.hackTargets) {
      if (t.hackOnlySel && !t.sel) continue;   // 단말기: 테두리는 레벨 메시에 이미 있고, 고른 때만 밝게
      t.hackMat.uniforms.uSel.value = t.sel ? 1 : 0; t.hackMat.uniforms.uAvail.value = t.hackOnlySel ? 0 : t.avail;
      const swapped = [];
      t.group.traverse(o => { if (o.isMesh && o.visible) { swapped.push([o, o.material]); o.material = t.hackMat; } });
      r.render(t.group, cam);
      for (const [o, m] of swapped) o.material = m;
    }
    // 감시 범위·선: 분석한 것이 하나라도 있을 때만 (없으면 빈 covRT)
    r.setRenderTarget(this.covRT); r.clear();
    const cm = view.covMask || [], lines = this.hackLines?.count > 0;
    const paths = view.noTargets ? [] : this.hackTargets.filter(t => t.path && t.dev.analyzed);   // 스캔한 단말기의 연결 경로
    if ((cm.some(Boolean) && this.covMap) || lines || paths.length) {
      if (this.covMap && cm.some(Boolean)) {
        const cu = this.covMat.uniforms;
        cu.tCovMap.value = this.covMap.texture; cu.uCovMask.value.set(cm[0] ? 1 : 0, cm[1] ? 1 : 0, cm[2] ? 1 : 0);
        cu.tCovMap2.value = (this.covMap2 ?? this.covMap).texture; cu.uCovMask2.value.set(this.covMap2 && cm[3] ? 1 : 0, this.covMap2 && cm[4] ? 1 : 0, 0);
        cu.tDepth.value = this.preRT.depthTexture; cu.uRes.value.set(this.w, this.h); cu.uNearFar.value.set(cam.near, cam.far);
        r.render(this.covMesh ?? sm, cam);   // 위를 보는 면만 따로 뽑은 메시 (벽·천장 조각을 아예 그리지 않음)
      }
      if (lines) { this.lineMesh ??= new THREE.LineSegments(this.hackLines.geometry, this.lineMat); this.lineMesh.frustumCulled = false; r.render(this.lineMesh, cam); }
      if (paths.length) {
        const ru = this.ribbonMat.uniforms;
        ru.tDepth.value = this.preRT.depthTexture; ru.uRes.value.set(this.w, this.h); ru.uNearFar.value.set(cam.near, cam.far); ru.uTime.value = performance.now() / 1000;
        for (const t of paths) r.render(t.path, cam);
      }
    }
  }

  /**
   * 감시 범위 지도: 감시 카메라마다 '회전하는 동안 한 번이라도 보는 곳'을 위에서 본 텍스처에 담는다 (방이 바뀔 때 한 번)
   * cams: [{ slot(빛 번호), pos, baseDir, sweep(라디안, 좌우 진폭), inner, outer(도), range }]
   * 각도를 steps개로 나눠: 그 방향 그림자 맵(정적 레벨만) → 위에서 본 지도에 원뿔 × 그림자를 최댓값으로 누적
   */
  buildCoverageMap(staticMesh, cams, { texel = 0.05, maxY = 4.2 } = {}) {
    const r = this.r, geo = staticMesh.geometry;
    geo.computeBoundingBox();
    const bb = geo.boundingBox, min = new THREE.Vector2(bb.min.x, bb.min.z), size = new THREE.Vector2(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    const W = Math.min(1024, Math.ceil(size.x / texel)), H = Math.min(1024, Math.ceil(size.y / texel));
    // 지도 한 장 = RGB 세 채널 = 카메라 3대 (A = 그 자리 가장 높은 면 높이). 카메라 4대 이상이면 두 번째 지도(빛 번호 3·4)를 씀 (11/29)
    this.covMap?.dispose(); this.covMap2?.dispose(); this.covMap2 = null;
    const mkMap = () => { const t = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: true }); t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter; return t; };
    this.covMap = mkMap();
    if (cams.some(c => c.slot >= 3)) this.covMap2 = mkMap();
    const U = { uMin: { value: min }, uSize: { value: size }, uMaxY: { value: maxY } };   // maxY: 방 천장 높이 아래 면만 (천장 윗면 제외)
    this.covMat.uniforms.uMaxY.value = maxY;
    const depthM = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: covGenVert, fragmentShader: covGenDepthFrag, uniforms: U, colorWrite: false, side: THREE.DoubleSide });
    const genM = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: covGenVert, fragmentShader: covGenFrag, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendEquationAlpha: THREE.MaxEquation, transparent: true, depthWrite: false, depthFunc: THREE.EqualDepth,
      uniforms: { ...U, uChan: { value: new THREE.Vector4() }, uPos: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3() }, uCos: { value: new THREE.Vector2() },
        uRange: { value: 26 }, uVP: { value: new THREE.Matrix4() }, uShadow: { value: null }, uBias: { value: CONFIG.shadow.spotBias } } });
    const keep = staticMesh.material, keepClear = r.getClearAlpha(), dummy = new THREE.Camera(), keepCull = staticMesh.frustumCulled;
    staticMesh.frustumCulled = false;   // 지도 패스는 카메라 행렬을 쓰지 않으므로 절두체 컬링을 끔
    for (const map of [this.covMap, this.covMap2]) if (map) {
      r.setRenderTarget(map); r.setClearColor(0x000000, 0); r.clear();
      staticMesh.material = depthM; r.render(staticMesh, dummy);            // 1) 가장 높은 면의 깊이만 (지도마다)
    }
    const g = genM.uniforms, d = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
    for (const c of cams) {
      const lc = this.lightCams[c.slot], rt = this.shadowRTs[c.slot], steps = c.sweep > 0 ? 25 : 1, ch = c.slot % 3, map = c.slot >= 3 ? this.covMap2 : this.covMap;
      g.uChan.value.set(ch === 0 ? 1 : 0, ch === 1 ? 1 : 0, ch === 2 ? 1 : 0, 0);
      g.uCos.value.set(Math.cos(THREE.MathUtils.degToRad(c.inner)), Math.cos(THREE.MathUtils.degToRad(c.outer)));
      g.uRange.value = c.range ?? 26; g.uShadow.value = rt.depthTexture;
      for (let k = 0; k < steps; k++) {
        const a = steps === 1 ? 0 : c.sweep * (-1 + 2 * k / (steps - 1));
        d.copy(c.baseDir).applyAxisAngle(UPV, a);
        const pos = c.pos.clone().addScaledVector(d, 0.25);                  // 판정의 빛 위치와 같게 (렌즈 앞 0.25 m)
        lc.fov = Math.min(170, c.outer * 2 + 6); lc.updateProjectionMatrix();
        lc.up.set(0, Math.abs(d.y) > 0.99 ? 0 : 1, Math.abs(d.y) > 0.99 ? 1 : 0);
        lc.position.copy(pos); lc.lookAt(pos.clone().add(d)); lc.updateMatrixWorld();
        staticMesh.material = this.depthMat; r.setRenderTarget(rt); r.clear(); r.render(staticMesh, lc);   // 2) 이 방향 그림자 맵 (정적 레벨만)
        g.uPos.value.copy(pos); g.uDir.value.copy(d); g.uVP.value.multiplyMatrices(lc.projectionMatrix, lc.matrixWorldInverse);
        genM.uniformsNeedUpdate = true;                                       // 같은 재질을 연달아 그리므로 균일 변수를 매번 다시 올리게
        staticMesh.material = genM; r.setRenderTarget(map); r.render(staticMesh, dummy);                   // 3) 지도에 누적
      }
    }
    staticMesh.material = keep; r.setClearAlpha(keepClear); r.setRenderTarget(null);
    depthM.dispose(); genM.dispose();
    staticMesh.frustumCulled = keepCull;
    this.covMat.uniforms.uMin.value.copy(min); this.covMat.uniforms.uSize.value.copy(size);
    this.covMapInfo = { W, H, min, size };
    // 감시 범위 표시 패스용: 위를 보는 면(법선 y > 0.7)이면서 천장 아래인 삼각형만 뽑은 메시 (11/27 성능)
    //  전에는 방 메시 전체를 깊이 검사 없이 그리고 셰이더에서 버렸음 → 화면을 덮는 천장·벽 조각까지 모두 셰이더를 돌았음
    this.covMesh?.geometry.dispose();
    const P = geo.attributes.position.array, Nn = geo.attributes.normal.array, keepTri = [];
    for (let i = 0; i < P.length; i += 9) {
      const ny = (Nn[i + 1] + Nn[i + 4] + Nn[i + 7]) / 3, ymax = Math.max(P[i + 1], P[i + 4], P[i + 7]);
      if (ny > 0.7 && ymax <= maxY + 0.01) keepTri.push(i / 9);
    }
    const cg = new THREE.BufferGeometry(), cp = new Float32Array(keepTri.length * 9), cn = new Float32Array(keepTri.length * 9);
    keepTri.forEach((t, k) => { cp.set(P.subarray(t * 9, t * 9 + 9), k * 9); cn.set(Nn.subarray(t * 9, t * 9 + 9), k * 9); });
    cg.setAttribute('position', new THREE.BufferAttribute(cp, 3)); cg.setAttribute('normal', new THREE.BufferAttribute(cn, 3));
    this.covMesh = new THREE.Mesh(cg, this.covMat); this.covMesh.frustumCulled = false;
  }

  fs(mat, target) { this.fsQuad.material = mat; this.r.setRenderTarget(target); this.r.render(this.fsQuad, this.fsCam); }

  /** cam: 화면을 볼 카메라, view: { cctv, hatchOwn, alarm, timeScale } */
  /** 에어 샤워 연기 입자 (방마다, 없으면 null) */
  setSmoke(pts) { if (this.smoke) { this.smoke.geometry.dispose(); this.smoke.material.dispose(); } this.smoke = pts; }
  render(cam, view) {
    const r = this.r, sc = this.scene, t = this.timer;
    t.poll(performance.now());
    // 생성 연출: 방이 생기는 중이면 그림자·사전 패스도 생성 판으로 (그림자·AO가 면과 함께 자람)
    const B = view.build, building = !!B && (B.r < 1e5 || B.dev < 1), roomBuilding = !!B && B.r < 1e5;
    const hackFull = (view.hack || 0) >= 0.999 && !view.death && !building;   // 해킹 화면이 다 덮음: 일반 화면에만 보이는 계산은 건너뜀
    if (building) { const wu0 = this.worldMat.uniforms; wu0.uBuildR.value = B.r; wu0.uBuildO.value.copy(B.o); wu0.uBuildDir.value.copy(B.dir); wu0.uBuildDev.value = B.dev; }
    // 0) 빛 컬링: 감시 거리까지의 원뿔을 감싼 구가 화면 절두체 밖이면, 그 빛이 닿는 곳(= 원뿔 안)이 화면에 한 화소도 없음
    //  → 그림자 맵을 건너뛰고 화면 조명·부피광에서 세기 0 (렌더가 끝나면 되돌림). 판정은 CPU(stealth/detect.js)라 영향 없음
    const cull = this.opts.lightCull;   // 감시 카메라 시점에도 적용 (11/29 2차: 3스테이지 '시점 보기'는 6초 동안 플레이 화면이라 — 처음엔 메뉴 컷 2만 생각해 뺐음)
    if (cull) { this._vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this._frustum.setFromProjectionMatrix(this._vp); }
    const drawLight = this.lightOn.map((on, i) => on && (!cull || this._frustum.intersectsSphere(this.lightSph[i])));
    this.lightDrawn = drawLight.filter(Boolean).length;
    for (let i = 0; i < MAX_LIGHTS; i++) {
      this._keepInt[i] = this.worldMat.uniforms.uLInt.value[i];
      if (!drawLight[i]) for (const u of this.lightU) u.uLInt.value[i] = 0;
    }
    // 1) 그림자 맵: 빛 시점에서 깊이만 (꺼진 빛·화면에 안 닿는 빛은 건너뜀)
    sc.overrideMaterial = roomBuilding ? this.depthBuildMat : this.depthMat;
    t.begin('그림자');
    this.lightCams.forEach((lc, i) => { if (!drawLight[i]) return; r.setRenderTarget(this.shadowRTs[i]); r.clear(); r.render(sc, lc); });
    if (!hackFull) { r.setRenderTarget(this.keyRT); r.clear(); r.render(sc, this.keyCam); }   // 천장광 그림자는 장면 패스(일반 화면)에서만 씀
    t.end();
    this.worldMat.uniforms.uKeyVP.value.multiplyMatrices(this.keyCam.projectionMatrix, this.keyCam.matrixWorldInverse);

    // 2) 법선·깊이 사전 패스 (반해상도)
    sc.overrideMaterial = roomBuilding ? this.normalBuildMat : this.normalMat;
    t.begin('사전');
    // 1인칭 장치(HAND)는 빼고 그린다: 넣으면 SSAO가 장치를 바닥 가까이 있는 물체로 착각해 주변 바닥을 어둡게 만듦
    const hadHand = cam.layers.isEnabled(LAYER.HAND); cam.layers.disable(LAYER.HAND);
    r.setRenderTarget(this.preRT); r.setClearColor(0x8080ff, 1); r.clear(); r.render(sc, cam);
    if (hadHand) cam.layers.enable(LAYER.HAND);
    t.end();
    sc.overrideMaterial = null;
    const invProj = cam.projectionMatrixInverse;

    // 3) SSAO + 4×4 흐림 — 해킹 모드가 다 켜지면 면이 거의 검게 칠해져 AO가 안 보이므로 건너뜀 (11/27: 해킹 모드 프레임 예산 확보)
    const aoOn = this.opts.ao && (view.hack || 0) < 0.99;
    if (aoOn) {
      t.begin('SSAO');
      const su = this.ssaoMat.uniforms;
      su.tDepth.value = this.preRT.depthTexture; su.tNormal.value = this.preRT.texture;
      su.uProj.value.copy(cam.projectionMatrix); su.uInvProj.value.copy(invProj);
      this.fs(this.ssaoMat, this.aoRT);
      this.blurMat.uniforms.tIn.value = this.aoRT.texture; this.blurMat.uniforms.uTexel.value.set(1 / this.hw, 1 / this.hh);
      this.fs(this.blurMat, this.ao2RT);
      t.end();
    }

    // 4) 장면 (HDR, MSAA)
    const wu = this.worldMat.uniforms;
    const tNow = performance.now() / 1000;
    wu.uTime.value = tNow; this.volMat.uniforms.uTime.value = tNow;
    wu.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
    wu.uAO.value = this.ao2RT.texture; wu.uRes.value.set(this.w, this.h); wu.uAOOn.value = aoOn ? 1 : 0;
    wu.uHatchOwn.value = view.hatchOwn;
    t.begin('장면');
    const swapped = [];
    if (building) {   // 생성 연출: 방·장치 메시를 생성용 판으로 잠깐 바꿔 끼움
      if (B.r < 1e5 && this.staticMesh) { swapped.push([this.staticMesh, this.staticMesh.material]); this.staticMesh.material = this.worldBuildMat; }
      if (B.dev < 1) for (const m of this.buildDevMeshes) { swapped.push([m, m.material]); m.material = this.worldBuildDevMat; }
    }
    // 생성 연출 중 빈 공간은 검정이 아니라 옅은 회백색 + 바닥 격자 (11/27: 검은 공간 = '화면 꺼짐'처럼 읽힘, 흰 방과 밝기 차이로 눈부심)
    if (building) r.setClearColor(this.voidColor, 1); else r.setClearColor(0x000000, 1);
    r.setRenderTarget(this.hdrRT); r.clear();
    // 깊이 사전 패스 (11/29 성능): 생성 연출(면이 discard로 잘림)·해킹 화면(싼 셰이더)에서는 이득이 없어 건너뜀
    //  장면 재질은 깊이 검사 '≤'(three 기본)라 사전 패스와 같은 깊이의 맨 앞 면만 통과 → 뒤에 가려진 면은 조명 계산 전에 버려짐
    if (this.opts.zpre && !building && !hackFull) { sc.overrideMaterial = this.zPreMat; r.render(sc, cam); sc.overrideMaterial = null; }
    if (hackFull) sc.overrideMaterial = this.hackSceneMat;
    r.render(sc, cam);
    sc.overrideMaterial = null;
    for (const [m, keep] of swapped) m.material = keep;
    // 에어 샤워 연기 (11/29, render/smoke.js): 장면 패스 깊이로 가려지고, 사전 패스 깊이로 벽·바닥 근처에서 옅어짐. 해킹 화면이 다 덮였을 때는 안 그림
    if (view.smoke && this.smoke && !hackFull && !building) {
      const su = this.smoke.material.uniforms;
      su.uT.value = view.smoke.t; su.uEmitEnd.value = view.smoke.emitEnd;
      su.uPx.value = this.h / Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);   // 지름(px) = 반지름 / 거리 × 화면 높이 / tan(시야각/2)
      su.tDepth.value = this.preRT.depthTexture; su.uRes.value.set(this.w, this.h); su.uNear.value = cam.near; su.uFar.value = cam.far;
      r.render(this.smoke, cam);
    }
    if (building) {
      this.gridMesh.material.uniforms.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
      r.render(this.gridMesh, cam);                                   // 아직 안 생긴 바닥 자리에만 보임 (생긴 바닥이 깊이로 가림)
      if (roomBuilding && this.particles) {
        const pu = this.particleMat.uniforms;
        pu.uTime.value = tNow; pu.uSafe.value = this.safe ? 1 : 0; pu.uPx.value = this.h / Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * 0.5;
        r.render(this.particles, cam);
      }
    }
    r.setClearColor(0x000000, 1);
    t.end();

    // 5) 부피광 (반해상도)
    const vu = this.volMat.uniforms;
    if (this.opts.volume) {
      t.begin('부피광');
      vu.tDepth.value = this.preRT.depthTexture; vu.uInvProj.value.copy(invProj); vu.uCamWorld.value.copy(cam.matrixWorld);
      vu.uCamPos.value.setFromMatrixPosition(cam.matrixWorld); vu.uSteps.value = hackFull ? Math.min(8, this.opts.volSteps) : this.opts.volSteps;   // 해킹 화면에서는 흐린 번짐으로만 쓰므로 표본을 줄임
      vu.uSkip.value = view.hatchOwn >= 0 ? view.hatchOwn : -1; vu.uFloorClip.value = building ? 1 : 0;   // 바닥이 아직 없으면 y = 0에서 자름
      this.fs(this.volMat, this.volRT);
      t.end();
    } else { r.setRenderTarget(this.volRT); r.setClearColor(0x000000, 1); r.clear(); }

    // 5.5) 해킹 모드: 테두리·대상 (해킹 모드일 때만)
    const hack = view.hack || 0;
    if (hack > 0 && this.staticMesh) { t.begin('해킹'); this.renderHack(cam, { ...view, roomHidden: roomBuilding }); t.end(); }

    // 6) 합성 → 화면
    const cu = this.compMat.uniforms;
    cu.tHDR.value = this.hdrRT.texture; cu.tVol.value = this.volRT.texture; cu.uVolTexel.value.set(1 / this.vw, 1 / this.vh); cu.uRes.value.set(this.w, this.h);
    cu.uCCTV.value = view.cctv ? 1 : 0; cu.uAlarm.value = view.alarm; cu.uNoiseT.value = (performance.now() % 10000) * 0.001; cu.uTimeScale.value = view.timeScale;
    cu.tHack.value = this.hackRT.texture; cu.tCov.value = this.covRT.texture; cu.uHack.value = hack; cu.uBurst.value = this.safe ? 0 : view.burst || 0; cu.uSafe.value = this.safe ? 1 : 0; cu.uTime.value = tNow;   // 광과민성 보호: 전환 글리치 끔
    const dth = view.death;
    if (dth) { cu.uDRed.value = dth.red; cu.uDTear.value = dth.tear; cu.uDOff.value = dth.off; }
    t.begin('합성');
    cu.uSmooth.value = view.smoothHack ? 1 : 0; cu.uGlitch.value = view.glitch || 0;
    this.fs(hack > 0 ? this.compHackMat : dth ? this.compDeathMat : (view.glitch || 0) > 0 ? this.compBuildMat : this.compMat, null);
    t.end();
    for (let i = 0; i < MAX_LIGHTS; i++) for (const u of this.lightU) u.uLInt.value[i] = this._keepInt[i];   // 빛 컬링으로 0으로 둔 세기 되돌림
    // 7) 실험실 원리 표시 (11/30, lab/principles.js): 합성이 끝난 화면 위에 선(원뿔·광선·표본점)을 깊이 검사 없이 — 장면 패스와 그림자 맵에는 들어가지 않음
    if (this.overlay?.children.length) { r.setRenderTarget(null); r.render(this.overlay, cam); }
  }
  /** 감시 빛 그림자 맵 한 변 바꾸기 (실험실 조정 콘솔, 11/30): 렌더 타깃을 새로 만들고 균일 변수(텍스처·텍셀 크기)를 바꿔 끼움 */
  setShadowSize(size) {
    const r = this.r;
    this.shadowRTs.forEach((old, i) => {
      const rt = depthTarget(size); r.setRenderTarget(rt); r.clear();   // 한 번 지워 '비교용 깊이 텍스처'로 만들어 둠 (생성자와 같은 이유)
      this.shadowRTs[i] = rt;
      for (const u of this.lightU) u[`uShadow${i}`].value = rt.depthTexture;
      old.dispose();
    });
    for (const u of this.lightU) u.uShadowTexel.value = 1 / size;
    r.setRenderTarget(null); this.shadowSize = size;
  }
}
