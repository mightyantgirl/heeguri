import type { PartName } from '../components/useRaccoonRefs'
import type { Vec3 } from './types'

/** 기본 포즈의 회전(도). 적지 않은 파츠는 [0, 0, 0]. 팔은 좌우 대칭이다. */
export const BASE_ROTATION: Partial<Record<PartName, Vec3>> = {
  arm_L: [0, 0, -50],
  arm_R: [0, 0, 50],
}

/**
 * 팔의 z 회전 허용 범위(도). 넘으면 어깨가 어색해 보인다.
 * arm_L은 +가 올리기, arm_R은 -가 올리기. 모션을 합친 최종값에도 적용한다.
 */
export const Z_LIMITS: Partial<Record<PartName, { min: number; max: number }>> = {
  arm_L: { min: -50, max: 30 },
  arm_R: { min: -30, max: 50 },
}

export const IDLE = {
  enabled: true,
  /** idle 강도가 줄어드는 속도와 다시 올라오는 속도. 클수록 빠르다. */
  fadeSpeed: 8,
  recoverSpeed: 3,
  /** idle 전체 속도 배율 */
  speed: 1,
  /** 숨쉬기: scale Y 1.00 ~ 1 + breathAmount, X·Z는 부피를 유지하도록 줄어든다. */
  breathStrength: 1,
  breathAmount: 0.03,
  breathPeriod: 3,
  /** 머리: 숨쉬기보다 늦게 따라온다. */
  headDelay: 0.25,
  headTilt: 1.5,
  /** 꼬리: tailDelay는 머리보다 더 늦는 시간 */
  tailWidth: 12,
  tailSpeed: 1,
  tailPeriod: 1.5,
  tailDelay: 0.2,
  /** 넥타이: 몸통보다 늦게 흔들린다. */
  tieSway: 2,
  tieDelay: 0.4,
  /** 팔: 기본 포즈에서 올라가는 쪽으로 0 ~ armSway의 2배 */
  armSway: 3,
}

export const POINTER = {
  enabled: true,
  /** 머리 최대 각도(도) */
  maxYaw: 25,
  /** 위를 볼 때는 턱 아래 목 안쪽이 드러나서 아래보다 작게 둔다. */
  maxPitchUp: 8,
  maxPitchDown: 15,
  /** 스프링. damping이 2 × √stiffness(약 18)보다 작으면 살짝 지나쳤다 돌아온다. */
  stiffness: 80,
  damping: 15,
  /** 머리 각도 대비 몸통이 따라가는 비율 */
  bodyRatio: 0.2,
  /** 머리 각도 대비 꼬리가 반대로 도는 비율 */
  tailRatio: 0.12,
  /** 마우스가 멈춘 뒤 복귀를 시작하기까지(초) */
  returnDelay: 2,
  /** 정면까지 천천히 돌아가는 시간(초) */
  returnDuration: 1.5,
  /** 터치한 곳을 바라보는 시간(초) */
  touchHold: 1.2,
}

export const CLICK = {
  enabled: true,
  /** 단계별 시간(초): 준비 0~0.12, 점프 ~0.45, 착지 ~0.6, 손 흔들기 ~1.5 */
  prepTime: 0.12,
  airTime: 0.33,
  landTime: 0.15,
  waveTime: 0.9,
  /** 점프만 다시 할 때 착지 뒤 정리 시간 */
  settleTime: 0.3,
  jumpHeight: 0.12,
  /** 스쿼시·스트레치 전체 배율과 1일 때의 몸통 scale 변화량 */
  squashStrength: 1,
  squashY: 0.1,
  squashXZ: 0.06,
  stretchY: 0.08,
  stretchXZ: 0.038,
  landSquash: 1.3,
  sink: 0.012,
  /** 착지 뒤 튕기는 스프링 */
  stiffness: 600,
  damping: 18,
  /** 팔 각도(도). 기본 포즈에서 올리는 양이며 80이 상한이다. */
  armRaise: 60,
  waveCount: 2,
  waveLift: 64,
  waveAngle: 15,
  nodAngle: 7,
  tailDroop: 20,
  tieDroop: 0.08,
  tieFlap: 12,
  dragDelay: 0.06,
  idleWeight: 0.3,
  hoverScale: 1.02,
}

/** 각 단계의 시각은 인트로 시작부터의 초. 손 흔들기 동작은 CLICK의 설정을 함께 쓴다. */
export const INTRO = {
  enabled: true,
  riseTime: 0.5,
  depth: 1.2,
  startScale: 0.8,
  overshoot: 1.7,
  riseStretch: 0.6,
  shadowStart: 0.3,
  landStart: 0.5,
  landSquash: 1,
  tiltStart: 0.7,
  tiltTime: 0.6,
  tiltAngle: 8,
  waveStart: 0.9,
  idleWeight: 0,
  /** 캔버스가 이 비율 이상 보이면 시작한다. */
  visibleThreshold: 0.3,
}

/**
 * 화면의 색감. 레퍼런스(public/images/raccoon-ref.jpg)와 비교해 맞춘 값이다.
 * 톤 매핑은 NeutralToneMapping이고, 조명 색은 모두 흰색이다.
 */
export const LOOK_CONFIG = {
  exposure: 1.3,
  /** 스튜디오 환경 전체의 세기 */
  envIntensity: 2.3,
  ambient: 0.15,
  /** 환경에서 소프트박스가 없는 방향의 색. 중립 회색이다. */
  studioColor: '#6e6e6e',
  /** 정면 위 1개, 좌우 측면 2개 */
  softboxes: {
    front: { intensity: 1.2, position: [0, 2.2, 2.4] as Vec3, scale: [2.6, 1.4] as [number, number] },
    left: { intensity: 0.9, position: [-2.8, 0.7, 0.7] as Vec3, scale: [1.4, 2.4] as [number, number] },
    right: { intensity: 0.9, position: [2.8, 0.7, 0.7] as Vec3, scale: [1.4, 2.4] as [number, number] },
  },
  key: { intensity: 1.55, position: [0.4, 2.2, 2.4] as Vec3 },
  rim: { intensity: 0.4, position: [-0.8, 2.2, -2] as Vec3 },
  material: { metalness: 0, roughness: 0.85 },
  shadow: { opacity: 0.4, color: '#333333' },
}

/** 안무 타임라인 재생 설정 */
export const CHOREO = {
  speed: 1,
  /** 안무 재생 중의 idle 강도 */
  idleWeight: 0.2,
  /** 끝난 뒤 idle 강도가 1로 돌아오는 시간(초) */
  recoverTime: 0.3,
  /** 재생 중에 다시 시작할 때 직전 자세와 섞는 시간(초) */
  restartBlend: 0.15,
}
