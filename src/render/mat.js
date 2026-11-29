// [MINE] 재질 번호. 정점 속성 aMat에 구워 넣고 장면 셰이더(shaders/world.js)가 이 번호로 갈라 칠한다.
export const MAT = {
  ROOM: 0,      // 흰 무광 + 1.5 m 판 이음매 (방 껍데기)
  BLACK: 1,     // 검은 광택 (감시 장치·단말기·문틀) — Schlick 프레넬
  CRYSTAL: 2,   // 빨간 결정 (드론) — 플랫 셰이딩
  CYAN: 3,      // 청록 발광 (내 로봇·내 장치·조작 가능한 화면)
  RED_GLOW: 4,  // 빨간 발광 (렌즈·레이저)
  WHITE: 5,     // 흰 무광 (엄폐물·로봇 몸, 이음매 없음)
  PAINT: 6,     // 바닥 칠 (주차선 등) — 흰 무광과 같은 조명, 회색 반사율, 외곽선 없음 (11/27)
  // 하얀 컨테이너 (11/29 성능): 옆면 골판·위아래 테두리·문 끝 장식을 상자 대신 셰이더 무늬로 (level/container.js, shaders/world.js containerPattern)
  CONTAINER: 7,         // 문 장식 없음 (옆면 골판·테두리만)
  CONTAINER_DOOR_P: 8,  // 문 끝 = 긴 축의 + 쪽 끝면
  CONTAINER_DOOR_N: 9,  // 문 끝 = 긴 축의 − 쪽 끝면
  // 물류 창고 소품 (11/29, level/warehouse.js): 상자 하나 + 셰이더 무늬 (shaders/world.js)
  PALLET: 10,   // 랩 감은 팔레트 화물 (아래 15 cm 팔레트 + 상자 2단) / 높이 20 cm 이하면 빈 팔레트
  DOCK: 11,     // 도크 레벨러 (윗면 줄무늬 철판, 앞면 범퍼)
  SHUTTER: 12,  // 닫힌 하역장 셔터 (가로 살)
  STEEL: 13,    // 에어 샤워 안쪽 회색 칠 (11/29): 단색 어두운 회색 — 흰 소독 연기가 보이게. 외곽선 없음(paint로 씀)
  // 수납장 (11/29 5차, level/office.js cabinet): 상자 하나 + 셰이더 무늬(shaders/world.js cabinetPattern) — 번호 = 앞면 방향
  CABINET_PX: 14, CABINET_NX: 15, CABINET_PZ: 16, CABINET_NZ: 17,
};
