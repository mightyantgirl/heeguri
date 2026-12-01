# Raccoon Motion

너구리 캐릭터를 React Three Fiber로 띄우고, 리깅 없이 파츠별 transform으로 움직이는 프로젝트.

## 시작하기

필요한 것

- Node.js 20.19 이상 또는 22.12 이상 (24.19.0에서 확인)
- 인터넷 연결: 모델의 Draco 디코더를 `gstatic.com`에서 받는다.
- Google Chrome: `scripts/`의 캡처·렌더 스크립트를 쓸 때만 필요하다.

```bash
git clone https://github.com/mightyantgirl/heeguri.git
cd heeguri
npm ci
npm run dev
```

터미널에 표시되는 주소(기본 http://localhost:5173)를 연다. 별도의 모델 파일이나 환경 변수는 필요 없다.

| 명령 | 내용 |
| --- | --- |
| `npm run dev` | 개발 서버. leva 조절 패널과 시점 회전(OrbitControls)을 쓸 수 있다. |
| `npm run build` | 타입 검사 후 배포 빌드(`dist/`) |
| `npm run preview` | 빌드 결과 확인 |

## 화면

| 주소 | 내용 |
| --- | --- |
| `/` | 본 화면: 인트로 → idle, 포인터 추적, 클릭 반응. leva `choreo`에서 안무 재생 |
| `/render?motion=celebrate` | 24fps 프레임 렌더 (개발 모드 전용, 투명 배경) |
| `/tools/sprite-review.html` | 스프라이트 시트를 흰 배경·검은 배경에서 검수 (개발 모드) |

## 폴더

| 경로 | 내용 |
| --- | --- |
| `src/motion/` | 모션 훅, 설정(`config.ts`), 타임라인(`timeline.ts`), 안무(`choreos/`) |
| `src/components/` | 캐릭터, 조명 |
| `public/models/raccoon.glb` | 웹용 모델 (Draco 압축) |
| `dist-mascot/` | PWA용 스프라이트 시트, JSON, 정지 이미지. `dist/`에 포함되지 않으니 직접 복사한다. |
| `assets/raccoon.clean.blend` | Blender 5.3 원본 (아래 참고) |
| `assets/frames/` | 스프라이트용 투명 PNG 프레임 |
| `scripts/` | 렌더·검수·캡처 스크립트 |
| `screenshots/` | 작업 확인용 캡처와 녹화 |

## 모션 구조

파츠의 최종 transform = 기본 포즈 + idle + pointer + click + intro + 안무.
`src/components/Raccoon.tsx`의 `useFrame` 한 곳에서 합친다.

- 좌우: `arm_L`, `foot_L`은 **화면 오른쪽**(캐릭터의 왼쪽)이다.
- 팔 z 회전 범위: `arm_L` -50~30, `arm_R` -30~50 (`config.ts`). `celebrate`, `greet` 안무만 이 제한을 푼다.
- 새 안무: `src/motion/choreos/`에 만들고 `choreos/index.ts` 목록에 추가한다. 기본 포즈에서 시작해 기본 포즈로 끝나야 한다.
- `prefers-reduced-motion`이면 idle과 인트로를 끈다.
- 색감: 조명(`config.ts`의 `LOOK_CONFIG`)과 텍스처를 `public/images/raccoon-ref.jpg`에 맞췄다. 조명을 바꾸면 색이 달라진다.

## 스프라이트 시트 만들기

개발 서버를 켠 상태에서, 다른 터미널에서 실행한다.

```bash
node scripts/render-sprites.mjs celebrate   # assets/frames/, dist-mascot/ 생성
node scripts/check-sprites.mjs celebrate    # 가장자리 검수, 확대 캡처
```

안무 이름을 바꿔 실행한다(`celebrate`, `greet`). 모든 시트는 **`celebrate`의 움직임 범위로 카메라를 고정**해, 안무를 바꿔도 캐릭터의 크기와 위치가 같다. `celebrate`보다 크게 움직이는 안무를 추가하면 잘림 검사에 걸리므로, 두 번째 인자(`fit`)를 그 안무로 지정해 모든 시트를 다시 만든다.

서버 주소가 다르면 `APP_URL=http://localhost:5174/` 환경 변수로 지정한다.
`capture-*.mjs`는 각 모션의 동작 확인용이다.

## Blender 파일

`assets/raccoon.clean.blend`는 작업 파일에서 PC 경로를 지운 데이터 사본이다. 화면 배치는 담겨 있지 않다.
텍스처를 다시 만들려면 Blender에서 이 파일을 연 상태로 `scripts/delight_textures.py`를 실행하고, GLB를 Draco 압축으로 다시 내보낸다.

용량 제한(100MB) 때문에 처음 받은 원본 GLB와 고폴리 `.blend`는 저장소에 없다. 웹 실행에는 필요 없다.

## 개발 도구 참고

`package.json`의 `overrides`로 Vite 7의 `rollup`, `esbuild`를 WASM 패키지로 바꿔 쓴다.
서명 없는 네이티브 모듈이 Windows Smart App Control에 차단된 환경에서 만들었기 때문이다.
