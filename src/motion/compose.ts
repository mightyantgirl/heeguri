import { Z_LIMITS } from './config'
import type { Offset, Offsets, TargetName, Vec3 } from './types'

export interface Transform {
  position: Vec3
  /** 도(degree) */
  rotation: Vec3
  scale: Vec3
}

export interface Layer {
  offsets: Offsets
  weight: number
}

function addScaled(out: Vec3, value: Vec3 | undefined, weight: number) {
  if (!value) return
  out[0] += value[0] * weight
  out[1] += value[1] * weight
  out[2] += value[2] * weight
}

/** 최종 transform = 기본 포즈 + Σ(모션 offset × weight). base는 바꾸지 않는다. */
export function composeTransform(name: TargetName, base: Transform, layers: Layer[], clamp = true): Transform {
  const out: Transform = {
    position: [...base.position],
    rotation: [...base.rotation],
    scale: [...base.scale],
  }

  for (const { offsets, weight } of layers) {
    const offset = offsets[name]
    if (!offset) continue
    addScaled(out.position, offset.position, weight)
    addScaled(out.rotation, offset.rotation, weight)
    addScaled(out.scale, offset.scale, weight)
  }

  const limit = name === 'root' || !clamp ? undefined : Z_LIMITS[name]
  if (limit) out.rotation[2] = Math.min(limit.max, Math.max(limit.min, out.rotation[2]))

  return out
}

/** k가 0이면 from, 1이면 to. 모션을 중간에 다시 시작할 때 자세가 튀지 않게 한다. */
export function blendOffsets(from: Offsets, to: Offsets, k: number): Offsets {
  if (k >= 1) return to
  const t = Math.max(0, k)
  const out: Offsets = {}
  const names = new Set([...Object.keys(from), ...Object.keys(to)]) as Set<TargetName>
  for (const name of names) {
    const offset: Offset = {}
    for (const key of ['position', 'rotation', 'scale'] as const) {
      const a = from[name]?.[key] ?? [0, 0, 0]
      const b = to[name]?.[key] ?? [0, 0, 0]
      offset[key] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
    }
    out[name] = offset
  }
  return out
}
