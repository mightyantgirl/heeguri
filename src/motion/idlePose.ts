import { REST_POSITION, TIE_KNOT, followBodyScale as follow } from './rig'
import type { Offsets, Vec3 } from './types'

export interface IdleSettings {
  /** 숨쉬기 강도. 1이면 scale Y 1.00 ~ 1 + breathAmount */
  breathStrength: number
  breathAmount: number
  breathPeriod: number
  /** 머리가 숨쉬기보다 늦는 시간(초) */
  headDelay: number
  /** 갸웃 각도(도) */
  headTilt: number
  /** 꼬리 좌우 각도(도) */
  tailWidth: number
  tailPeriod: number
  /** 꼬리가 머리보다 더 늦는 시간(초) */
  tailDelay: number
  /** 넥타이 각도(도) */
  tieSway: number
  /** 넥타이가 몸통보다 늦는 시간(초) */
  tieDelay: number
  /** 팔 각도(도). 기본 포즈에서 올라가는 방향으로 0 ~ 2배 */
  armSway: number
}

const TAU = Math.PI * 2

/** 0(날숨) ~ 1(들숨) */
const breathWave = (time: number, period: number) => 0.5 - 0.5 * Math.cos((TAU * time) / period)

/** 몸통 scale. Y가 늘면 X·Z를 줄여 부피를 유지한다. */
function bodyScale(time: number, s: IdleSettings): Vec3 {
  const y = 1 + s.breathAmount * s.breathStrength * breathWave(time, s.breathPeriod)
  const xz = 1 / Math.sqrt(y)
  return [xz, y, xz]
}

/**
 * time: 전체 속도를 반영한 idle 시계(초)
 * tailTime: 꼬리 속도까지 반영한 시계(초)
 * 발은 반환하지 않으므로 바닥에 고정된다.
 */
export function idlePose(time: number, tailTime: number, s: IdleSettings): Offsets {
  const body = bodyScale(time, s)

  // 머리: 늦은 숨쉬기를 따라 위아래로, 숨 두 번에 한 번 좌우로 갸웃
  const headBody = bodyScale(time - s.headDelay, s)
  const headTilt = s.headTilt * Math.sin((TAU * (time - s.headDelay)) / (s.breathPeriod * 2))

  const tailAngle = s.tailWidth * Math.sin((TAU * (tailTime - s.headDelay - s.tailDelay)) / s.tailPeriod)

  // 넥타이: 매듭을 중심으로 돌린 뒤, 몸통과 같은 scale을 적용해 배에 붙여 둔다.
  const tieAngle = s.tieSway * Math.sin((TAU * (time - s.tieDelay)) / s.breathPeriod)
  const rad = (tieAngle * Math.PI) / 180
  const rest = REST_POSITION.tie
  const dx = rest[0] - TIE_KNOT[0]
  const dy = rest[1] - TIE_KNOT[1]
  const swung: Vec3 = [
    TIE_KNOT[0] + dx * Math.cos(rad) - dy * Math.sin(rad),
    TIE_KNOT[1] + dx * Math.sin(rad) + dy * Math.cos(rad),
    rest[2],
  ]

  // 팔: 기본 포즈가 회전 하한이라 올라가는 쪽으로만 움직인다. arm_L은 +, arm_R은 -가 올리기.
  const arm = s.armSway * (1 - Math.cos((TAU * (time - s.headDelay)) / s.breathPeriod))

  const bodyDelta: Vec3 = [body[0] - 1, body[1] - 1, body[2] - 1]

  return {
    body: { scale: bodyDelta },
    head: { position: follow(REST_POSITION.head, headBody), rotation: [0, 0, headTilt] },
    tail: { position: follow(REST_POSITION.tail, body), rotation: [0, tailAngle, 0] },
    tie: {
      position: [swung[0] * body[0] - rest[0], swung[1] * body[1] - rest[1], swung[2] * body[2] - rest[2]],
      rotation: [0, 0, tieAngle],
      scale: bodyDelta,
    },
    arm_L: { position: follow(REST_POSITION.arm_L, body), rotation: [0, 0, arm] },
    arm_R: { position: follow(REST_POSITION.arm_R, body), rotation: [0, 0, -arm] },
  }
}
