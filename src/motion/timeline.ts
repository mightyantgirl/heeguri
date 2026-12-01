/**
 * 키프레임 타임라인. 화면(React, three.js)과 무관한 순수 계산이라
 * 실시간 재생과 프레임 단위 렌더가 같은 결과를 낸다.
 */
import { applyJointPivots, carryWithBody } from './carry'
import { Z_LIMITS, BASE_ROTATION } from './config'
import { mix, springRelease } from './shared'
import type { Offset, Offsets, TargetName, Vec3 } from './types'

// ---- 이징 -----------------------------------------------------------------

export type Ease =
  | 'linear'
  | 'easeOutCubic'
  | 'easeInQuad'
  | 'easeInOutSine'
  | 'easeOutBack'
  | 'spring'
  /** overshoot이 클수록 목표를 많이 지나친다. 기본 1.70158(약 10%) */
  | { type: 'easeOutBack'; overshoot: number }
  /** 구간 길이를 1로 본 스프링. damping이 작을수록 많이 튕긴다. */
  | { type: 'spring'; stiffness: number; damping: number }

const BACK_OVERSHOOT = 1.70158
const SPRING = { stiffness: 150, damping: 12 }

const easeOutBack = (p: number, s: number) => 1 + (s + 1) * (p - 1) ** 3 + s * (p - 1) ** 2

/** 스프링 근사. 남은 진동을 (1 - p³)으로 줄여 구간 끝에서 정확히 1이 되게 한다. */
const spring = (p: number, stiffness: number, damping: number) => 1 - springRelease(p, stiffness, damping) * (1 - p ** 3)

/** p: 구간 진행률(0~1). 결과는 0에서 시작해 1에서 끝나며, 중간에는 1을 넘을 수 있다. */
export function applyEase(ease: Ease, p: number): number {
  if (p <= 0) return 0
  if (p >= 1) return 1
  if (typeof ease === 'object') {
    return ease.type === 'easeOutBack' ? easeOutBack(p, ease.overshoot) : spring(p, ease.stiffness, ease.damping)
  }
  switch (ease) {
    case 'linear':
      return p
    case 'easeOutCubic':
      return 1 - (1 - p) ** 3
    case 'easeInQuad':
      return p * p
    case 'easeInOutSine':
      return 0.5 - 0.5 * Math.cos(Math.PI * p)
    case 'easeOutBack':
      return easeOutBack(p, BACK_OVERSHOOT)
    case 'spring':
      return spring(p, SPRING.stiffness, SPRING.damping)
  }
}

// ---- 데이터 형식 -------------------------------------------------------------

/**
 * [시각(초), 값, 이징]
 * 이징은 "직전 키에서 이 키까지" 가는 구간에 적용한다. 생략하면 easeInOutSine.
 */
export type Keyframe = [time: number, value: Vec3, ease?: Ease]

export type Channel = 'position' | 'rotation' | 'scale'
const CHANNELS: Channel[] = ['position', 'rotation', 'scale']

/** 값은 모두 기본 포즈에 더하는 offset이다. rotation은 도, scale은 0이 변화 없음 */
export type Track = Partial<Record<Channel, Keyframe[]>>

/** [시각(초), 표정 이름]. 다음 항목까지 유지한다. */
export type FaceKeyframe = [time: number, face: string]

export interface Choreography {
  name: string
  /** 전체 길이(초) */
  duration: number
  tracks: Partial<Record<TargetName, Track>>
  face?: FaceKeyframe[]
  /** 머리·팔·꼬리·넥타이가 body의 움직임을 따라온다. */
  carryBody?: boolean
  /** 발과 넥타이를 원점(바닥)이 아니라 관절 중심으로 돌리고 늘린다. */
  jointPivots?: boolean
  /** 팔 회전 제한(Z_LIMITS)을 이 안무에서만 풀어 준다. */
  ignoreLimits?: boolean
  /**
   * 마지막 이 시간(초) 동안 idle 강도를 1까지 올려, 끝나는 순간 idle과 이어지게 한다.
   * 없으면 끝난 뒤에 복귀 시간에 걸쳐 올린다.
   */
  idleBlendOut?: number
}

const DEFAULT_EASE: Ease = 'easeInOutSine'
const EPSILON = 1e-6
const isZero = (v: Vec3) => v.every((x) => Math.abs(x) < EPSILON)

/**
 * 안무를 검사해 돌려준다. 모든 트랙은 0초에 [0,0,0]으로 시작해 [0,0,0]으로 끝나야 한다.
 * 그래야 기본 포즈에서 시작하고 끝나서 idle과 이어진다.
 */
export function defineChoreography(choreography: Choreography): Choreography {
  const { name, duration, tracks, face = [] } = choreography
  const fail = (message: string): never => {
    throw new Error(`안무 "${name}": ${message}`)
  }
  if (!(duration > 0)) fail('duration은 0보다 커야 합니다.')

  for (const [target, track] of Object.entries(tracks) as [TargetName, Track][]) {
    for (const channel of CHANNELS) {
      const keys = track[channel]
      if (!keys) continue
      const where = `${target}.${channel}`
      if (keys.length < 2) fail(`${where}: 키가 2개 이상 필요합니다.`)
      keys.forEach(([time, value], i) => {
        if (!Number.isFinite(time) || !value.every(Number.isFinite)) fail(`${where}: 숫자가 아닌 값이 있습니다.`)
        if (i > 0 && time <= keys[i - 1][0]) fail(`${where}: 시각은 커지는 순서여야 합니다. (${time}초)`)
        if (time > duration + EPSILON) fail(`${where}: ${time}초는 duration ${duration}초를 넘습니다.`)
      })
      const [first, last] = [keys[0], keys[keys.length - 1]]
      if (first[0] !== 0 || !isZero(first[1])) fail(`${where}: 첫 키는 [0, [0, 0, 0]]이어야 합니다.`)
      if (!isZero(last[1])) fail(`${where}: 마지막 키 값은 [0, 0, 0]이어야 합니다.`)

      // 회전 제한이 있는 파츠: 넘는 값은 화면에서 잘리므로 미리 알린다.
      const limit = target === 'root' || choreography.ignoreLimits ? undefined : Z_LIMITS[target]
      if (channel === 'rotation' && limit && target !== 'root') {
        const base = BASE_ROTATION[target]?.[2] ?? 0
        for (const [time, value] of keys) {
          const z = base + value[2]
          if (z < limit.min - EPSILON || z > limit.max + EPSILON) {
            fail(`${where}: ${time}초의 z는 최종 ${z}°라서 허용 범위(${limit.min}~${limit.max}°)를 넘습니다.`)
          }
        }
      }
    }
  }

  face.forEach(([time], i) => {
    if (time < 0 || time > duration) fail(`face: ${time}초가 범위를 벗어났습니다.`)
    if (i > 0 && time < face[i - 1][0]) fail('face: 시각 순서가 맞지 않습니다.')
  })

  return choreography
}

// ---- 샘플링 ----------------------------------------------------------------

function sampleChannel(keys: Keyframe[], t: number): Vec3 {
  if (t <= keys[0][0]) return [...keys[0][1]]
  for (let i = 1; i < keys.length; i++) {
    const [time, value, ease = DEFAULT_EASE] = keys[i]
    if (t > time) continue
    const [fromTime, from] = keys[i - 1]
    const k = applyEase(ease, (t - fromTime) / (time - fromTime))
    return [mix(from[0], value[0], k), mix(from[1], value[1], k), mix(from[2], value[2], k)]
  }
  return [...keys[keys.length - 1][1]]
}

/** 시각 t(초)의 파츠별 offset. t는 0~duration으로 자른다. */
export function sampleChoreography(choreography: Choreography, t: number): Offsets {
  const { duration, tracks } = choreography
  const time = Math.min(duration, Math.max(0, t))
  const out: Offsets = {}
  for (const [target, track] of Object.entries(tracks) as [TargetName, Track][]) {
    const offset: Offset = {}
    for (const channel of CHANNELS) {
      const keys = track[channel]
      if (keys) offset[channel] = sampleChannel(keys, time)
    }
    out[target] = offset
  }
  const pivoted = choreography.jointPivots ? applyJointPivots(out) : out
  return choreography.carryBody ? carryWithBody(pivoted) : pivoted
}

/** 시각 t의 표정 이름. 아직 지정되지 않았으면 null */
export function sampleFace({ face = [] }: Choreography, t: number): string | null {
  let current: string | null = null
  for (const [time, name] of face) {
    if (time > t + EPSILON) break
    current = name
  }
  return current
}

// ---- 렌더링용: 시각을 직접 지정 -------------------------------------------------

/** 0번 프레임(0초)부터 마지막 프레임(duration)까지의 수 */
export const frameCount = ({ duration }: Choreography, fps: number) => Math.ceil(duration * fps - EPSILON) + 1

/** 프레임 번호의 시각(초). 마지막 프레임은 duration에 맞춘다. */
export const frameTime = ({ duration }: Choreography, frame: number, fps: number) =>
  Math.min(duration, Math.max(0, frame / fps))

// ---- 실시간 재생 ------------------------------------------------------------

export interface PlayOptions {
  /** 끝까지 재생했을 때 한 번 부른다. 중간에 멈추면 부르지 않는다. */
  onComplete?: () => void
}

export function createPlayer() {
  let current: Choreography | null = null
  let time = 0
  let done: PlayOptions['onComplete']

  return {
    play(choreography: Choreography, { onComplete }: PlayOptions = {}) {
      current = choreography
      time = 0
      done = onComplete
    },
    stop() {
      current = null
      done = undefined
    },
    /** delta(초)만큼 진행하고 지금의 offset과 표정을 돌려준다. 재생 중이 아니면 비어 있다. */
    update(delta: number): { offsets: Offsets; face: string | null } {
      if (!current) return { offsets: {}, face: null }
      const playing = current
      time = Math.min(playing.duration, time + Math.max(0, delta))
      const result = { offsets: sampleChoreography(playing, time), face: sampleFace(playing, time) }
      if (time >= playing.duration) {
        const complete = done
        current = null
        done = undefined
        complete?.() // 안에서 다음 안무를 play()해도 되도록 마지막에 부른다.
      }
      return result
    },
    get playing() {
      return current !== null
    },
    get time() {
      return time
    },
    get choreography() {
      return current
    },
  }
}
