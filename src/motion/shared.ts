/** 클릭 반응과 인트로가 함께 쓰는 계산 */
import { REST_POSITION, followBodyScale } from './rig'
import type { Offsets, Vec3 } from './types'

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
export const smooth = (v: number) => {
  const t = clamp01(v)
  return t * t * (3 - 2 * t)
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** 1에서 속도 0으로 놓은 감쇠 스프링의 위치. 시간 t로 바로 계산한다. */
export function springRelease(t: number, stiffness: number, damping: number) {
  if (t <= 0) return 1
  const decay = damping / 2
  const w = Math.sqrt(Math.max(stiffness - decay * decay, 1))
  return Math.exp(-decay * t) * (Math.cos(w * t) + (decay / w) * Math.sin(w * t))
}

/** from에서 -depth까지 짧게 눌린 뒤 스프링으로 튕기며 0으로 돌아온다. since는 착지 후 시간(초) */
export function landingBounce(
  since: number,
  from: number,
  depth: number,
  attack: number,
  stiffness: number,
  damping: number,
) {
  if (since < attack) return mix(from, -depth, smooth(since / attack))
  return -depth * springRelease(since - attack, stiffness, damping)
}

export interface SquashShape {
  /** 눌림·늘어남 정도가 1일 때의 몸통 scale 변화량 */
  squashY: number
  squashXZ: number
  stretchY: number
  stretchXZ: number
}

/**
 * amount: -는 스쿼시, +는 스트레치
 * 몸통에 붙은 파츠(머리, 팔, 꼬리, 넥타이)를 함께 옮긴 offset을 만든다. 발은 포함하지 않는다.
 */
export function squashedBody(amount: number, shape: SquashShape, sink = 0) {
  const y = amount * (amount < 0 ? shape.squashY : shape.stretchY)
  const xz = -amount * (amount < 0 ? shape.squashXZ : shape.stretchXZ)
  const scale: Vec3 = [1 + xz, 1 + y, 1 + xz]
  const delta: Vec3 = [xz, y, xz]

  const carried = (point: Vec3): Vec3 => {
    const [dx, dy, dz] = followBodyScale(point, scale)
    return [dx, dy - sink, dz]
  }

  const offsets = {
    body: { position: [0, -sink, 0] as Vec3, scale: delta },
    head: { position: carried(REST_POSITION.head) },
    arm_L: { position: carried(REST_POSITION.arm_L) },
    arm_R: { position: carried(REST_POSITION.arm_R) },
    tail: { position: carried(REST_POSITION.tail) },
    tie: { position: carried(REST_POSITION.tie), scale: delta },
  } satisfies Offsets

  return { offsets, scale, delta }
}

export interface WaveSettings {
  waveTime: number
  waveCount: number
  /** 손을 올리는 각도와 좌우 폭(도) */
  waveLift: number
  waveAngle: number
}

/**
 * 손 흔들기에서 arm_R을 올리는 각도(도, + = 위).
 * u: 손 흔들기 진행률(0~1), lift: 지금 팔을 올려 둔 높이
 */
export function waveArm(u: number, lift: number, s: WaveSettings) {
  const down = smooth((u - 0.8) / 0.2)
  // 좌우 흔들기: 마지막 한 번은 점점 작아진다.
  const v = clamp01((u - 0.05) / 0.8)
  const lastStart = 1 - 1 / s.waveCount
  const envelope = v < lastStart ? 1 : 1 - smooth((v - lastStart) * s.waveCount)
  return (lift + s.waveAngle * Math.sin(2 * Math.PI * s.waveCount * v) * envelope) * (1 - down)
}
