// [MINE] 렌더링 파이프라인. 한 프레임 = 그림자 맵(빛마다) → 법선·깊이 사전 패스 → SSAO → 장면 → 부피광 → 합성.
// 반해상도 패스: 사전 패스·SSAO·부피광 (MX550 예산 때문에). 장면 패스만 원래 해상도 + MSAA.
// three.js가 해 주는 것: 메시 그리기 호출, 행렬 계산, 렌더 타깃(FBO) 생성. 조명·그림자 비교·AO·부피광·톤 매핑은 셰이더에서 직접.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GpuTimer } from '../debug/gpuTimer.js';
import { worldVert, worldFrag } from './shaders/world.js';
import { depthVert, depthFrag, normalVert, normalFrag } from './shaders/prepass.js';
import { fsVert } from './shaders/fullscreen.js';
import { ssaoFrag, blur4Frag } from './shaders/ssao.js';
import { volumeFrag } from './shaders/volume.js';
import { compositeFrag } from './shaders/composite.js';
import { edgeVert, edgeFrag, targetVert, targetFrag, covVert, covFrag, coneLineVert, coneLineFrag } from './shaders/hack.js';

// 레이어: WORLD = 모든 카메라, BODY = 플레이어 몸(감시 카메라 화면·그림자에만), HAND = 1인칭 장치(1인칭 화면에만)
export const LAYER = { WORLD: 0, BODY: 1, HAND: 2 };
// 감시 범위 표시: 바닥이 겹쳐 그려져도 밝기가 더해지지 않게 최댓값 혼합
const MAXB = { blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendEquationAlpha: THREE.MaxEquation, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide };
const ADD = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  depthTest: false, depthWrite: false, transparent: true };   // 해킹 모드 패스: 깊이 검사 없이 더하기
export const MAX_LIGHTS = 3;   // 셰이더 배열 크기(NL)와 같아야 함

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
      scale: CONFIG.render.scale, msaa: CONFIG.render.msaa, volScale: CONFIG.volume.scale };
    const S = CONFIG.shadow;

    // 감시 빛의 그림자 맵과 그 시점 카메라 (원근 투영)
    this.lightCams = Array.from({ length: MAX_LIGHTS }, () => { const c = new THREE.PerspectiveCamera(45, 1, S.spotNear, S.spotFar); c.layers.enable(LAYER.BODY); return c; });
    this.shadowRTs = Array.from({ length: MAX_LIGHTS }, () => depthTarget(S.spotSize));
    this.lightOn = new Array(MAX_LIGHTS).fill(false);
    // 천장 확산광: 방 전체를 덮는 정사영 그림자 맵
    this.keyDir = new THREE.Vector3(-0.35, 1.0, 0.45).normalize();
    this.keyCam = new THREE.OrthographicCamera(-13, 13, 13, -13, 0.5, 40);
    this.keyCam.layers.enable(LAYER.BODY);
    this.keyCam.position.copy(this.keyDir).multiplyScalar(18); this.keyCam.lookAt(0, 0, 0); this.keyCam.updateMatrixWorld();
    this.keyRT = depthTarget(S.keySize);

    const mat = (v, f, extra = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: v, fragmentShader: f, ...extra });
    this.depthMat = mat(depthVert, depthFrag); this.depthMat.colorWrite = false;
    this.normalMat = mat(normalVert, normalFrag);

    const lightUniforms = () => ({
      uLPos: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3()) },
      uLDir: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3(0, -1, 0)) },
      uLCos: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector2(1, 1)) },
      uLInt: { value: new Array(MAX_LIGHTS).fill(0) },
      uLVP: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Matrix4()) },
      uShadow0: { value: this.shadowRTs[0].depthTexture }, uShadow1: { value: this.shadowRTs[1].depthTexture }, uShadow2: { value: this.shadowRTs[2].depthTexture },
      uShadowTexel: { value: 1 / S.spotSize }, uSpotBias: { value: S.spotBias }, uLRange: { value: new Array(MAX_LIGHTS).fill(26) },
    });
    // 장면 재질 (모든 메시가 이 하나를 공유, 재질 차이는 정점 속성 aMat)
    this.worldMat = mat(worldVert, worldFrag, {
      uniforms: { ...lightUniforms(), uCamPos: { value: new THREE.Vector3() }, uAO: { value: null }, uRes: { value: new THREE.Vector2() },
        uKeyDir: { value: this.keyDir }, uKeyVP: { value: new THREE.Matrix4() }, uKeyShadow: { value: this.keyRT.depthTexture }, uKeyTexel: { value: 1 / S.keySize },
        uHatchOwn: { value: -2 }, uAOOn: { value: 1 }, uNormalOffset: { value: S.normalOffset }, uTime: { value: 0 } },
    });
    this.lightU = [this.worldMat.uniforms];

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
      uCamPos: { value: new THREE.Vector3() }, uVolK: { value: CONFIG.volume.density }, uSteps: { value: CONFIG.volume.steps }, uSkip: { value: -1 }, uTime: { value: 0 } });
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
    // 해킹 모드: 벽 테두리(X-ray)와 대상 강조
    this.edgeMat = mat(edgeVert, edgeFrag, { ...ADD, uniforms: { tDepth: { value: null }, uRes: { value: new THREE.Vector2() }, uWidth: { value: CONFIG.hack.edgeWidth },
      uOrigin: { value: new THREE.Vector3() }, uWave: { value: 0 }, uNearFar: { value: new THREE.Vector2() } } });
    // 해킹 모드: 분석한 장치의 감시 범위 (바닥 빗금·윤곽, 벽 너머 포함) + 원뿔 윤곽선 → covRT
    this.covMat = mat(covVert, covFrag, { ...MAXB, uniforms: { ...lightUniforms(), uCovMask: { value: [0, 0, 0] }, uHatch: { value: CONFIG.hack.covHatch },
      tDepth: { value: null }, uRes: { value: new THREE.Vector2() }, uNearFar: { value: new THREE.Vector2() }, uTime: { value: 0 } } });
    this.lightU.push(this.covMat.uniforms);
    this.coneMat = mat(coneLineVert, coneLineFrag, { ...MAXB });
    this.coneLines = null;      // hack/coverage.js의 ConeLines (main.js가 넣어 줌)
    this.covOn = false;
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
      for (const u of this.lightU) {
        u.uLPos.value[i].copy(L.pos); u.uLDir.value[i].copy(L.dir).normalize(); u.uLRange.value[i] = L.range ?? 26;
        u.uLCos.value[i].set(Math.cos(THREE.MathUtils.degToRad(L.inner)), Math.cos(THREE.MathUtils.degToRad(L.outer)));
        u.uLVP.value[i].multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      }
    }
  }

  /** 해킹 모드에 그릴 것: 레벨 정적 메시(테두리)와 대상 목록 [{ group, sel, avail }] */
  setHackScene(staticMesh, targets) {
    this.staticMesh = staticMesh;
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
    const sm = this.staticMesh, keep = sm.material; sm.material = this.edgeMat;
    r.render(sm, cam); sm.material = keep;
    for (const t of this.hackTargets) {
      t.hackMat.uniforms.uSel.value = t.sel ? 1 : 0; t.hackMat.uniforms.uAvail.value = t.avail;
      const swapped = [];
      t.group.traverse(o => { if (o.isMesh && o.visible) { swapped.push([o, o.material]); o.material = t.hackMat; } });
      r.render(t.group, cam);
      for (const [o, m] of swapped) o.material = m;
    }
    // 감시 범위: 분석한 장치가 하나라도 있을 때만 (없으면 빈 covRT)
    r.setRenderTarget(this.covRT); r.clear();
    const mask = view.covMask || [];
    this.covOn = mask.some(Boolean);
    if (this.covOn) {
      const cu = this.covMat.uniforms;
      for (let i = 0; i < MAX_LIGHTS; i++) cu.uCovMask.value[i] = mask[i] ? 1 : 0;
      cu.tDepth.value = this.preRT.depthTexture; cu.uRes.value.set(this.w, this.h); cu.uNearFar.value.set(cam.near, cam.far);
      sm.material = this.covMat; r.render(sm, cam); sm.material = keep;
      if (this.coneLines?.count) { this.coneMesh ??= new THREE.LineSegments(this.coneLines.geometry, this.coneMat); this.coneMesh.frustumCulled = false; r.render(this.coneMesh, cam); }
    }
  }

  fs(mat, target) { this.fsQuad.material = mat; this.r.setRenderTarget(target); this.r.render(this.fsQuad, this.fsCam); }

  /** cam: 화면을 볼 카메라, view: { cctv, hatchOwn, alarm, timeScale } */
  render(cam, view) {
    const r = this.r, sc = this.scene, t = this.timer;
    t.poll(performance.now());
    // 1) 그림자 맵: 빛 시점에서 깊이만 (꺼진 빛은 건너뜀)
    sc.overrideMaterial = this.depthMat;
    t.begin('그림자');
    this.lightCams.forEach((lc, i) => { if (!this.lightOn[i]) return; r.setRenderTarget(this.shadowRTs[i]); r.clear(); r.render(sc, lc); });
    r.setRenderTarget(this.keyRT); r.clear(); r.render(sc, this.keyCam);
    t.end();
    this.worldMat.uniforms.uKeyVP.value.multiplyMatrices(this.keyCam.projectionMatrix, this.keyCam.matrixWorldInverse);

    // 2) 법선·깊이 사전 패스 (반해상도)
    sc.overrideMaterial = this.normalMat;
    t.begin('사전');
    // 1인칭 장치(HAND)는 빼고 그린다: 넣으면 SSAO가 장치를 바닥 가까이 있는 물체로 착각해 주변 바닥을 어둡게 만듦
    const hadHand = cam.layers.isEnabled(LAYER.HAND); cam.layers.disable(LAYER.HAND);
    r.setRenderTarget(this.preRT); r.setClearColor(0x8080ff, 1); r.clear(); r.render(sc, cam);
    if (hadHand) cam.layers.enable(LAYER.HAND);
    t.end();
    sc.overrideMaterial = null;
    const invProj = cam.projectionMatrixInverse;

    // 3) SSAO + 4×4 흐림
    if (this.opts.ao) {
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
    wu.uAO.value = this.ao2RT.texture; wu.uRes.value.set(this.w, this.h); wu.uAOOn.value = this.opts.ao ? 1 : 0;
    wu.uHatchOwn.value = view.hatchOwn;
    t.begin('장면');
    r.setRenderTarget(this.hdrRT); r.setClearColor(0x000000, 1); r.clear(); r.render(sc, cam);
    t.end();

    // 5) 부피광 (반해상도)
    const vu = this.volMat.uniforms;
    if (this.opts.volume) {
      t.begin('부피광');
      vu.tDepth.value = this.preRT.depthTexture; vu.uInvProj.value.copy(invProj); vu.uCamWorld.value.copy(cam.matrixWorld);
      vu.uCamPos.value.setFromMatrixPosition(cam.matrixWorld); vu.uSteps.value = this.opts.volSteps;
      vu.uSkip.value = view.hatchOwn >= 0 ? view.hatchOwn : -1;
      this.fs(this.volMat, this.volRT);
      t.end();
    } else { r.setRenderTarget(this.volRT); r.setClearColor(0x000000, 1); r.clear(); }

    // 5.5) 해킹 모드: 테두리·대상 (해킹 모드일 때만)
    const hack = view.hack || 0;
    if (hack > 0 && this.staticMesh) { t.begin('해킹'); this.renderHack(cam, view); t.end(); }

    // 6) 합성 → 화면
    const cu = this.compMat.uniforms;
    cu.tHDR.value = this.hdrRT.texture; cu.tVol.value = this.volRT.texture; cu.uVolTexel.value.set(1 / this.vw, 1 / this.vh); cu.uRes.value.set(this.w, this.h);
    cu.uCCTV.value = view.cctv ? 1 : 0; cu.uAlarm.value = view.alarm; cu.uNoiseT.value = (performance.now() % 10000) * 0.001; cu.uTimeScale.value = view.timeScale;
    cu.tHack.value = this.hackRT.texture; cu.tCov.value = this.covRT.texture; cu.uHack.value = hack; cu.uBurst.value = this.safe ? 0 : view.burst || 0; cu.uSafe.value = this.safe ? 1 : 0; cu.uTime.value = tNow;   // 광과민성 보호: 전환 글리치 끔
    const dth = view.death;
    if (dth) { cu.uDRed.value = dth.red; cu.uDTear.value = dth.tear; cu.uDOff.value = dth.off; }
    t.begin('합성');
    this.fs(hack > 0 ? this.compHackMat : dth ? this.compDeathMat : this.compMat, null);
    t.end();
  }
}
