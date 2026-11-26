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
| 클릭 | 시작 (마우스 잠금) |
| 마우스 / WASD / Shift | 시점 / 이동 / 빨리 |
| E | 감시 카메라·단말기 조준 후 해킹 |
| (카메라 화면) Q / Tab / E | 이 카메라 끄기 / 다음 카메라 / 돌아가기 |
| R | 처음부터 |
| F3 | 성능 표시(패스별 GPU 시간) |
| (성능 표시 중) B | 30초 측정 (평균·1초 최저·1% low → 성공 기준 2 판정) |
| (성능 표시 중) U / M / O / V / J / K | 3D 해상도 / MSAA / AO / 부피광 / 부피광 해상도 / 원뿔당 표본 수 바꾸기 |

## 폴더
- `src/` 본 구현 (구조는 `src/main.js` 위 주석과 `docs/CHANGES.md`)
- `proto/` 시제품 기록 (`/proto/stealth-v1/`)
- `docs/CHANGES.md` three.js가 해 준 것 / 내가 구현한 것, `docs/EXPERIMENTS.md` 실험 기록
- `sources.txt` 외부 코드·공식·에셋 출처
