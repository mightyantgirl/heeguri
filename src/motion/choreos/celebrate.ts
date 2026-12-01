/**
 * celebrate: 왼쪽 뒤 점프 → 오른쪽 뒤 점프 → 만세 흔들기 → 팔 내리기
 * 아래의 시각은 BASE_LENGTH(2.2초) 기준으로 적고, 마지막에 length 설정에 맞춰 전체를 늘린다.
 * 좌우는 화면 기준이다. 화면 오른쪽이 +X, 앞(카메라 쪽)이 +Z.
 * arm_L·foot_L은 화면 오른쪽에 있다.
 */
import { defineChoreography } from '../timeline'
import type { Choreography, Keyframe } from '../timeline'
import type { Vec3 } from '../types'
import type { ChoreographyDef } from './types'

/** 캐릭터 키(m). % 단위 설정값의 기준 */
const HEIGHT = 1

/** 점프 한 번의 구간(초): 준비 → 공중 → 착지 */
const PREP = 0.08
const AIR = 0.4
const LAND = 0.07
const JUMP = PREP + AIR + LAND
/** 착지 구간 안에서 가장 많이 눌리는 시점 */
const IMPACT = 0.035

const WAVE_START = JUMP * 2 + 0.04
const FINISH_EARLIEST = 1.9
const FINISH = 0.3
/** 시각을 적는 기준 길이(초) */
const BASE_LENGTH = 2.2
/** 두 점프 사이에 팔을 남겨 두는 비율. 많이 내리면 짧은 착지 구간에서 툭 떨어진다. */
const ARM_BETWEEN = 0.55

const params = {
  length: { value: 3.75, min: 2.2, max: 5, step: 0.05, label: '전체 길이(초)' },
  jumpHeight: { value: 15, min: 0, max: 25, step: 0.5, label: '점프 높이(키의 %)' },
  shift: { value: 4, min: 0, max: 10, step: 0.5, label: '좌우·뒤 이동(%)' },
  lean: { value: 5, min: 0, max: 20, step: 0.5, label: '기울기(°)' },
  armRaise: { value: 85, min: 0, max: 170, step: 1, label: '만세 팔 각도(°)' },
  footSpread: { value: 15, min: 0, max: 35, step: 1, label: '발 벌리기(°)' },
  fallRatio: { value: 1.22, min: 0.6, max: 2.5, step: 0.02, label: '하강/상승 시간비' },
  waveCount: { value: 4, min: 1, max: 8, step: 1, label: '흔드는 횟수' },
  // 흔들기 한 번과 지연 시간은 BASE_LENGTH 기준이라 length에 비례해 함께 늘어난다.
  wavePeriod: { value: 0.18, min: 0.1, max: 0.4, step: 0.01, label: '한 번 시간(2.2초 기준)' },
  waveWidth: { value: 25, min: 0, max: 60, step: 1, label: '흔드는 폭(°)' },
  bob: { value: 1, min: 0, max: 4, step: 0.1, label: '통통(키의 %)' },
  headUp: { value: 5, min: 0, max: 20, step: 0.5, label: '머리 들기(°)' },
  lag: { value: 0.06, min: 0, max: 0.15, step: 0.005, label: '꼬리·타이 지연(2.2초 기준)' },
  tailDroop: { value: 22, min: 0, max: 45, step: 1, label: '꼬리 처짐(°)' },
  tieDroop: { value: 0.1, min: 0, max: 0.3, step: 0.01, label: '타이 늘어짐' },
}

export type CelebrateParams = Record<keyof typeof params, number>

const Z: Vec3 = [0, 0, 0]

function build(p: CelebrateParams): Choreography {
  const rise = AIR / (1 + p.fallRatio)
  const height = (p.jumpHeight / 100) * HEIGHT
  const shift = (p.shift / 100) * HEIGHT

  const waveEnd = WAVE_START + p.waveCount * p.wavePeriod
  const finishStart = Math.max(FINISH_EARLIEST, waveEnd + 0.04)
  const duration = finishStart + FINISH

  const rootPosition: Keyframe[] = [[0, Z]]
  const bodyPosition: Keyframe[] = [[0, Z]]
  const bodyRotation: Keyframe[] = [[0, Z]]
  const bodyScale: Keyframe[] = [[0, Z]]
  const arm: Keyframe[] = [[0, Z]] // arm_L 기준(+ = 위). arm_R은 부호를 뒤집는다.
  const footL: Keyframe[] = [[0, Z]]
  const tail: Keyframe[] = [[0, Z]]
  const tie: Keyframe[] = [[0, Z]]
  const tieScale: Keyframe[] = [[0, Z]]

  const squash: Vec3 = [0.06, -0.1, 0.06]

  // 점프 1은 화면 왼쪽(-X), 점프 2는 오른쪽(+X). 둘 다 뒤(-Z)로 간다.
  ;[-1, 1].forEach((side, index) => {
    const start = index * JUMP
    const takeoff = start + PREP
    const apex = takeoff + rise
    const landing = takeoff + AIR
    const impact = landing + IMPACT
    const end = start + JUMP
    const fall = landing - apex
    // 진행 방향으로 기울기: rotation Z +면 위쪽이 화면 왼쪽으로 간다.
    const lean = -side * p.lean

    rootPosition.push(
      [takeoff, Z],
      [apex, [side * shift, height, -shift], 'easeOutCubic'],
      [landing, Z, 'easeInQuad'],
    )

    bodyScale.push(
      [takeoff, squash, 'easeOutCubic'],
      [takeoff + rise * 0.45, [-0.029, 0.06, -0.029], 'easeOutCubic'],
      [apex, [-0.01, 0.02, -0.01]],
      [landing, [-0.015, 0.03, -0.015], 'easeInQuad'],
      [impact, squash, 'easeOutCubic'],
      [end, Z, 'spring'],
    )
    bodyPosition.push([takeoff, [0, -0.012, 0], 'easeOutCubic'], [takeoff + rise * 0.4, Z, 'easeOutCubic'], [landing, Z])
    bodyPosition.push([impact, [0, -0.012, 0], 'easeOutCubic'], [end, Z, 'spring'])
    bodyRotation.push([takeoff, Z], [apex, [0, 0, lean], 'easeOutCubic'], [landing, Z, 'easeInQuad'])

    // 팔: 뛰며 만세. 첫 착지에서는 조금 내렸다가 다시 올리고, 두 번째 뒤에는 흔들기로 이어진다.
    arm.push([takeoff, [0, 0, index === 0 ? 0 : p.armRaise * ARM_BETWEEN]], [apex, [0, 0, p.armRaise], 'easeOutCubic'])
    arm.push([landing, [0, 0, p.armRaise * 0.9], 'easeInQuad'])
    if (index === 0) arm.push([end, [0, 0, p.armRaise * ARM_BETWEEN], 'easeInOutSine'])

    // 발: 공중에서 바깥으로 벌리고 착지 순간 모은다. foot_L(화면 오른쪽)은 +가 바깥이다.
    footL.push([takeoff, Z], [apex, [0, 0, p.footSpread], 'easeOutCubic'], [landing, Z, 'easeInQuad'])

    // 꼬리: 오를 때 끝이 처지고(rotation X -), 내려올 때 뒤늦게 들리며, 착지 충격에 한 번 더 처진다.
    // 좌우로는 진행 방향의 반대쪽에 남는다.
    const d = p.lag
    tail.push(
      [takeoff + d, Z],
      [takeoff + rise * 0.6 + d, [-p.tailDroop, side * 8, 0], 'easeOutCubic'],
      [apex + d, [-p.tailDroop * 0.35, side * 5, 0]],
      [apex + fall * 0.7 + d, [p.tailDroop * 0.55, -side * 4, 0]],
      [impact + d, [-p.tailDroop * 0.7, 0, 0], 'easeOutCubic'],
    )

    // 넥타이: 오를 때 아래로 늘어나고, 내려올 때 앞으로 들린다(rotation X -).
    tieScale.push(
      [takeoff + d, Z],
      [takeoff + rise * 0.6 + d, [0, p.tieDroop, 0], 'easeOutCubic'],
      [apex + d, [0, p.tieDroop * 0.2, 0]],
      [impact + d, [0, p.tieDroop * 0.5, 0], 'easeOutCubic'],
    )
    tie.push(
      [takeoff + d, Z],
      [takeoff + rise * 0.6 + d, [0, 0, -lean * 0.8], 'easeOutCubic'],
      [apex + d, [-3, 0, -lean * 0.4]],
      [apex + fall * 0.75 + d, [-14, 0, lean * 0.5]],
      [impact + d, [-2, 0, 0], 'easeOutCubic'],
    )
  })

  // 만세 흔들기: 위에서 아래로 폭만큼 내렸다가 올라온다. 설정 각도보다 높이 올라가지 않는다.
  const half = p.wavePeriod / 2
  arm.push([WAVE_START, [0, 0, p.armRaise], 'easeOutCubic'])
  bodyPosition.push([WAVE_START, Z])
  for (let i = 0; i < p.waveCount; i++) {
    const t = WAVE_START + i * p.wavePeriod
    arm.push([t + half, [0, 0, p.armRaise - p.waveWidth]], [t + p.wavePeriod, [0, 0, p.armRaise]])
    // 박자에 맞춘 통통: 팔이 한 번 오갈 때 몸이 한 번 떠올랐다 내려온다.
    bodyPosition.push([t + half, [0, (p.bob / 100) * HEIGHT, 0]], [t + p.wavePeriod, Z])
    // 꼬리와 넥타이는 같은 박자를 늦게 따라간다.
    tail.push([t + half + p.lag, [-p.tailDroop * 0.3, 0, 0]], [t + p.wavePeriod + p.lag, [p.tailDroop * 0.12, 0, 0]])
    tieScale.push([t + half + p.lag, [0, p.tieDroop * 0.25, 0]], [t + p.wavePeriod + p.lag, Z])
    tie.push([t + half + p.lag, [-4, 0, 0]], [t + p.wavePeriod + p.lag, Z])
  }

  // 마무리: 팔을 내리며 기본 포즈를 살짝 지나쳤다가 돌아온다.
  arm.push([finishStart, [0, 0, p.armRaise]], [duration, Z, 'easeOutBack'])

  const head: Keyframe[] = [
    [0, Z],
    [JUMP * 2 - LAND, Z],
    [WAVE_START + 0.08, [-p.headUp, 0, 0], 'easeOutCubic'], // rotation X -가 위를 보는 방향
    [finishStart, [-p.headUp, 0, 0]],
    [duration, Z],
  ]

  for (const keys of [rootPosition, bodyPosition, bodyRotation, bodyScale, footL, tail, tie, tieScale]) {
    const [lastTime] = keys[keys.length - 1]
    if (lastTime < duration) keys.push([duration, Z, 'spring'])
  }

  const negateZ = (keys: Keyframe[]): Keyframe[] => keys.map(([t, [x, y, z], ease]) => [t, [x, y, z ? -z : 0], ease])

  // 흔드는 횟수를 늘리면 duration이 늘고, 같은 비율로 전체 시간도 늘어난다.
  const stretch = p.length / BASE_LENGTH
  const retime = (keys: Keyframe[]): Keyframe[] => keys.map(([t, value, ease]) => [t * stretch, value, ease])
  for (const keys of [rootPosition, bodyPosition, bodyRotation, bodyScale, head, arm, footL, tail, tie, tieScale]) {
    keys.splice(0, keys.length, ...retime(keys))
  }

  return defineChoreography({
    name: 'celebrate',
    duration: duration * stretch,
    carryBody: true,
    jointPivots: true,
    // 만세(150°)와 마무리의 오버슈트는 평소의 팔 제한을 넘는다.
    ignoreLimits: true,
    tracks: {
      root: { position: rootPosition },
      body: { position: bodyPosition, rotation: bodyRotation, scale: bodyScale },
      head: { rotation: head },
      arm_L: { rotation: arm },
      arm_R: { rotation: negateZ(arm) },
      foot_L: { rotation: footL },
      foot_R: { rotation: negateZ(footL) },
      tail: { rotation: tail },
      tie: { rotation: tie, scale: tieScale },
    },
    // 표정 텍스처가 아직 없어 화면에는 반영되지 않는다.
    face: [
      [0.05 * stretch, 'smile'],
      [2.1 * stretch, 'normal'],
    ],
  })
}

export const celebrate: ChoreographyDef = {
  name: 'celebrate',
  params,
  build: (values) => build(values as CelebrateParams),
}
