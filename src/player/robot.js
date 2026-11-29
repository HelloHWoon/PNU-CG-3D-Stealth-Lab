// [MINE] 시험 로봇의 겉모습. 1인칭에서는 손 대신 검은 해킹 장치(HAND 레이어)만, 감시 카메라 화면과 그림자에는 몸(BODY 레이어)이 보인다.
// 사람·손 모델 없이 기하 도형만 (범위·IP 결정, 설계 기록 120번).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MAT } from '../render/mat.js';
import { LAYER } from '../render/pipeline.js';
const HAND_SCALE = 0.37;   // 1인칭 장치를 눈 중심으로 줄이는 비율 (아래 handRoot 설명)

const UPV = new THREE.Vector3(0, 1, 0);

export function makeRobot(scene, fpCam, mk) {
  const body = new THREE.Group();
  const torso = mk(new THREE.CylinderGeometry(0.22, 0.26, 0.8, 20), MAT.WHITE, LAYER.BODY); torso.position.y = 0.55;
  const head = mk(new THREE.SphereGeometry(0.2, 20, 14), MAT.WHITE, LAYER.BODY); head.position.y = 1.18;
  const eye = mk(new THREE.BoxGeometry(0.2, 0.05, 0.04), MAT.CYAN, LAYER.BODY); eye.position.set(0, 1.2, -0.18);
  body.add(torso, head, eye); scene.add(body);

  const hand = new THREE.Group();
  const dev = mk(new RoundedBoxGeometry(0.11, 0.064, 0.34, 2, 0.012), MAT.BLACK, LAYER.HAND);
  const tip = mk(new RoundedBoxGeometry(0.06, 0.04, 0.06, 2, 0.006), MAT.BLACK, LAYER.HAND); tip.position.z = -0.19;
  const scr = mk(new THREE.BoxGeometry(0.08, 0.004, 0.18), MAT.CYAN, LAYER.HAND); scr.position.set(0, 0.034, 0.03);
  hand.add(dev, tip, scr); hand.position.set(0.25, -0.21, -0.5); hand.rotation.set(0.18, -0.22, 0);
  // 화면 = 처리 용량 (11/27 UI 시안 ①②③: 평소 화면에는 용량 막대가 없고, 손에 든 장치 화면의 칸으로 보임)
  //  청록 화면 위에 조금 작은 검은 판 → 가장자리만 청록 테두리로 남음. 그 위에 칸(청록 발광)을 아래(손 쪽)부터 쌓음
  const plate = mk(new THREE.BoxGeometry(0.066, 0.002, 0.164), MAT.BLACK, LAYER.HAND); plate.position.set(0, 0.0365, 0.03);
  hand.add(plate);
  const CELL_MAX = 8, cells = [];
  const cellGeo = new THREE.BoxGeometry(0.05, 0.0015, 1);   // 길이(z)는 칸 수에 맞춰 scale.z로
  for (let i = 0; i < CELL_MAX; i++) { const c = mk(cellGeo, MAT.CYAN, LAYER.HAND); c.visible = false; hand.add(c); cells.push(c); }
  const bar = mk(new THREE.BoxGeometry(0.03, 0.0015, 0.006), MAT.CYAN, LAYER.HAND); bar.position.set(-0.01, 0.0385, 0.03 - 0.068);   // 위쪽 작은 표시줄
  hand.add(bar);
  let lastCap = '';
  /** 용량 v / 최대 max → 칸 max개 중 채워진 만큼 보이기 (마지막 칸은 회복 중인 비율만큼 짧게) */
  function showCap(v, max) {
    const key = `${v.toFixed(2)}/${max}`; if (key === lastCap) return; lastCap = key;
    const n = Math.min(CELL_MAX, max), z0 = 0.03 + 0.062, span = 0.118, gap = 0.004, len = (span - gap * (n - 1)) / n;
    cells.forEach((c, i) => {
      const f = THREE.MathUtils.clamp(v - i, 0, 1);
      c.visible = i < n && f > 0.02;
      if (!c.visible) return;
      c.scale.z = len * f;
      c.position.set(0, 0.0385, z0 - i * (len + gap) - len * f / 2);   // 아래(+z)부터 위(−z)로 쌓음
    });
  }
  // 1인칭 장치가 벽·물체를 뚫고 들어가던 문제 (11/29 본인 지적): 장치는 눈에서 0.45~0.76 m 앞인데 벽은 충돌 반지름 0.32 m까지 다가옴.
  //  → 장치와 그 위치를 카메라(눈)를 중심으로 같은 비율로 줄임: 원근 투영에서 눈을 중심으로 한 확대·축소는 화면에 똑같이 보임(크기 ∝ 크기/거리).
  //  줄인 뒤 가장 먼 점이 약 0.28 m → 충돌 원 안이라 몸 높이의 상자·벽에 닿지 않음 (가까운 면 0.05 m보다는 멂). 손 흔들림·발각 때 떨어지는 움직임도 그대로 줄어 같게 보임
  const handRoot = new THREE.Group(); handRoot.scale.setScalar(HAND_SCALE); handRoot.add(hand);
  fpCam.add(handRoot);

  return {
    body, hand,
    /** 몸을 플레이어 위치·방향에 맞추고, 걸을 때 장치를 살짝 흔든다 */
    update(player, realTime, death = null, cap = null) {
      if (cap) showCap(cap.v, cap.max);
      body.scale.y = player.height / 1.45;   // 앉으면 몸이 낮아짐 (감시 카메라 화면·그림자)
      if (death) {
        // 발각 연출: 몸은 같은 피벗 회전으로 쓰러지고(그림자도 같이), 손의 장치는 아래로 떨어져 화면 밖으로
        death.bodyPose(body, player.yaw + death.dyaw);
        const d = death.hand;
        hand.position.y = -0.21 - 0.55 * d; hand.rotation.x = 0.18 + 1.1 * d; hand.visible = d < 1;
        return;
      }
      body.position.copy(player.pos); body.quaternion.setFromAxisAngle(UPV, player.yaw);
      hand.visible = true; hand.rotation.x = 0.18;
      hand.position.y = -0.21 + Math.sin(realTime * 9) * 0.006 * Math.min(1, player.moved);
    },
  };
}
