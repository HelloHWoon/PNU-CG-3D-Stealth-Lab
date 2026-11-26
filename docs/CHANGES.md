# three.js가 해 준 것 / 내가 직접 구현한 것

| 기능 | three.js가 해 준 것 | 내가 직접 구현한 것 | 파일 | 수업 개념 |
|---|---|---|---|---|
| 감시 빛 (스포트라이트) | 없음 | 원뿔 판정(cos 비교 + smoothstep), 1/d² 감쇠, 람베르트 | `render/shaders/common.js`, `world.js` | W12 광원 종류·감쇠 |
| 그림자 맵 | 렌더 타깃·깊이 텍스처 생성, 빛 시점 카메라 행렬. 깊이 비교 모드 + 선형 필터(하드웨어가 2×2 텍셀 비교를 쌍선형으로 섞음) | 빛 시점 깊이 패스, 투영 좌표 변환, PCF 커널(감시 빛 2×2탭, 천장광 3×3탭), 바이어스·법선 오프셋 | `render/pipeline.js`, `shaders/common.js` | 그림자 맵, W09 투영 |
| 발각 판정 | 없음 | 같은 원뿔 규칙 + 빛→몸 선분과 상자 목록의 광선–상자 교차(슬랩), 노출도 | `stealth/detect.js`, `game/test.js` | W09 광선, 가시성 |
| SSAO | 렌더 타깃 | 반구 표본 커널, 깊이 → 뷰 공간 복원, 범위 검사, 4×4 흐림 | `shaders/ssao.js` | W12 AO, 역투영 |
| 부피광 | 렌더 타깃 | 광선–원뿔 교차로 원뿔 안 구간만 레이마칭, 그림자 맵 좌표를 동차 좌표에서 직선 보간, 구간 흔들기(노이즈) | `shaders/volume.js` | W12 조명, 레이마칭 |
| 재질 | 없음 (`MeshStandardMaterial` 미사용) | 흰 무광·판 이음매, 검은 광택(Schlick 프레넬), 결정(플랫 셰이딩: dFdx·dFdy 외적), 발광 | `shaders/world.js` | W12 셰이딩·PBR |
| HDR·톤 매핑 | 반정밀도 MSAA 렌더 타깃 | ACES 근사([REF]), 감마, 비네트, 카메라 화면 효과 | `shaders/composite.js` | W12 HDR·톤 매핑 |
| 레벨 | `RoundedBoxGeometry`(모양), `mergeGeometries` | 상자 데이터 → 메시·충돌·판정 공용 목록, 재질 번호 정점 속성 | `level/` | 공간 표현 |
| 1인칭 이동 | 없음 (`PointerLockControls` 미사용) | yaw·pitch 시점, 원–AABB 축 분리 충돌 | `player/controls.js` | W08 회전 |
| 감시 장치 움직임 | `Object3D.lookAt`, `applyAxisAngle` | 좌우 회전, 경로 따라 이동·방향 보간 | `stealth/devices.js` | W08 회전·보간 |
| 시간 | 없음 | 세상 시간 / 실제 시간, 배율 지수 보간 | `time.js` | 애니메이션 시간 |
| 성능 측정 | 없음 | 패스별 GPU 시간(타이머 쿼리), 30초 측정(평균·1초 최저·1% low·끊김), 해상도·MSAA·부피광 설정 바꿔 보기 | `debug/gpuTimer.js`, `debug/bench.js`, `main.js` | — |
