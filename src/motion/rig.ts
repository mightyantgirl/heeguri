import type { PartName } from '../components/useRaccoonRefs'
import type { Vec3 } from './types'

/** 모델에 저장된 파츠별 원점 위치 */
export const REST_POSITION: Record<PartName, Vec3> = {
  head: [0, 0.399, 0.001],
  body: [0, 0, 0],
  arm_L: [0.161, 0.351, -0.008],
  arm_R: [-0.16, 0.35, -0.008],
  tail: [0, 0.172, -0.137],
  foot_L: [0, 0, -0.046],
  foot_R: [0, 0, -0.046],
  tie: [0, 0, -0.046],
}

/** 넥타이 매듭 위치(추정). tie의 원점은 바닥에 있어서 이 점을 중심으로 돌도록 코드에서 보정한다. */
export const TIE_KNOT: Vec3 = [0, 0.39, 0.124]

/** 원점이 바닥에 있는 파츠가 실제로 돌아야 하는 관절 위치(발은 다리 연결부의 추정치) */
export const JOINT_PIVOT: Partial<Record<PartName, Vec3>> = {
  foot_L: [0.097, 0.093, 0],
  foot_R: [-0.097, 0.093, 0],
  tie: TIE_KNOT,
}

/** 몸통에 붙어 함께 움직이는 파츠. 발은 바닥에 남는다. */
export const BODY_CHILDREN: PartName[] = ['head', 'arm_L', 'arm_R', 'tail', 'tie']

/** three.js의 기본 회전 순서(XYZ): 점에는 Z, Y, X 순으로 적용된다. 각도는 도 */
export function rotatePoint([x, y, z]: Vec3, [rx, ry, rz]: Vec3): Vec3 {
  const [a, b, c] = [rx, ry, rz].map((d) => (d * Math.PI) / 180)
  const x1 = x * Math.cos(c) - y * Math.sin(c)
  const y1 = x * Math.sin(c) + y * Math.cos(c)
  const x2 = x1 * Math.cos(b) + z * Math.sin(b)
  const z2 = -x1 * Math.sin(b) + z * Math.cos(b)
  return [x2, y1 * Math.cos(a) - z2 * Math.sin(a), y1 * Math.sin(a) + z2 * Math.cos(a)]
}

/** 몸통(원점은 바닥)이 늘어나거나 눌릴 때 그 위의 한 점이 움직이는 거리 */
export const followBodyScale = (point: Vec3, scale: Vec3): Vec3 => [
  point[0] * (scale[0] - 1),
  point[1] * (scale[1] - 1),
  point[2] * (scale[2] - 1),
]
