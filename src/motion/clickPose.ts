import { REST_POSITION, TIE_KNOT } from './rig'
import { clamp01, landingBounce, mix, smooth, squashedBody, waveArm } from './shared'
import type { Offsets, Vec3 } from './types'

export interface ClickSettings {
  /** 단계별 시간(초) */
  prepTime: number
  airTime: number
  landTime: number
  waveTime: number
  /** 점프만 다시 할 때, 착지 뒤 튕김이 가라앉는 시간(초) */
  settleTime: number
  jumpHeight: number
  /** 스쿼시·스트레치 전체 배율 */
  squashStrength: number
  /** 1일 때 몸통 scale 변화량 */
  squashY: number
  squashXZ: number
  stretchY: number
  stretchXZ: number
  /** 착지 스쿼시는 준비 스쿼시의 몇 배인지 */
  landSquash: number
  /** 준비 때 몸이 내려가는 거리 */
  sink: number
  stiffness: number
  damping: number
  /** 점프 중 양팔을 올리는 각도(도) */
  armRaise: number
  waveCount: number
  /** 손 흔들 때 arm_R을 올리는 각도와 좌우 폭(도) */
  waveLift: number
  waveAngle: number
  nodAngle: number
  tailDroop: number
  /** 점프 중 넥타이가 아래로 늘어지는 비율과 착지 때 앞으로 들리는 각도(도) */
  tieDroop: number
  tieFlap: number
  /** 꼬리와 넥타이가 늦게 반응하는 시간(초) */
  dragDelay: number
}

/** 준비 → 점프 → 착지 → (손 흔들기 또는 가라앉기)의 경계 시각 */
export function clickTimeline(s: ClickSettings, jumpOnly: boolean) {
  const takeoff = s.prepTime
  const landing = takeoff + s.airTime
  const landed = landing + s.landTime
  const end = landed + (jumpOnly ? s.settleTime : s.waveTime)
  return { takeoff, landing, landed, end }
}

/** -1은 준비 스쿼시, +1은 점프 스트레치, 착지는 -landSquash */
function deformAmount(t: number, s: ClickSettings) {
  const { takeoff, landing } = clickTimeline(s, false)
  if (t < takeoff) return -smooth(t / takeoff)
  if (t < landing) {
    const p = (t - takeoff) / s.airTime
    return p < 0.3 ? mix(-1, 1, smooth(p / 0.3)) : mix(1, 0.3, smooth((p - 0.3) / 0.7))
  }
  // 착지: 짧게 눌린 뒤 스프링으로 튕기며 돌아온다.
  return landingBounce(t - landing, 0.3, s.landSquash, s.landTime * 0.35, s.stiffness, s.damping)
}

function jumpHeight(t: number, s: ClickSettings) {
  const p = clamp01((t - s.prepTime) / s.airTime)
  return s.jumpHeight * 4 * p * (1 - p)
}

/** 꼬리·넥타이가 끌리는 정도. +는 아래로 처짐. 착지 뒤에는 스프링처럼 흔들리다 멈춘다. */
function drag(t: number, s: ClickSettings) {
  const q = (t - s.prepTime - s.dragDelay) / s.airTime
  if (q <= 0) return 0
  if (q < 1) return Math.sin(Math.PI * q)
  const since = (q - 1) * s.airTime
  const decay = s.damping / 2
  const w = Math.sqrt(Math.max(s.stiffness - decay * decay, 1))
  // 처질 때의 속도를 이어받는다.
  return (Math.PI / (s.airTime * w)) * -Math.exp(-decay * since) * Math.sin(w * since)
}

/** t: click 상태에 들어온 뒤 지난 시간(초) */
export function clickPose(t: number, s: ClickSettings, jumpOnly: boolean): Offsets {
  const { takeoff, landing, landed, end } = clickTimeline(s, jumpOnly)
  // 마지막 0.12초에 남은 흔들림을 0으로 모아 idle로 넘어갈 때 튀지 않게 한다.
  const fade = 1 - smooth((t - (end - 0.12)) / 0.12)

  const amount = deformAmount(t, s) * s.squashStrength * fade
  const sink = t < takeoff ? s.sink * smooth(t / takeoff) : s.sink * (1 - smooth((t - takeoff) / (s.airTime * 0.3)))
  const { offsets, scale: bodyScale, delta: bodyDelta } = squashedBody(amount, s, sink)

  // 팔: 뛰어오르며 올리고 착지하며 내린다. arm_L은 +, arm_R은 -가 올리기.
  const raised = smooth((t - takeoff) / (s.airTime * 0.45))
  const lowering = smooth((t - landing) / s.landTime)
  const armL = s.armRaise * raised * (1 - lowering)
  let armR = armL

  if (!jumpOnly) {
    // 오른팔은 완전히 내리지 않고 손 흔드는 높이로 이어진다.
    const u = clamp01((t - landed) / s.waveTime)
    armR = waveArm(u, mix(s.armRaise * raised, s.waveLift, lowering), s)
  }

  // 머리: 착지에 맞춰 한 번 끄덕인다. rotation X +가 숙이는 방향이다.
  const nodProgress = clamp01((t - landing) / 0.3)
  const nod = s.nodAngle * Math.sin(Math.PI * nodProgress) * fade

  const dragged = drag(t, s) * fade
  // 착지 뒤 아래로 가던 넥타이가 앞으로 들린다. rotation X -가 앞쪽이다.
  const flap = -s.tieFlap * Math.max(0, -dragged)
  const stretch = s.tieDroop * Math.max(0, dragged)

  // 넥타이: 매듭을 중심으로 늘이고 돌린 뒤, 몸통 scale을 적용한다.
  const rest = REST_POSITION.tie
  const rad = (flap * Math.PI) / 180
  const dy = (rest[1] - TIE_KNOT[1]) * (1 + stretch)
  const dz = rest[2] - TIE_KNOT[2]
  const tiePoint: Vec3 = [
    rest[0],
    TIE_KNOT[1] + dy * Math.cos(rad) - dz * Math.sin(rad),
    TIE_KNOT[2] + dy * Math.sin(rad) + dz * Math.cos(rad),
  ]

  return {
    ...offsets,
    root: { position: [0, jumpHeight(t, s), 0] },
    head: { ...offsets.head, rotation: [nod, 0, 0] },
    arm_L: { ...offsets.arm_L, rotation: [0, 0, armL] },
    arm_R: { ...offsets.arm_R, rotation: [0, 0, -armR] },
    // rotation X -가 꼬리 끝이 내려가는 방향이다.
    tail: { ...offsets.tail, rotation: [-s.tailDroop * dragged, 0, 0] },
    tie: {
      position: [
        tiePoint[0] * bodyScale[0] - rest[0],
        tiePoint[1] * bodyScale[1] - rest[1] - sink,
        tiePoint[2] * bodyScale[2] - rest[2],
      ],
      rotation: [flap, 0, 0],
      scale: [bodyDelta[0], bodyScale[1] * (1 + stretch) - 1, bodyDelta[2]],
    },
  }
}
