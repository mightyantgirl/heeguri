/** 파츠가 서로 분리돼 있어서 생기는 어긋남을 offset 단계에서 보정한다. */
import { BODY_CHILDREN, JOINT_PIVOT, REST_POSITION, rotatePoint } from './rig'
import type { Offset, Offsets, TargetName, Vec3 } from './types'

const ZERO: Vec3 = [0, 0, 0]
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

/**
 * JOINT_PIVOT이 있는 파츠의 rotation·scale이 원점이 아니라 관절을 중심으로 적용되도록
 * position offset을 더한다.
 */
export function applyJointPivots(offsets: Offsets): Offsets {
  const out: Offsets = { ...offsets }
  for (const [name, pivot] of Object.entries(JOINT_PIVOT) as [keyof typeof JOINT_PIVOT & TargetName, Vec3][]) {
    const offset = offsets[name]
    if (!offset?.rotation && !offset?.scale) continue
    const rest = REST_POSITION[name as keyof typeof REST_POSITION]
    const scale = offset.scale ?? ZERO
    const arm: Vec3 = [
      (rest[0] - pivot[0]) * (1 + scale[0]),
      (rest[1] - pivot[1]) * (1 + scale[1]),
      (rest[2] - pivot[2]) * (1 + scale[2]),
    ]
    const turned = rotatePoint(arm, offset.rotation ?? ZERO)
    const shift: Vec3 = [pivot[0] + turned[0] - rest[0], pivot[1] + turned[1] - rest[1], pivot[2] + turned[2] - rest[2]]
    out[name] = { ...offset, position: add(offset.position ?? ZERO, shift) }
  }
  return out
}

/**
 * body의 position·rotation·scale을 몸통에 붙은 파츠에도 적용한다.
 * 파츠 자신의 offset은 그 위에 더한다. 각도는 더하는 방식이라 큰 각도를 여러 축에 주면 오차가 생긴다.
 */
export function carryWithBody(offsets: Offsets): Offsets {
  const body: Offset | undefined = offsets.body
  if (!body) return offsets
  const position = body.position ?? ZERO
  const rotation = body.rotation ?? ZERO
  const scale = body.scale ?? ZERO

  const out: Offsets = { ...offsets }
  for (const name of BODY_CHILDREN) {
    const own = offsets[name] ?? {}
    const rest = REST_POSITION[name]
    const point = add(rest, own.position ?? ZERO)
    const moved = rotatePoint([point[0] * (1 + scale[0]), point[1] * (1 + scale[1]), point[2] * (1 + scale[2])], rotation)
    out[name] = {
      position: [moved[0] + position[0] - rest[0], moved[1] + position[1] - rest[1], moved[2] + position[2] - rest[2]],
      rotation: add(own.rotation ?? ZERO, rotation),
      // 넥타이는 배에 붙어 있어 몸통과 함께 늘어난다.
      scale: name === 'tie' ? add(own.scale ?? ZERO, scale) : own.scale,
    }
  }
  return out
}
