import { useCallback, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { useControls } from 'leva'
import { POINTER } from './config'
import { attention, limitAngles, pointerPose, stepSpring, targetAngles } from './pointerPose'
import { usePointerInput } from './usePointerInput'
import type { Spring } from './pointerPose'
import type { Sample } from './types'

const range = (value: number, min: number, max: number, step: number, label: string) => ({
  value,
  min,
  max,
  step,
  label,
})

export function usePointerLook() {
  const s = useControls(
    'pointer',
    {
      enabled: POINTER.enabled,
      maxYaw: range(POINTER.maxYaw, 0, 45, 1, '좌우 최대(°)'),
      maxPitchUp: range(POINTER.maxPitchUp, 0, 30, 1, '위 최대(°)'),
      maxPitchDown: range(POINTER.maxPitchDown, 0, 30, 1, '아래 최대(°)'),
      stiffness: range(POINTER.stiffness, 10, 300, 5, 'stiffness'),
      damping: range(POINTER.damping, 2, 40, 0.5, 'damping'),
      bodyRatio: range(POINTER.bodyRatio, 0, 0.6, 0.01, '몸통 추종 비율'),
      tailRatio: range(POINTER.tailRatio, 0, 0.5, 0.01, '꼬리 반대 비율'),
      returnDelay: range(POINTER.returnDelay, 0, 10, 0.1, '복귀 대기(초)'),
      returnDuration: range(POINTER.returnDuration, 0.1, 5, 0.1, '복귀 시간(초)'),
      touchHold: range(POINTER.touchHold, 0, 5, 0.1, '터치 응시(초)'),
    },
    { collapsed: true },
  )

  const element = useThree((state) => state.gl.domElement)
  const input = usePointerInput(element)
  const springs = useRef<{ yaw: Spring; pitch: Spring }>({
    yaw: { value: 0, velocity: 0 },
    pitch: { value: 0, velocity: 0 },
  })

  const sample = useCallback<Sample>(
    (frame) => {
      const { yaw, pitch } = springs.current
      if (frame.state === 'intro') {
        // 인트로 중에는 포인터를 보지 않는다. 끝나면 정면에서부터 따라간다.
        yaw.value = yaw.velocity = pitch.value = pitch.velocity = 0
        return {}
      }
      // 끄면 목표를 정면으로 두어 갑자기 튀지 않고 돌아온다.
      // 안무 중에는 목표를 정면으로 두어 부드럽게 돌아온다.
      const amount = s.enabled && frame.state !== 'choreo' ? attention(input.current, performance.now() / 1000, s) : 0
      const target = targetAngles(input.current, amount, s)
      stepSpring(yaw, target.yaw, s.stiffness, s.damping, frame.delta)
      stepSpring(pitch, target.pitch, s.stiffness, s.damping, frame.delta)
      // 스프링이 목표를 지나쳐도 최대 각도는 넘지 않는다.
      const angles = limitAngles(yaw.value, pitch.value, s)
      return pointerPose(angles.yaw, angles.pitch, s)
    },
    [s, input],
  )

  return { sample }
}
