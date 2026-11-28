# three.js가 해 준 것 / 내가 직접 구현한 것

| 기능 | three.js가 해 준 것 | 내가 직접 구현한 것 | 파일 | 수업 개념 |
|---|---|---|---|---|
| 감시 빛 (스포트라이트) | 없음 | 원뿔 판정(cos 비교 + smoothstep), 1/d² 감쇠, 람베르트 | `render/shaders/common.js`, `world.js` | W12 광원 종류·감쇠 |
| 그림자 맵 | 렌더 타깃·깊이 텍스처 생성, 빛 시점 카메라 행렬. 깊이 비교 모드 + 선형 필터(하드웨어가 2×2 텍셀 비교를 쌍선형으로 섞음) | 빛 시점 깊이 패스, 투영 좌표 변환, PCF 커널(감시 빛 2×2탭, 천장광 3×3탭), 바이어스·법선 오프셋 | `render/pipeline.js`, `shaders/common.js` | 그림자 맵, W09 투영 |
| 발각 판정 | 없음 | 같은 원뿔 규칙 + 빛→몸 선분과 상자 목록의 광선–상자 교차(슬랩), 감시 장치마다 노출 게이지(하나라도 가득 차면 발각) | `stealth/detect.js`, `game/test.js` | W09 광선, 가시성 |
| SSAO | 렌더 타깃 | 반구 표본 커널, 깊이 → 뷰 공간 복원, 범위 검사, 4×4 흐림 | `shaders/ssao.js` | W12 AO, 역투영 |
| 부피광 | 렌더 타깃 | 광선–원뿔 교차로 원뿔 안 구간만 레이마칭, 그림자 맵 좌표를 동차 좌표에서 직선 보간, 구간 흔들기(노이즈) | `shaders/volume.js` | W12 조명, 레이마칭 |
| 재질 | 없음 (`MeshStandardMaterial` 미사용) | 흰 무광·판 이음매, 검은 광택(Schlick 프레넬), 결정(플랫 셰이딩: dFdx·dFdy 외적), 발광 | `shaders/world.js` | W12 셰이딩·PBR |
| HDR·톤 매핑 | 반정밀도 MSAA 렌더 타깃 | ACES 근사([REF]), 감마, 비네트, 카메라 화면 효과 | `shaders/composite.js` | W12 HDR·톤 매핑 |
| 레벨 | `RoundedBoxGeometry`(모양), `mergeGeometries` | 상자 데이터 → 메시·충돌·판정 공용 목록, 재질 번호 정점 속성 | `level/` | 공간 표현 |
| 1인칭 이동 | 없음 (`PointerLockControls` 미사용) | yaw·pitch 시점, 원–AABB 축 분리 충돌 | `player/controls.js` | W08 회전 |
| 감시 장치 움직임 | `Object3D.lookAt`, `applyAxisAngle` | 좌우 회전, 경로 따라 이동·방향 보간 | `stealth/devices.js` | W08 회전·보간 |
| 시간 | 없음 | 세상 시간 / 실제 시간, 배율 지수 보간 | `time.js` | 애니메이션 시간 |
| 성능 측정 | 없음 | 패스별 GPU 시간(타이머 쿼리), 30초 측정(평균·1초 최저·1% low·끊김), 해상도·MSAA·부피광 설정 바꿔 보기 | `debug/gpuTimer.js`, `debug/bench.js`, `main.js` | — |
| 흰 공간 색 | 없음 | 높은 노출 + 하늘/땅 차이 작은 반구광, 빨간 빛은 '더하기'가 아니라 '물들이기'(초록·파랑 감쇠) | `shaders/world.js`, `composite.js` | W12 셰이딩·톤 매핑 |
| 해킹 모드 테두리 | 없음 (`EdgesGeometry` 미사용) | 상자 경계 거리로 모서리 판정, `fwidth`로 픽셀 폭 고정, 깊이 검사 없이(X-ray) 앞/가려진 선 구분, 진입 파동 | `shaders/hack.js`, `pipeline.js` | W10 깊이 검사·블렌딩, 화면 공간 미분 |
| 해킹 모드 화면 | 렌더 타깃 | 어두운 바탕 + 띠 밀기·가로 번짐·색수차·주사선·잡음 글리치, 대상 강조(깊이 검사 없음) | `shaders/composite.js` | 후처리 |
| 해킹 시스템 | 없음 | 데이터 구동(해킹 정의·스킬 노드·수치 계산), 처리 용량, 사용 기록 | `hack/` | (게임 구조) |
| 대상 고르기 | 없음 | 화면 가운데 광선이 대상 구(반지름 r)를 지나는가(각도 ≤ asin(r/거리)), 시야(광선–상자)·거리로 해킹 가능 판정 | `hack/targeting.js` | W09 광선·가시성 |
| 물체 외곽선 | 없음 | 장면 셰이더 안에서 상자 경계 거리로 모서리 판정(해킹 모드 테두리와 같은 식, 추가 패스 없음) | `shaders/world.js` | 화면 공간 미분 |
| 앉기·점프 | 없음 | 키에 따른 발각 표본점 높이, 중력·착지(상자 윗면)·천장·일어서기 막힘 | `player/controls.js` | (물리 근사) |
| 대상 확대·해킹 UI | 투영 행렬 갱신 함수 | 시야각 보간 확대, 월드 → NDC → 화면 투영으로 틀과 양옆 창(왼쪽 정보 / 오른쪽 해킹 선택, 사이버펑크 2077의 배치만 참고) 배치, 대상 크기 → 화면 픽셀, 휠로 해킹 고르기 | `main.js`, `ui/hackPanel.js`, `game/test.js` | W09 투영·뷰포트 |
| 합성 셰이더 두 벌 | `ShaderMaterial.defines` | 일반 화면용·해킹 화면용을 `#ifdef HACK`으로 나눠 컴파일(일반 화면에서 해킹 코드가 아예 없음), 텍스처는 `textureLod(…, 0)`로 읽음 | `shaders/composite.js`, `pipeline.js` | 셰이더 분기·GPU 비용 |
| 장치별 노출 게이지 표시 | 없음 | 장치 위 0.5 m를 월드 → NDC → 화면으로 투영, 화면 밖·카메라 뒤면 가장자리에 붙이고 방향 화살표 | `ui/expoGauges.js` | W09 투영·뷰포트 |
| 해킹 모드에서 느려지는 몸 | 없음 | 걷기·앉기·점프·중력 적분에 세상 시간 배율(0.1)을 곱함(시점 회전만 실제 시간) | `player/controls.js`, `game/test.js` | (물리 근사·시간) |
| 발각 연출(카메라만) | `Quaternion.setFromAxisAngle`, `Euler` | 발견한 장치 쪽으로 시선 끌기(ease-out), 피벗 회전으로 쓰러짐(넘어지는 막대 θ'' = 3g/2L·sinθ 수치 적분, 튕김), 넘어질 방향 광선–상자 검사, 매끄러운 잡음 흔들림(충격값²), 몸·그림자도 같은 회전 | `game/death.js`, `player/robot.js` | W08 회전·피벗 변환 |
| 발각 화면 효과 | `ShaderMaterial.defines` | 합성 셰이더 세 번째 판(DEATH): 가는 선 지직거림(줄별 밀기·밝기, 몰림·굴러가는 띠)·빨강 물들임·브라운관식 전원 차단 | `shaders/composite.js`, `pipeline.js` | 후처리 |
| 메뉴·옵션·저장 | 없음 | 새 게임·이어하기·옵션, Esc 일시 정지(마우스 잠금 상태로 판단), 그래픽 품질 묶음(하/중/상 → 해상도·MSAA·AO·부피광), 마우스 감도, localStorage 저장 | `settings.js`, `ui/menu.js`, `main.js` | (UI) |
| 광과민성 보호 | 없음 | WCAG 2.3.1 기준으로 넓은 면적의 초당 3번 넘는 밝기 변화를 줄임: 발각 선(동시 12 %, 밝기 ±7 %), 해킹 전환(띠 깜빡임 → 전체 크로스페이드), 전환 글리치 끔, Tab 0.35초 간격, UI 깜빡임 끔 | `shaders/composite.js`, `game/test.js`, `style.css` | 후처리·접근성 |
| 분석 → 감시 범위 표시 | `MaxEquation` 혼합, `EqualDepth` 깊이 비교, `LineSegments`(그리기만) | 해킹 모드에서 0.5초 조준 = 분석. 감시 범위 지도: 카메라 회전 각을 25개로 나눠 각도마다 그림자 맵(정적 레벨) → 위에서 본 텍스처에 원뿔 × 그림자를 최댓값 누적(회전 전체 범위, 방마다 한 번). 매 프레임: 위를 보는 면을 깊이 검사 없이 그리며 지도를 읽어 빗금·경계선(벽 너머 포함). 원뿔 모선 8개(광선–상자), 드론은 순찰 경로(비행 높이 실선 + 바닥 점선) | `shaders/hack.js`, `pipeline.js`, `hack/coverage.js`, `game/test.js`, `stealth/detect.js` | 그림자 맵 재사용, 렌더 투 텍스처, 투시 렌더링, 광선 |
| 스테이지 로드 | `BufferGeometry.dispose` | 방 바꿔 끼우기(이전 메시·장치·레이저 해제 → 새 방 → 규칙·해킹 장면·감시 범위 지도 다시 만들기), 단계 사이 프레임 양보로 진행 줄 표시 | `main.js`, `stealth/devices.js`, `game/test.js`, `ui/loading.js` | (자원 관리) |
| 메뉴 연출 3컷 | `CatmullRomCurve3`(곡선 점 계산), `Object3D.lookAt` | 컷 타임라인(7초, 해킹 화면 1.5초 뒤 컷 전환), 곡선 위 등속 카메라 이동, 감시 카메라 시점 재사용, 드론 추적 카메라(지수 보간), 해킹 화면 전환을 게임과 같은 값(시간 배율·파동·글리치)으로 구동 | `menu/cinematic.js`, `main.js` | W08 보간·카메라, W09 뷰 변환 |
| 플레이 화면 UI (평소 없음 + 해킹 모드 정보 층) | 없음 | 단말기 괄호 안내를 월드 → 화면 투영과 거리·시야각으로 크기 계산, 손 장치 화면의 처리 용량 칸(메시 배치), 큰 글자 사건 시점(발각 연출 단계와 맞춤) | `ui/hud.js`, `player/robot.js`, `style.css` | W09 투영·뷰포트 |
| 해킹 지속 시간 원형 타이머 | 없음 (SVG는 브라우저 기능) | 장치 위 지점 화면 투영·가장자리 고정, 남은 비율 → 원 둘레 점선 길이·시작점 계산(12시부터 시계 방향으로 사라짐), 세상 시간 기준 남은 시간 | `ui/hackTimers.js`, `hack/defs.js` | W09 투영·뷰포트 |
| 시험실 생성 연출 | `ShaderMaterial.defines`(셰이더 판 나누기) | 월드 좌표 거리 + 가로 조각 해시 시차로 화소를 생성 경계에서 discard, 막 생긴 조각 발광, 장치는 진행도로 디졸브, 평소 셰이더와 분리(early-Z 보존), 생성 중 그림자·AO 끄기, 시작·재시작 시간표 | `game/intro.js`, `shaders/world.js`, `pipeline.js`, `main.js` | W10 깊이 검사·discard, 셰이더 |
| 생성 연출 입자 | `Points`, `BufferGeometry` | 삼각형 넓이 가중 표면 샘플링(누적 넓이 이진 탐색 + 무게중심 √u), 정점 셰이더 입자 애니메이션(생성 평면까지 거리 → 날아와 붙기·흩어지기·지직), 평면 생성 경계를 장면·그림자·사전 패스와 공유, 밝은 빈 공간·바닥 격자(fwidth 선) | `render/buildFx.js`, `shaders/build.js`, `pipeline.js` | 표본 추출, GPU 애니메이션, 화면 공간 미분 |
| 스테이지 구조 · 1스테이지(지하 주차장) | `mergeGeometries` | 스테이지 목록(캠페인·실험실, id로 저장), 방 조립 도우미(껍데기·단말기 4방향·미닫이 문·셔터·레이저 문·바닥 칠), 데이터 점검(문 연결·빛 개수), 단말기 여러 개 → 문 여러 개, 닫힌 문 판정 상자를 몸 충돌·빛 판정에 따로 넣기(레이저는 빛 통과), 문 여는 움직임(세상 시간), 해킹 모드 문 판 테두리 | `level/stages.js`, `level/kit.js`, `level/stages/*.js`, `level/doors.js`, `game/test.js` | 공간 표현, W09 광선–상자 교차 |
| 단말기 정보 표시 | 없음 | 바라본 단말기 고르기(각도·거리·광선–상자 가시성), 연결된 문 상자 8 꼭짓점 투영 → 화면 틀, 벽 너머 판정, 화면 밖이면 가장자리 화살표, 해킹 모드 단말기·문 꼬리표와 연결 점선 | `ui/terminalInfo.js` | W09 투영·뷰포트 변환, 가시성 |
| 스테이지 검증 도구 | 없음 | 문 단계별(단말기 사용 전·후) 상자 목록으로 바닥 격자 노출 계산 + 시간 확장 BFS 길 찾기(길 복원) | `tools/analyze-stage.mjs` | 가시성, 탐색 |
| 단말기 스캔 · 연결 경로 | `CylinderGeometry`(차 바퀴 모양만) | 해킹 모드에서 단말기를 조준 대상으로(대리 메시로 고른 대상 강조), 0.5초 조준 유지 = 스캔, 바닥 격자 A*(팔각 거리 휴리스틱, 모서리 가로지르기 금지) + 줄 당기기로 단말기 → 문 경로, 바닥 띠 메시 + 흐르는 화살표 셰이더(벽 너머는 흐리게) | `level/terminals.js`, `shaders/hack.js`, `ui/hackPanel.js` | 탐색(A*), 깊이 비교 |
| 감시 범위 지도 천장 높이 | 없음 | '가장 높은 위를 보는 면' 판정을 고정 4.2 m → 방의 천장 높이로 (천장 3.2 m 방에서 천장 윗면이 바닥 대신 담겨 빗금이 안 보이던 버그) | `render/pipeline.js`, `shaders/hack.js` | 깊이 패스 |
| 주차된 차 모양 | `RoundedBoxGeometry` | 판정 상자 2개(차체·실내)와 같은 모양 + 바퀴·유리(그리기만). 세단형은 분석 도구로 '숨는 길 없음' 확인 → 보닛 짧은 밴형, 실내 폭 = 차체 폭 근처(틈으로 빛 샘 방지) | `level/kit.js` (`car`) | 가시성(그림자 길이) |
| 해킹 모드 성능 (11/27 2차) | 없음 | 해킹 화면이 다 덮이면 장면 패스를 재질 번호 밝기만 쓰는 싼 셰이더로, 천장광 그림자 건너뜀, 부피광 표본 8, 감시 범위 패스는 위를 보는 면만 뽑은 메시, 합성 전환식에서 부피광·HDR 다시 읽기 제거 | `render/pipeline.js`, `shaders/world.js`, `shaders/composite.js` | 렌더링 비용(채움·셰이더 비용) |
| 로우폴리 차 (11/27 2차) | `BufferGeometry` | 단면 밀어내기·뿔대 잇기로 차 모양 직접 만들기(아래 차체 + 사다리꼴 실내 + 표시등 + 팔각 바퀴), 면 법선 계산, 무게중심 좌표 외곽선(진짜 모서리만 표시 — 일반 화면·해킹 모드 공용), 모양을 감싸는 판정 상자, 숨는 길 유지를 분석 도구로 확인하며 높이·주차 방향 조정 | `level/carModel.js`, `shaders/world.js`, `shaders/hack.js` | 메시 구성, 화면 공간 미분 |
| 출구 엘리베이터 | 없음 | 승강로·칸 조립, 갈라지는 두 장 문(열기·닫기), 칸에 들어서면 통과 확정 → 문 닫힘 → 문 쪽으로 돌아섬 → 점점 빨라지며 상승(칸·플레이어 함께) → 어두워짐 → 통과 화면, 승강로 청록 줄로 상승 단서 | `level/elevator.js`, `level/kit.js`, `level/doors.js`, `game/test.js` | 계층 변환, 애니메이션 시간표 |
| 차 실제 크기 · 감시 카메라 재배치 · 엘리베이터 안전 구역 (11/27 3차) | 없음 | 차 4.3 × 1.74 × 1.45 m·칸 2.5 m로 줄인 뒤 분석 함수(analyzeStage)로 배치 후보를 나란히 비교 → CAM-A 높이·위치(차 가운데 위·정면), CAM-C를 엘리베이터와 같은 벽으로(같은 벽의 카메라는 그 벽 문 안을 못 봄 — 칸 안 표본 0점), 엘리베이터 상승 8 m·4.5초 | `level/stages/stage1.js`(makeStage1), `tools/analyze-stage.mjs`, `level/carModel.js`, `game/test.js` | 가시성(그림자 길이·틈), 탐색 |
| 효과음 | 없음 (`THREE.Audio`·`PositionalAudio` 미사용) | Web Audio API로 직접: 위치 소리(PannerNode inverse 거리 감쇠, 듣는 사람 = 1인칭 카메라 위치·방향, 엘리베이터 문), 엘리베이터 상승 속도·맵 생성 진행도에 맞춘 음높이(매 프레임 연출 시각에서 계산), 채널 둘(UI / 세상) + 전체 음량, 해킹 모드 때 세상 채널 저역 통과(20 kHz → 900 Hz, 지수 보간)·음높이 낮춤, 노출 게이지에 맞춰 반복 소리 재생 속도·크기, 발소리는 걸은 거리(보폭)마다(자세별 보폭·크기·음높이 + 무작위 흔들림), 발각 소리 고리 이음매(equal-power crossfade)·전원 차단 때 음 떨어뜨리기, 자동 재생 정책 대응(해독은 OfflineAudioContext, 첫 입력에서 컨텍스트) | `audio/sound.js`, `game/test.js`(소리 신호) | (신호 처리: 필터·크로스페이드) |
| 2스테이지 물류 창고 · 감시 빛 5개 (11/29) | 없음 | 하얀 20 ft 컨테이너(상자로 골판·기둥·테두리·문, 판정은 단마다 상자 하나), 감시 빛 상한 3 → 5(셰이더 배열·그림자 맵 5개, 감시 범위 지도 두 장 = RGB 3 + 2), 카메라별 감시 거리(range), 해킹 모드 테두리에서 두께 5 cm 미만 장식판 제외, 개발 모드(`import.meta.env.DEV`) 스테이지 선택 | `level/container.js`, `level/stages/stage2.js`, `render/pipeline.js`, `shaders/common.js`·`hack.js`, `stealth/devices.js` | 설계 검증 도구(사람 타이밍 오차 ±0.75초, 강제 종료 6초 창): Project3/스테이지설계/stage2_v2 |
