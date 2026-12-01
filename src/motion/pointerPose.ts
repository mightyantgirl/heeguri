import { REST_POSITION } from './rig'
import type { PartName } from '../components/useRaccoonRefs'
import type { Offset, Offsets, Vec3 } from './types'

export interface PointerInput {
  /** 마지막 포인터 위치. 화면 기준 -1 ~ 1, 오른쪽과 위가 + */
  x: number
  y: number
  /** 마지막으로 움직이거나 터치한 시각(초) */
  movedAt: number
  /** 화면 밖으로 나간 시각(초). 안에 있으면 null */
  leftAt: number | null
  touch: boolean
}

export interface ReturnSettings {
  /** 마우스가 멈춘 뒤 복귀를 시작하기까지(초) */
  returnDelay: number
  /** 정면까지 돌아가는 데 걸리는 시간(초) */
  returnDuration: number
  /** 터치한 곳을 바라보는 시간(초) */
  touchHold: number
}

export interface AngleLimits {
  maxYaw: number
  maxPitchUp: number
  maxPitchDown: number
}

const clamp = (v: number, limit: number) => Math.min(limit, Math.max(-limit, v))
const smoothstep = (t: number) => t * t * (3 - 2 * t)

/** 지금 바라볼 정도. 1이면 포인터 위치 그대로, 0이면 정면 */
export function attention(input: PointerInput, now: number, s: ReturnSettings) {
  const hold = input.touch ? s.touchHold : s.returnDelay
  const idleStart = input.movedAt + hold
  // 화면 밖으로 나가면 기다리지 않고 바로 복귀를 시작한다.
  const start = input.leftAt === null ? idleStart : Math.min(idleStart, input.leftAt)
  const progress = Math.min(1, Math.max(0, (now - start) / Math.max(s.returnDuration, 1e-3)))
  return 1 - smoothstep(progress)
}

/** 포인터 위치를 머리 목표 각도(도)로 바꾼다. rotation X는 +가 아래를 보는 방향이다. */
export function targetAngles(input: PointerInput, amount: number, limits: AngleLimits) {
  const y = clamp(input.y, 1)
  return {
    yaw: clamp(input.x, 1) * limits.maxYaw * amount,
    pitch: -y * (y > 0 ? limits.maxPitchUp : limits.maxPitchDown) * amount,
  }
}

/** 최대 각도를 넘지 않게 자른다. pitch는 -가 위, +가 아래다. */
export function limitAngles(yaw: number, pitch: number, limits: AngleLimits) {
  return {
    yaw: clamp(yaw, limits.maxYaw),
    pitch: Math.min(limits.maxPitchDown, Math.max(-limits.maxPitchUp, pitch)),
  }
}

export interface Spring {
  value: number
  velocity: number
}

const STEP = 1 / 120

/** 감쇠 스프링. 프레임이 길어도 안정되도록 잘게 나눠 계산한다. */
export function stepSpring(spring: Spring, target: number, stiffness: number, damping: number, delta: number) {
  for (let left = delta; left > 0; left -= STEP) {
    const dt = Math.min(left, STEP)
    spring.velocity += (stiffness * (target - spring.value) - damping * spring.velocity) * dt
    spring.value += spring.velocity * dt
  }
  if (Math.abs(target - spring.value) < 1e-3 && Math.abs(spring.velocity) < 1e-2) {
    spring.value = target
    spring.velocity = 0
  }
}

/** 몸통 원점(바닥 중앙)을 중심으로 X → Y 순서의 회전(three.js의 XYZ 순서)을 점에 적용한다. */
function rotateWithBody([x, y, z]: Vec3, pitch: number, yaw: number): Vec3 {
  const rx = (pitch * Math.PI) / 180
  const ry = (yaw * Math.PI) / 180
  const x1 = x * Math.cos(ry) + z * Math.sin(ry)
  const z1 = -x * Math.sin(ry) + z * Math.cos(ry)
  return [x1, y * Math.cos(rx) - z1 * Math.sin(rx), y * Math.sin(rx) + z1 * Math.cos(rx)]
}

export interface FollowRatios {
  bodyRatio: number
  tailRatio: number
}

/**
 * yaw·pitch: 머리의 각도(도). 머리의 최종 각도가 이 값이라서 최대 각도 제한을 넘지 않는다.
 * 몸통에 붙은 파츠는 몸통 회전을 따라 위치와 각도를 함께 옮긴다. 발은 바닥에 고정한다.
 */
export function pointerPose(yaw: number, pitch: number, { bodyRatio, tailRatio }: FollowRatios): Offsets {
  const bodyPitch = pitch * bodyRatio
  const bodyYaw = yaw * bodyRatio

  const carried = (name: PartName, rotation: Vec3): Offset => {
    const rest = REST_POSITION[name]
    const moved = rotateWithBody(rest, bodyPitch, bodyYaw)
    return { position: [moved[0] - rest[0], moved[1] - rest[1], moved[2] - rest[2]], rotation }
  }
  const withBody: Vec3 = [bodyPitch, bodyYaw, 0]

  return {
    head: carried('head', [pitch, yaw, 0]),
    body: { rotation: withBody },
    arm_L: carried('arm_L', withBody),
    arm_R: carried('arm_R', withBody),
    tie: carried('tie', withBody),
    // 꼬리는 몸통을 따라가면서 반대 방향으로 아주 살짝 돈다.
    tail: carried('tail', [bodyPitch - pitch * tailRatio, bodyYaw - yaw * tailRatio, 0]),
  }
}
