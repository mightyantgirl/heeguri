/** 본 화면과 /render가 함께 쓰는 장면 설정 */
import { NeutralToneMapping } from 'three'
import { LOOK_CONFIG } from './motion/config'

export const TARGET: [number, number, number] = [0, 0.5, 0]

/** 타깃보다 약간 낮은 위치에서 정면으로, 살짝 올려다본다. */
export const CAMERA = { position: [0, 0.38, 2.6] as [number, number, number], fov: 30, near: 0.1, far: 20 }

export const GL_OPTIONS = {
  alpha: true,
  antialias: true,
  toneMapping: NeutralToneMapping,
  toneMappingExposure: LOOK_CONFIG.exposure,
}

export const shadowProps = {
  position: [0, -0.001, 0] as [number, number, number],
  opacity: LOOK_CONFIG.shadow.opacity,
  color: LOOK_CONFIG.shadow.color,
  scale: 2,
  blur: 2.4,
  far: 0.6,
  resolution: 512,
}
