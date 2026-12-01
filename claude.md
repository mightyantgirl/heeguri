# Raccoon Motion

## 목표

너구리 캐릭터 GLB를 R3F로 웹에 띄우고, 파츠 단위 코드 모션을 구현한다.
리깅 없이 파츠별 transform + 스프링으로만 움직인다.

## 에셋

- 원본: assets/raccoon.blend
- 웹용: raccoon character 3d model.glb
- 파츠 이름: tripo_part_0(머리), tripo_part_1(몸통), tripo_part_2(왼팔), tripo_part_3(꼬리), tripo_part_4(왼발), tripo_part_5(넥타이), tripo_part_6(오른팔),tripo_part_7(오른발)
- 피벗: 양 팔은은 어깨, 꼬리는 엉덩이, 머리는 목

## 모션 스펙

- idle: 몸통 숨쉬기(scale Y 1.00~1.03), 꼬리 흔들기(머리보다 지연)
- pointer: 머리가 포인터 방향으로 스프링 추적
- click: 점프 + 착지 스쿼시 + 손 흔들기
- blink: 3~5초 랜덤 간격, face 텍스처 offset 교체
- 첫 등장: 아래에서 튀어 오름 → 순차적으로 손 흔들기

## 작업 규칙

- 모션 수치는 모두 leva 패널로 노출한다.
- 모션을 수정하면 Playwright로 화면을 캡처해서 확인한 뒤 결과를 보고한다.
- Blender 작업은 단계마다 저장하고, 변경 내용을 요약한다.
- prefers-reduced-motion일 때는 idle 모션을 끈다.
