// [MINE] 재질 번호. 정점 속성 aMat에 구워 넣고 장면 셰이더(shaders/world.js)가 이 번호로 갈라 칠한다.
export const MAT = {
  ROOM: 0,      // 흰 무광 + 1.5 m 판 이음매 (방 껍데기)
  BLACK: 1,     // 검은 광택 (감시 장치·단말기·문틀) — Schlick 프레넬
  CRYSTAL: 2,   // 빨간 결정 (드론) — 플랫 셰이딩
  CYAN: 3,      // 청록 발광 (내 로봇·내 장치·조작 가능한 화면)
  RED_GLOW: 4,  // 빨간 발광 (렌즈·레이저)
  WHITE: 5,     // 흰 무광 (엄폐물·로봇 몸, 이음매 없음)
};
