import { useControls } from 'leva'
import { BASE_ROTATION, Z_LIMITS } from '../motion/config'
import type { Vec3 } from '../motion/types'
import type { PartName } from './useRaccoonRefs'

const FULL_RANGE = { min: -180, max: 180 }

/** 파츠 하나의 기본 포즈 회전(도). 값을 돌려줄 뿐, 메쉬에 직접 적용하지 않는다. */
function usePartPose(name: PartName): Vec3 {
  const [x, y, z] = BASE_ROTATION[name] ?? [0, 0, 0]
  const values = useControls(
    `pose.${name}`,
    {
      x: { value: x, ...FULL_RANGE, step: 1 },
      y: { value: y, ...FULL_RANGE, step: 1 },
      z: { value: z, ...(Z_LIMITS[name] ?? FULL_RANGE), step: 1 },
    },
    { collapsed: true },
  )
  return [values.x, values.y, values.z]
}

export function useBasePose(): Record<PartName, Vec3> {
  return {
    head: usePartPose('head'),
    body: usePartPose('body'),
    arm_L: usePartPose('arm_L'),
    arm_R: usePartPose('arm_R'),
    tail: usePartPose('tail'),
    foot_L: usePartPose('foot_L'),
    foot_R: usePartPose('foot_R'),
    tie: usePartPose('tie'),
  }
}
