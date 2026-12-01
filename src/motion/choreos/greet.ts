/**
 * greet: 왼쪽으로 기울이며 팔 들기 → 손 흔들기 → 복귀
 * 좌우는 화면 기준이다. 들어 올리는 팔은 캐릭터의 오른팔(arm_R, 화면 왼쪽)이다.
 * rotation Z: +면 위쪽이 화면 왼쪽으로 기운다. arm_R은 -가 올리기, arm_L은 +가 올리기.
 */
import { BASE_ROTATION } from '../config'
import { JOINT_PIVOT } from '../rig'
import { defineChoreography } from '../timeline'
import type { Choreography, Keyframe } from '../timeline'
import type { Vec3 } from '../types'
import type { ChoreographyDef } from './types'

const RAISE_END = 0.4
const RETURN_EARLIEST = 1.2
const RETURN = 0.6

/** 기본 포즈의 팔이 수직으로 늘어뜨린 상태에서 벌어진 각도. 어깨 높이가 90°다. */
const BASE_FROM_HANGING = 90 - Math.abs(BASE_ROTATION.arm_R?.[2] ?? 0)

const params = {
  lean: { value: 8, min: 0, max: 20, step: 0.5, label: '몸 기울기(°)' },
  headExtra: { value: 4, min: 0, max: 15, step: 0.5, label: '머리 추가 기울기(°)' },
  armHeight: { value: 105, min: 60, max: 180, step: 1, label: '팔 높이(°, 90=어깨)' },
  waveCount: { value: 3, min: 1, max: 6, step: 1, label: '흔드는 횟수' },
  waveWidth: { value: 20, min: 0, max: 50, step: 1, label: '흔드는 폭(°)' },
  wavePeriod: { value: 0.25, min: 0.15, max: 0.6, step: 0.01, label: '한 번 시간(초)' },
  headNod: { value: 2, min: 0, max: 8, step: 0.25, label: '머리 까딱(°)' },
  headDelay: { value: 0.08, min: 0, max: 0.15, step: 0.005, label: '머리 지연(초)' },
  otherArm: { value: 10, min: 0, max: 30, step: 1, label: '반대 팔 몸 쪽(°)' },
  tailSwing: { value: 14, min: 0, max: 35, step: 1, label: '꼬리 반대(°)' },
  bounce: { value: 0.02, min: 0, max: 0.08, step: 0.002, label: '복귀 반동(scale Y)' },
  idleBlendOut: { value: 0.3, min: 0, max: 0.6, step: 0.05, label: 'idle 되살리기(초)' },
}

export type GreetParams = Record<keyof typeof params, number>

const Z: Vec3 = [0, 0, 0]
const rz = (degrees: number): Vec3 => [0, 0, degrees]

function build(p: GreetParams): Choreography {
  const waveEnd = RAISE_END + p.waveCount * p.wavePeriod
  const returnStart = Math.max(RETURN_EARLIEST, waveEnd + 0.05)
  const duration = returnStart + RETURN

  const raise = p.armHeight - BASE_FROM_HANGING // 기본 포즈에서 올리는 양
  const half = p.waveWidth / 2

  // 흔들기 키: 가운데 → 위 끝 → 아래 끝 → … → 가운데. 끝에서 끝까지가 반 주기다.
  const swings: [time: number, direction: number][] = []
  for (let i = 0; i < p.waveCount * 2; i++) {
    swings.push([RAISE_END + p.wavePeriod / 4 + (i * p.wavePeriod) / 2, i % 2 === 0 ? 1 : -1])
  }
  swings.push([waveEnd, 0])

  const waveArm: Keyframe[] = [
    [0, Z],
    [RAISE_END, rz(-raise), 'easeOutBack'],
    ...swings.map(([t, d]): Keyframe => [t, rz(-(raise + d * half))]),
    [returnStart, rz(-raise)],
    [duration, Z, 'easeInOutSine'],
  ]

  // 머리: 몸의 기울기에 더해 늦게 더 기울고, 손과 반대 방향으로 까딱한다.
  // 손이 위로 갈 때 arm_R은 -로 돌므로 머리는 +로 돈다.
  const d = p.headDelay
  const head: Keyframe[] = [
    [0, Z],
    ...(d > 0 ? [[d, Z] as Keyframe] : []),
    [RAISE_END + d, rz(p.headExtra), 'easeOutCubic'],
    ...swings.map(([t, direction]): Keyframe => [t + d, rz(p.headExtra + direction * p.headNod)]),
    [returnStart + d, rz(p.headExtra)],
    [duration, Z, 'easeInOutSine'],
  ]

  const lean: Keyframe[] = [
    [0, Z],
    [RAISE_END, rz(p.lean), 'easeInOutSine'],
    [returnStart, rz(p.lean)],
    [duration, Z, 'easeInOutSine'],
  ]

  // 몸통의 원점은 바닥이라 그대로 기울이면 아랫부분이 옆으로 밀리고 반대쪽이 들려, 발 윗면이 드러난다.
  // 다리 연결 높이를 중심으로 기울인 것처럼 옮기고, 들리는 만큼 내린다. 발은 움직이지 않는다.
  const [footX, hipY] = JOINT_PIVOT.foot_L!
  const angle = (p.lean * Math.PI) / 180
  const settle: Vec3 = [hipY * Math.sin(angle), hipY * (1 - Math.cos(angle)) - footX * Math.sin(angle), 0]
  const leanPosition = lean.map(([t, value, ease]): Keyframe => [t, value[2] ? settle : Z, ease])

  // 복귀 반동: 한 번 늘었다가 돌아온다. X·Z는 부피를 유지하도록 줄인다.
  const squeeze = 1 / Math.sqrt(1 + p.bounce) - 1
  const bounce: Keyframe[] = [
    [0, Z],
    [returnStart, Z],
    [returnStart + RETURN * 0.6, [squeeze, p.bounce, squeeze]],
    [duration, Z],
  ]

  const otherArm: Keyframe[] = [
    [0, Z],
    [RAISE_END, rz(-p.otherArm), 'easeInOutSine'],
    [returnStart, rz(-p.otherArm)],
    [duration, Z, 'easeInOutSine'],
  ]

  // 꼬리: 몸과 반대쪽(화면 오른쪽)으로. 꼬리는 뒤(-Z)로 뻗어 있어 rotation Y -가 오른쪽이다.
  const tail: Keyframe[] = [
    [0, Z],
    [d, Z],
    [RAISE_END + d + 0.04, [0, -p.tailSwing, 0], 'easeOutBack'],
    [returnStart + d, [0, -p.tailSwing, 0]],
    [duration, Z, 'easeInOutSine'],
  ]
  if (d === 0) tail.splice(1, 1)

  return defineChoreography({
    name: 'greet',
    duration,
    carryBody: true,
    // 몸 쪽으로 붙는 반대 팔이 평소의 팔 제한을 조금 넘는다. 팔 높이를 크게 올려도 넘는다.
    ignoreLimits: true,
    idleBlendOut: p.idleBlendOut,
    tracks: {
      body: { position: leanPosition, rotation: lean, scale: bounce },
      head: { rotation: head },
      arm_R: { rotation: waveArm },
      arm_L: { rotation: otherArm },
      tail: { rotation: tail },
    },
    // 표정 텍스처가 아직 없어 화면에는 반영되지 않는다.
    face: [
      [0.1, 'smile'],
      [1.5, 'normal'],
    ],
  })
}

export const greet: ChoreographyDef = {
  name: 'greet',
  params,
  build: (values) => build(values as GreetParams),
}
