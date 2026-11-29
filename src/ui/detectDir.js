// [MINE] 방향 감지 표시 (11/29 2차 UI 개편 — 잠입 게임의 '들키는 방향' 표시): 조준점 둘레 고리 위에, 나를 보고 있는 장치 쪽을 가리키는 쐐기.
//  · 장치마다 노출 게이지(run.expoBy)가 0보다 크면 하나씩. 쐐기 안쪽이 게이지만큼 차오르고, 70 %를 넘으면 진해짐
//  · 방향 = 장치 위치를 카메라 좌표로 옮긴 v에서 각 = atan2(v.x, −v.z) — 화면 위 = 앞, 오른쪽 = 오른쪽, 아래 = 뒤 (높이는 무시, 돌아볼 방향만)
//    (W09 뷰 변환: 월드 → 카메라 좌표 = 뷰 행렬(matrixWorldInverse) 곱)
//  · 장치 위 게이지(expoGauges.js)는 '무엇이', 이 표시는 '어느 쪽에서'를 알려 줌 — 화면 밖·뒤의 장치도 바로 알 수 있음 (성공 기준 3)
//  · 깜빡이지 않음(광과민성): 크기·불투명도만 게이지 값에 따라 부드럽게
import * as THREE from 'three';

const v = new THREE.Vector3();

export class DetectDir {
  constructor() {
    this.root = document.getElementById('ddir');
    this.items = [];
  }
  item(i) {
    let it = this.items[i];
    if (!it) {
      const el = document.createElement('div'); el.className = 'dd'; el.hidden = true;
      el.innerHTML = '<i class="w"><b></b></i>';
      this.root.appendChild(el);
      it = this.items[i] = { el, fill: el.querySelector('b'), key: '' };
    }
    return it;
  }
  update(run, lights, cam) {
    const on = run.started && (run.mode === 'fp' || run.mode === 'hack') && !run.viewing;
    cam.updateMatrixWorld();
    lights.forEach((L, i) => {
      const e = on ? run.expoBy[i] ?? 0 : 0, it = this.item(i);
      if (e < 0.01) { if (!it.el.hidden) it.el.hidden = true; return; }
      v.copy(L.src.g.position).applyMatrix4(cam.matrixWorldInverse);
      const a = Math.atan2(v.x, -v.z);                       // 0 = 앞(화면 위)
      const key = `${a.toFixed(3)}|${e.toFixed(2)}`;
      if (it.key === key && !it.el.hidden) return;
      it.key = key; it.el.hidden = false;
      it.el.style.transform = `rotate(${(a * 180 / Math.PI).toFixed(1)}deg)`;
      it.el.style.setProperty('--e', e.toFixed(3));
      it.fill.style.height = `${(e * 100).toFixed(0)}%`;
      it.el.classList.toggle('hot', e > 0.7);
    });
    for (let i = lights.length; i < this.items.length; i++) this.items[i].el.hidden = true;
  }
}
