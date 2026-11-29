# 잠입 로봇 시험장 (PNU 컴퓨터그래픽스 Project 3)

감시 카메라의 빛을 피해 흰 시험실을 빠져나가는 1인칭 잠입 게임.
감시 장치가 보는 곳은 빨간 빛으로 보이고, 물건 뒤 그림자가 사각지대다. 화면에 보이는 빛과 발각 판정이 같은 규칙·같은 기하를 쓴다.

- 트랙: **three.js (WebGL2)**. 조명·그림자·AO·부피광·후처리는 `ShaderMaterial`(GLSL3)로 직접 작성. three.js는 메시·행렬·렌더 타깃 관리에만 사용.
- 작성자: 202455503 김해운

## 실행
```
npm install
npm run dev        # http://localhost:5173/
```
제출용: `npm run build` → `dist/`, 확인은 `npx vite preview`.
**WebGL2가 필요하다** (깊이 텍스처, 반정밀도 렌더 타깃, MSAA 렌더 타깃). 노트북에서는 브라우저가 외장 GPU를 쓰도록 Windows 그래픽 설정을 확인.

## 조작 (지금 단계)
| 입력 | 동작 |
|---|---|
| 메뉴 | 새 게임(1스테이지 지하 주차장 → 2스테이지 물류 창고 → 3스테이지 반도체 클린룸) / 이어하기(저장된 스테이지) / 실험실(TEST 01 등, 진행 저장과 따로 — `npm run dev`로 띄우면 캠페인 스테이지도 [개발]로 골라 바로 시작) / 옵션(그래픽 하·중·상, 광과민성 보호, 마우스 감도, 소리 크기) |
| (새 게임 1스테이지) Space | 빈 공간 튜토리얼(연구원 무전) 건너뛰기 — 튜토리얼 중에는 이동 없이 시점·Tab만 |
| Esc | 일시 정지 (재개 / 재시작 / 옵션 / 메인 화면으로) |
| 마우스 / WASD / Shift | 시점 / 이동 / 빨리 |
| C / Space | 앉기(켜고 끄기, 땅에서만) / 점프(서 있을 때만) |
| Tab | 해킹 모드 켜기·끄기 (세상 시간 0.1배, 내 몸도 같은 배율로 느려짐, 벽은 테두리만) |
| (해킹 모드) 조준 | 대상을 보면 확대 + 정보 창(상태·거리·연결·해킹 목록) |
| (해킹 모드) 휠 / E · 클릭 / 숫자 | 해킹 고르기 / 고른 해킹 실행 / 바로 실행 (강제 종료: 처리 용량 2, 시점 보기(3스테이지, CCTV만): 처리 용량 1). 15 m 안이면 벽 너머 대상도 해킹 가능 |
| (시점 보기 중) 마우스 / E · Tab | 그 감시 카메라 돌리기(회전 범위 안, 실제 6초) / 끝 |
| E (1인칭) | 단말기: 연결된 문 열기 (단말기를 바라보면 무엇과 연결됐는지 표시, 2.6 m 안에서 E) · 카드키 줍기 · 카드 리더(카드키 필요) · 키패드 열기 |
| (키패드) 0–9 / Backspace / E | 비밀번호 4자리 입력(4자리째에 확인) / 지우기 / 닫기 — 입력하는 동안에도 감시는 계속됨 |
| Enter / R (시험 통과 화면) | 다음 시험실(없으면 메인 화면) / 같은 시험실 다시 |
| R (실험실에서만) | 연출 없이 바로 처음부터 |
| F3 | 성능 표시(패스별 GPU 시간 · 마우스 입력 방식과 튐 버린 횟수) |
| (성능 표시 중) B | 30초 측정 (평균·1초 최저·1% low → 성공 기준 2 판정) |
| (성능 표시 중) U / M / O / V / J / K / Z / L | 3D 해상도 / MSAA / AO / 부피광 / 부피광 해상도 / 원뿔당 표본 수 / 깊이 사전 패스 켬·끔 / 빛 컬링 켬·끔 바꾸기 |

## 폴더
- `src/` 본 구현 (구조는 `src/main.js` 위 주석과 `docs/CHANGES.md`)
- `src/level/stages.js` **스테이지 목록** — 새 게임 순서(`CAMPAIGN`)와 실험실 방(`LAB`). 스테이지 추가: `src/level/stages/`에 파일 하나(`kit.js`의 `makeRoom`·`terminalAt`·`slideDoor` 등) → `stages.js`에 import + 배열 한 줄. 데이터 형식은 `src/level/kit.js` 머리말, 잘못 적으면 시작할 때 `checkStage`가 오류로 알려 줌
- `tools/analyze-stage.mjs` 스테이지 검증: `node tools/analyze-stage.mjs "STAGE 1"` — 게임과 같은 판정 코드로 장치를 150초 움직이며 '해킹 없이 한 번도 안 보이고 가는 길'(단말기 순서대로 → 출구)이 있는지 시간 확장 BFS로 계산
- `proto/` 시제품 기록 (`/proto/stealth-v1/`)
- `docs/CHANGES.md` three.js가 해 준 것 / 내가 구현한 것, `docs/EXPERIMENTS.md` 실험 기록
- `src/audio/` 효과음 (`sound.js`, 소리 파일 `sfx/`) · 연구원 음성 `voice/`(AI 생성 — 아래)
- `src/dialogue/` 연구원 대사: `lines.js`(대사표 — 자막 한국어·음성 영어), `radio.js`(대기열·무전 자막), `director.js`(언제 무슨 대사 + 키 안내 + 1스테이지 빈 공간 튜토리얼)
- `tools/voice/make_voice.py` 음성 다시 만들기: 대사를 고친 뒤 `python3 tools/voice/make_voice.py <모델 폴더> [ID...]` (Kokoro-82M ONNX: `kokoro-v1.0.onnx`·`voices-v1.0.bin`, `pip install kokoro-onnx soundfile`, ffmpeg)
- `sources.txt` 외부 코드·공식·에셋 출처
