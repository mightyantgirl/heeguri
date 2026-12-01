import { useCallback, useRef } from 'react'
import { useControls } from 'leva'
import { IDLE } from './config'
import { idlePose } from './idlePose'
import { useReducedMotion } from './useReducedMotion'
import type { Sample } from './types'

const range = (value: number, min: number, max: number, step: number, label: string) => ({
  value,
  min,
  max,
  step,
  label,
})

export function useIdle() {
  const { enabled, fadeSpeed, recoverSpeed, speed, tailSpeed, ...settings } = useControls(
    'idle',
    {
      enabled: IDLE.enabled,
      speed: range(IDLE.speed, 0, 3, 0.05, '전체 속도'),
      breathStrength: range(IDLE.breathStrength, 0, 3, 0.05, '숨쉬기 강도'),
      tailWidth: range(IDLE.tailWidth, 0, 30, 0.5, '꼬리 폭(°)'),
      tailSpeed: range(IDLE.tailSpeed, 0, 3, 0.05, '꼬리 속도'),
      headDelay: range(IDLE.headDelay, 0, 1.5, 0.05, '머리 지연(초)'),
      tieSway: range(IDLE.tieSway, 0, 10, 0.25, '넥타이 흔들림(°)'),
      armSway: range(IDLE.armSway, 0, 10, 0.25, '팔 흔들림(±°)'),
      breathAmount: range(IDLE.breathAmount, 0, 0.1, 0.005, '숨 scale Y'),
      breathPeriod: range(IDLE.breathPeriod, 1, 8, 0.1, '숨 주기(초)'),
      headTilt: range(IDLE.headTilt, 0, 8, 0.25, '갸웃(°)'),
      tailPeriod: range(IDLE.tailPeriod, 0.5, 5, 0.1, '꼬리 주기(초)'),
      tailDelay: range(IDLE.tailDelay, 0, 1.5, 0.05, '꼬리 추가 지연'),
      tieDelay: range(IDLE.tieDelay, 0, 1.5, 0.05, '넥타이 지연(초)'),
      fadeSpeed: range(IDLE.fadeSpeed, 1, 30, 0.5, '강도 줄이는 속도'),
      recoverSpeed: range(IDLE.recoverSpeed, 0.5, 30, 0.5, '강도 복귀 속도'),
    },
    { collapsed: true },
  )
  const reducedMotion = useReducedMotion()
  const active = enabled && !reducedMotion

  // 속도를 바꿔도 자세가 튀지 않도록, 경과 시간에 곱하지 않고 시계를 누적한다.
  const clock = useRef({ time: 0, tail: 0 })

  // 강도(weight)는 여기서 곱하지 않는다. 합산할 때 곱한다.
  const sample: Sample = useCallback<Sample>(
    (frame) => {
      if (!active) return {}
      clock.current.time += frame.delta * speed
      clock.current.tail += frame.delta * speed * tailSpeed
      return idlePose(clock.current.time, clock.current.tail, settings)
    },
    [active, speed, tailSpeed, settings],
  )

  return { sample, active, fadeSpeed, recoverSpeed }
}
