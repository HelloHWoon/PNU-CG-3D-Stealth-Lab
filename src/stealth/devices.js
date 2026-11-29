// [MINE] 감시 장치: 감시 카메라(CCTV)와 순찰 드론. 움직임은 모두 '세상 시간'으로 계산한다.
//  · 카메라: 기본 방향을 y축 둘레로 좌우 회전(사인), 빛 = 감시 범위. kind 'view'는 빛 없이 보기만.
//  · 드론: 경유점을 이은 닫힌 경로를 일정 속도로 돌고, 진행 방향을 부드럽게 돌림. 앞 아래를 비추는 탐조등 = 감시 범위.
//  · 구역(zone, 11/29 3스테이지): 장치마다 def.zone이 있으면 지금 구역(this.zone)의 장치만 빛·해킹 대상이 됨 — 에어 샤워에서 구역을 바꿈
//    (한 번에 그리는 빛은 셰이더 배열 크기 5개 안. 다른 구역 장치는 몸체만 남고 빛·판정에서 빠짐 — 돌아갈 수 없는 구역이라 화면 = 판정 유지)
//  · 시점 보기(해킹, 11/29): c.manual = { yaw, pitch }이면 회전 대신 그 방향(플레이어가 마우스로 돌림) — 감시 원뿔도 같이 돎
// 수업 연결: W08 회전(축–각), 보간, 계층 변환(몸체 → 렌즈).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MAT } from '../render/mat.js';
import { LAYER } from '../render/pipeline.js';

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();

export class Devices {
  /** room: buildRoom() 결과, mk(geometry, mat, layer) → Mesh */
  constructor(scene, room, mk) {
    this.cams = room.cameras.map((def, i) => {
      const g = new THREE.Group();
      const body = mk(new RoundedBoxGeometry(0.3, 0.24, 0.42, 2, 0.04), MAT.BLACK);
      const lens = mk(new THREE.BoxGeometry(0.12, 0.09, 0.02), def.kind === 'spot' ? MAT.RED_GLOW : MAT.CYAN);
      lens.position.z = 0.22;                       // Object3D.lookAt은 +z를 목표로 돌리므로 렌즈를 +z 쪽에
      g.add(body, lens); g.position.copy(def.pos); scene.add(g);
      body.userData.hack = { type: 'cam', idx: i };
      const baseDir = def.aim.clone().sub(def.pos).normalize();
      const view = new THREE.PerspectiveCamera(74, 1, 0.1, 50);   // 이 카메라로 본 화면 (해킹 화면)
      view.layers.enable(LAYER.BODY);
      return { def, g, body, lens, baseDir, dir: baseDir.clone(), view, offUntil: -1 };
    });
    this.spotCams = this.cams.filter(c => c.def.kind === 'spot');

    this.drones = room.drones.map(def => {
      const g = new THREE.Group();
      const big = mk(new THREE.OctahedronGeometry(0.42, 0), MAT.CRYSTAL); big.scale.set(1, 1.35, 1);
      const small = mk(new THREE.OctahedronGeometry(0.2, 0), MAT.CRYSTAL); small.position.set(0.32, 0.28, -0.1); small.rotation.set(0.5, 0.3, 0.2);
      const eye = mk(new THREE.BoxGeometry(0.1, 0.06, 0.02), MAT.RED_GLOW); eye.position.set(0, -0.12, 0.36);
      g.add(big, small, eye); scene.add(g);
      const P = def.path, len = P.map((p, i) => p.distanceTo(P[(i + 1) % P.length]));
      return { def, g, len, total: len.reduce((a, b) => a + b, 0), s: 0, pos: new THREE.Vector3(), heading: new THREE.Vector3(1, 0, 0), dir: new THREE.Vector3(0, -1, 0),
        offUntil: -1, drop: 0, vy: 0, eye };
    });
    this.reset();
  }

  /** 방을 바꿀 때: 장면에서 빼고 지오메트리 해제 (재질은 장면 공유 재질이라 그대로) */
  dispose(scene) {
    for (const o of [...this.cams.map(c => c.g), ...this.drones.map(d => d.g)]) {
      scene.remove(o); o.traverse(m => m.geometry?.dispose());
    }
  }

  /** 이 장치가 지금 구역에 있는가 (구역 없는 방이면 항상) */
  inZone(dev) { return !this.zone || !dev.def.zone || dev.def.zone === this.zone; }
  /** 지금 구역의 빛을 내는 감시 카메라 (감시 범위 지도·빛 목록과 같은 순서) */
  activeSpotCams() { return this.spotCams.filter(c => this.inZone(c)); }

  reset() {
    this.cams.forEach(c => { c.offUntil = -1; c.manual = null; });
    this.drones.forEach(d => { d.s = d.total * (d.def.startAt || 0); d.offUntil = -1; d.drop = 0; d.vy = 0; });
  }

  /** 해킹 대상 목록 (빛을 내는 감시 카메라 + 드론) — 지금 구역 것만. 대상 객체는 한 번 만들고 계속 같은 것을 씀 */
  targets() { const T = this.allTargets(); return this.zone ? T.filter(t => this.inZone(t.dev)) : T; }
  allTargets() {
    if (this._targets) return this._targets;
    const T = [];
    for (const c of this.spotCams) T.push({ id: c.def.name, name: c.def.name, kind: 'cctv', label: '감시 카메라', group: c.g, dev: c, radius: 0.26, center: () => c.def.pos });
    for (const d of this.drones) T.push({ id: d.def.name, name: d.def.name, kind: 'drone', label: '순찰 드론', group: d.g, dev: d, radius: 0.55, center: () => d.g.position });
    return (this._targets = T);
  }
  /** 회전 카메라의 지금 좌우 각 (rad) */
  sweepAngle(c, worldTime) { return c.def.sweep ? c.def.sweep * Math.sin(worldTime * 2 * Math.PI / c.def.period) : 0; }
  droneOn(d, worldTime) { return worldTime >= d.offUntil && d.drop === 0; }

  isOn(cam, worldTime) { return cam.def.kind !== 'spot' || worldTime >= cam.offUntil; }

  /** 닫힌 꺾은선 경로에서 호 길이 s 위치 (시제품 그대로: 꺾인 선. Catmull-Rom은 다음 단계) */
  pathPoint(d, s) {
    const P = d.def.path; s = ((s % d.total) + d.total) % d.total;
    for (let i = 0; i < P.length; i++) { if (s <= d.len[i]) return P[i].clone().lerp(P[(i + 1) % P.length], s / d.len[i]); s -= d.len[i]; }
    return P[0].clone();
  }

  update(worldTime, worldDt) {
    for (const c of this.cams) {
      if (c.manual) {   // 시점 보기 중: 플레이어가 돌린 방향 (좌우 = 위 축 둘레, 위아래 = 수평 오른쪽 축 둘레)
        c.dir.copy(c.baseDir).applyAxisAngle(UP, c.manual.yaw);
        tmp.crossVectors(c.dir, UP).normalize(); c.dir.applyAxisAngle(tmp, c.manual.pitch);
      } else if (c.def.sweep) c.dir.copy(c.baseDir).applyAxisAngle(UP, this.sweepAngle(c, worldTime));
      c.g.lookAt(tmp.copy(c.def.pos).add(c.dir));
      c.lens.visible = this.isOn(c, worldTime);
      if (c.def.tutOnly) c.g.visible = this.zone === c.def.zone && !!this.tutCam;   // 튜토리얼 시범 카메라: 튜토리얼 중 나타난 뒤에만 (main.js가 tutCam)
      c.view.position.copy(c.def.pos).addScaledVector(c.dir, 0.3);
      c.view.lookAt(tmp.copy(c.view.position).add(c.dir));
    }
    for (const d of this.drones) {
      // 꺼짐: 탐조등이 꺼지고 바닥으로 떨어짐(중력) → 다시 켜지면 원래 높이로 떠오른 뒤 순찰 재개
      const off = worldTime < d.offUntil, floorDrop = d.def.y - 0.45;
      d.eye.visible = !off && d.drop === 0;
      if (off) { d.vy -= 9.8 * worldDt; d.drop = Math.min(floorDrop, d.drop - d.vy * worldDt); if (d.drop >= floorDrop) d.vy = 0; }
      else if (d.drop > 0) { d.vy = 0; d.drop = Math.max(0, d.drop - 1.6 * worldDt); }
      if (off || d.drop > 0) {
        d.g.position.set(d.pos.x, d.pos.y - d.drop, d.pos.z);
        d.g.rotation.z = Math.min(1, d.drop / floorDrop) * 0.9;   // 떨어지며 기울어짐
        continue;
      }
      d.g.rotation.z = 0;
      d.s += d.def.speed * worldDt;
      d.pos.copy(this.pathPoint(d, d.s)); d.pos.y += Math.sin(worldTime * 1.7) * 0.08;      // 살짝 위아래로 떠 있음
      const ahead = this.pathPoint(d, d.s + 0.8).sub(this.pathPoint(d, d.s)); ahead.y = 0; ahead.normalize();
      d.heading.lerp(ahead, Math.min(1, worldDt * 3)).normalize();                           // 진행 방향을 부드럽게
      const p = d.def.pitch;
      d.dir.set(d.heading.x * Math.cos(p), Math.sin(p), d.heading.z * Math.cos(p)).normalize();
      d.g.position.copy(d.pos); d.g.lookAt(tmp.copy(d.pos).add(d.heading)); d.g.rotateY(worldTime * 0.6);
    }
  }

  /** 감시 빛 목록: [감시 카메라..., 드론...] — 렌더(그림자 맵 번호)와 판정이 같은 순서·같은 값을 쓴다 */
  lights(worldTime) {
    const L = this.activeSpotCams().map(c => ({ src: c, name: c.def.name, on: this.isOn(c, worldTime), pos: c.def.pos.clone().addScaledVector(c.dir, 0.25), dir: c.dir,
      inner: c.def.inner, outer: c.def.outer, intensity: c.def.intensity, range: c.def.range ?? 26 }));   // 감시 거리: 카메라마다 (11/29, 없으면 26 m)
    for (const d of this.drones) if (this.inZone(d)) L.push({ src: d, name: d.def.name, on: this.droneOn(d, worldTime), pos: d.pos.clone().add(new THREE.Vector3(0, -0.15, 0)), dir: d.dir,
      inner: d.def.inner, outer: d.def.outer, intensity: d.def.intensity, range: d.def.range });
    return L;
  }
}
