// [MINE] 시험 로봇의 겉모습. 1인칭에서는 손 대신 검은 해킹 장치(HAND 레이어)만, 감시 카메라 화면과 그림자에는 몸(BODY 레이어)이 보인다.
// 사람·손 모델 없이 기하 도형만 (범위·IP 결정, 설계 기록 120번).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MAT } from '../render/mat.js';
import { LAYER } from '../render/pipeline.js';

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
  fpCam.add(hand);

  return {
    body, hand,
    /** 몸을 플레이어 위치·방향에 맞추고, 걸을 때 장치를 살짝 흔든다 */
    update(player, realTime, death = null) {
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
