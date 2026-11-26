// [MINE] 렌더링 파이프라인: 한 프레임 = 그림자 맵(빛마다) → 법선·깊이 사전 패스 → SSAO → 장면 → 부피광 → 합성
// 반해상도 패스: 사전 패스·SSAO·부피광 (MX550 예산 때문에). 장면 패스만 원래 해상도 + MSAA 4×.
import * as THREE from 'three';
import * as S from './shaders.js';
import { GpuTimer } from './gpuTimer.js';

export const LAYER = { WORLD: 0, BODY: 1, HAND: 2 };   // BODY = 플레이어 몸(카메라 화면·그림자에만), HAND = 1인칭 해킹 장치

function depthTarget(size) {
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
  rt.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
  rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter;
  return rt;
}

export class Pipeline {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = scene;
    this.gl = renderer.getContext();
    this.timer = new GpuTimer(this.gl);
    this.opts = { ao: true, volume: true, volSteps: 32, shadowSize: 1024, half: 0.5 };

    // 빛 3개(CAM-01, CAM-02, 드론)의 그림자 맵과 그 시점 카메라
    this.lightCams = [0, 1, 2].map(() => { const c = new THREE.PerspectiveCamera(45, 1, 0.35, 26); c.layers.enable(LAYER.BODY); return c; });
    this.shadowRTs = [0, 1, 2].map(() => depthTarget(this.opts.shadowSize));
    // 천장 확산광(방 전체를 덮는 정사영)
    this.keyDir = new THREE.Vector3(-0.35, 1.0, 0.45).normalize();
    this.keyCam = new THREE.OrthographicCamera(-13, 13, 13, -13, 0.5, 40);
    this.keyCam.layers.enable(LAYER.BODY);
    this.keyCam.position.copy(this.keyDir).multiplyScalar(18); this.keyCam.lookAt(0, 0, 0); this.keyCam.updateMatrixWorld();
    this.keyRT = depthTarget(2048);

    this.depthMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.depthVert, fragmentShader: S.depthFrag });
    this.depthMat.colorWrite = false;
    this.normalMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.normalVert, fragmentShader: S.normalFrag });

    const lightUniforms = () => ({
      uLPos: { value: [0, 1, 2].map(() => new THREE.Vector3()) }, uLDir: { value: [0, 1, 2].map(() => new THREE.Vector3(0, -1, 0)) },
      uLCos: { value: [0, 1, 2].map(() => new THREE.Vector2(1, 1)) }, uLInt: { value: [0, 0, 0] },
      uLVP: { value: [0, 1, 2].map(() => new THREE.Matrix4()) },
      uShadow0: { value: this.shadowRTs[0].depthTexture }, uShadow1: { value: this.shadowRTs[1].depthTexture }, uShadow2: { value: this.shadowRTs[2].depthTexture },
      uShadowTexel: { value: 1 / this.opts.shadowSize },
    });
    // 장면 재질 (모든 메시가 이 하나를 공유)
    this.worldMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: S.worldVert, fragmentShader: S.worldFrag,
      uniforms: { ...lightUniforms(), uCamPos: { value: new THREE.Vector3() }, uAO: { value: null }, uRes: { value: new THREE.Vector2() },
        uKeyDir: { value: this.keyDir }, uKeyVP: { value: new THREE.Matrix4() }, uKeyShadow: { value: this.keyRT.depthTexture }, uKeyTexel: { value: 1 / 2048 },
        uHatchOwn: { value: -2 }, uAOOn: { value: 1 } },
    });
    this.lightU = [this.worldMat.uniforms];

    // 전체 화면 패스
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.fsQuad.frustumCulled = false;
    const fs = (frag, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.fsVert, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    const kernel = [];
    for (let i = 0; i < 12; i++) {   // 반구 안 표본: 가운데에 더 몰리게 (i/12)² 비율로 길이를 줄인다
      const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 0.9 + 0.1).normalize();
      const s = i / 12; v.multiplyScalar(Math.random() * (0.1 + 0.9 * s * s)); kernel.push(v);
    }
    this.ssaoMat = fs(S.ssaoFrag, { tDepth: { value: null }, tNormal: { value: null }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uKernel: { value: kernel }, uRadius: { value: 0.7 } });
    this.blurMat = fs(S.blur4Frag, { tIn: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.volMat = fs(S.volumeFrag, { ...lightUniforms(), tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() }, uVolK: { value: 0.9 / 95 }, uSteps: { value: 32 }, uSkip: { value: -1 } });
    this.lightU.push(this.volMat.uniforms);
    this.compMat = fs(S.compositeFrag, { tHDR: { value: null }, tVol: { value: null }, uVolTexel: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() },
      uCCTV: { value: 0 }, uAlarm: { value: 0 }, uNoiseT: { value: 0 }, uTimeScale: { value: 1 } });
    this.resize(1, 1);
  }

  resize(w, h) {
    this.w = w; this.h = h;
    const hw = Math.max(1, Math.round(w * this.opts.half)), hh = Math.max(1, Math.round(h * this.opts.half));
    this.hw = hw; this.hh = hh;
    for (const k of ['hdrRT', 'preRT', 'aoRT', 'ao2RT', 'volRT']) this[k]?.dispose();
    this.hdrRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.preRT = new THREE.WebGLRenderTarget(hw, hh);
    this.preRT.depthTexture = new THREE.DepthTexture(hw, hh, THREE.UnsignedIntType);
    this.preRT.depthTexture.minFilter = this.preRT.depthTexture.magFilter = THREE.NearestFilter;
    this.aoRT = new THREE.WebGLRenderTarget(hw, hh);
    this.ao2RT = new THREE.WebGLRenderTarget(hw, hh);
    this.volRT = new THREE.WebGLRenderTarget(hw, hh, { type: THREE.HalfFloatType });
  }

  /** lights: [{on, pos, dir, inner, outer, intensity}] ×3 (각도는 도) */
  setLights(lights) {
    lights.forEach((L, i) => {
      const cam = this.lightCams[i];
      cam.fov = Math.min(170, L.outer * 2 + 6); cam.updateProjectionMatrix();
      cam.position.copy(L.pos); cam.lookAt(L.pos.clone().add(L.dir));
      const up = Math.abs(L.dir.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
      cam.up.copy(up); cam.lookAt(L.pos.clone().add(L.dir)); cam.updateMatrixWorld();
      for (const u of this.lightU) {
        u.uLPos.value[i].copy(L.pos); u.uLDir.value[i].copy(L.dir).normalize();
        u.uLCos.value[i].set(Math.cos(THREE.MathUtils.degToRad(L.inner)), Math.cos(THREE.MathUtils.degToRad(L.outer)));
        u.uLInt.value[i] = L.on ? L.intensity : 0;
        u.uLVP.value[i].multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      }
      this._lightOn = this._lightOn || []; this._lightOn[i] = L.on;
    });
  }

  fs(mat, target) { this.fsQuad.material = mat; this.r.setRenderTarget(target); this.r.render(this.fsQuad, this.fsCam); }

  /** cam: 화면을 볼 카메라, view: { cctv: bool, hatchOwn, alarm, timeScale } */
  render(cam, view) {
    const r = this.r, sc = this.scene, t = this.timer;
    t.poll(performance.now());
    // 1) 그림자 맵: 빛 시점에서 깊이만
    sc.overrideMaterial = this.depthMat;
    t.begin('그림자');
    this.lightCams.forEach((lc, i) => { if (!this._lightOn?.[i]) return; r.setRenderTarget(this.shadowRTs[i]); r.clear(); r.render(sc, lc); });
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
      this.ssaoMat.uniforms.tDepth.value = this.preRT.depthTexture; this.ssaoMat.uniforms.tNormal.value = this.preRT.texture;
      this.ssaoMat.uniforms.uProj.value.copy(cam.projectionMatrix); this.ssaoMat.uniforms.uInvProj.value.copy(invProj);
      this.fs(this.ssaoMat, this.aoRT);
      this.blurMat.uniforms.tIn.value = this.aoRT.texture; this.blurMat.uniforms.uTexel.value.set(1 / this.hw, 1 / this.hh);
      this.fs(this.blurMat, this.ao2RT);
      t.end();
    }

    // 4) 장면 (HDR, MSAA)
    const wu = this.worldMat.uniforms;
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
      vu.uCamPos.value.setFromMatrixPosition(cam.matrixWorld); vu.uSteps.value = this.opts.volSteps; vu.uSkip.value = view.hatchOwn >= 0 ? view.hatchOwn : -1;
      this.fs(this.volMat, this.volRT);
      t.end();
    } else { r.setRenderTarget(this.volRT); r.setClearColor(0x000000, 1); r.clear(); }

    // 6) 합성 → 화면
    const cu = this.compMat.uniforms;
    cu.tHDR.value = this.hdrRT.texture; cu.tVol.value = this.volRT.texture; cu.uVolTexel.value.set(1 / this.hw, 1 / this.hh); cu.uRes.value.set(this.w, this.h);
    cu.uCCTV.value = view.cctv ? 1 : 0; cu.uAlarm.value = view.alarm; cu.uNoiseT.value = (performance.now() % 10000) * 0.001; cu.uTimeScale.value = view.timeScale;
    t.begin('합성');
    this.fs(this.compMat, null);
    t.end();
  }
}
