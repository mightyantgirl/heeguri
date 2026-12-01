import { clamp01, landingBounce, smooth, squashedBody, waveArm } from './shared'
import type { SquashShape, WaveSettings } from './shared'
import type { Offsets, Vec3 } from './types'

export interface IntroSettings {
  /** 아래에서 올라와 착지하기까지(초) */
  riseTime: number
  /** 시작할 때 바닥 아래로 내려가 있는 거리 */
  depth: number
  startScale: number
  /** 클수록 바닥 위로 높이 지나쳤다가 내려온다. */
  overshoot: number
  riseStretch: number
  shadowStart: number
  landStart: number
  landSquash: number
  tiltStart: number
  tiltTime: number
  tiltAngle: number
  waveStart: number
}

/** 손 흔들기와 몸통 모양·착지 스프링은 click의 설정을 그대로 쓴다. */
export type IntroShared = SquashShape & WaveSettings & { stiffness: number; damping: number }

const LAND_ATTACK = 0.06
/** 착지 튕김이 가라앉는 데 두는 시간 */
const LAND_SETTLE = 0.4

export const introDuration = (s: IntroSettings, shared: IntroShared) =>
  Math.max(s.waveStart + shared.waveTime, s.tiltStart + s.tiltTime, s.landStart + LAND_SETTLE)

/** 목표를 지나쳤다가 속도 0으로 돌아오는 곡선. p=0이면 0, p=1이면 1 */
const easeOutBack = (p: number, overshoot: number) => 1 + (overshoot + 1) * (p - 1) ** 3 + overshoot * (p - 1) ** 2
const easeOutCubic = (p: number) => 1 - (1 - p) ** 3

/** 그림자의 진하기(0~1). shadowStart에 나타나기 시작해 착지에 맞춰 다 보인다. */
export function introShadow(t: number, s: IntroSettings) {
  return smooth((t - s.shadowStart) / Math.max(s.riseTime - s.shadowStart, 0.05))
}

/** t: 인트로를 시작한 뒤 지난 시간(초). 0이면 화면 아래에 숨은 자세다. */
export function introPose(t: number, s: IntroSettings, shared: IntroShared): Offsets {
  const end = introDuration(s, shared)
  const fade = 1 - smooth((t - (end - 0.12)) / 0.12)

  const p = clamp01(t / s.riseTime)
  const y = -s.depth * (1 - easeOutBack(p, s.overshoot))
  const scale = (s.startScale - 1) * (1 - easeOutCubic(p))

  // 올라오는 동안 살짝 늘어나고, 착지하면 눌렸다가 튕긴다.
  const since = t - s.landStart
  const amount =
    since < 0
      ? s.riseStretch * Math.sin(Math.PI * clamp01(p / 0.7))
      : landingBounce(since, 0, s.landSquash, LAND_ATTACK, shared.stiffness, shared.damping) * fade
  const { offsets } = squashedBody(amount, shared)

  // 갸웃: 기울였다가 잠깐 머문 뒤 돌아온다.
  const q = clamp01((t - s.tiltStart) / s.tiltTime)
  const tilt = s.tiltAngle * smooth(q / 0.35) * (1 - smooth((q - 0.65) / 0.35))

  // 손 흔들기: click과 같은 동작. 여기서는 내린 팔에서 올라가며 시작한다.
  const u = clamp01((t - s.waveStart) / shared.waveTime)
  const wave = waveArm(u, shared.waveLift * smooth(u / 0.2), shared)

  const root: { position: Vec3; scale: Vec3 } = { position: [0, y, 0], scale: [scale, scale, scale] }

  return {
    ...offsets,
    root,
    head: { ...offsets.head, rotation: [0, 0, tilt] },
    arm_R: { ...offsets.arm_R, rotation: [0, 0, -wave] },
  }
}
