import { useCallback, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { button, useControls } from 'leva'
import { INTRO } from './config'
import { introDuration, introPose, introShadow } from './introPose'
import { useHasBeenInView } from './useInView'
import { useReducedMotion } from './useReducedMotion'
import type { IntroShared } from './introPose'
import type { MotionFrame, Sample, Timing } from './types'

const range = (value: number, min: number, max: number, step: number, label: string) => ({
  value,
  min,
  max,
  step,
  label,
})

/** 모델이 처음 그려질 때의 끊김이 인트로에 섞이지 않도록 기다리는 프레임 수 */
const WARMUP_FRAMES = 2

export function useIntro(shared: IntroShared) {
  const replayRequested = useRef(false)

  const s = useControls(
    'intro',
    {
      '다시 실행': button(() => {
        replayRequested.current = true
      }),
      enabled: INTRO.enabled,
      riseTime: range(INTRO.riseTime, 0.2, 1.5, 0.05, '등장 시간(초)'),
      shadowStart: range(INTRO.shadowStart, 0, 1.5, 0.05, '그림자 딜레이'),
      landStart: range(INTRO.landStart, 0, 2, 0.05, '착지 딜레이'),
      tiltStart: range(INTRO.tiltStart, 0, 3, 0.05, '갸웃 딜레이'),
      waveStart: range(INTRO.waveStart, 0, 3, 0.05, '손 흔들기 딜레이'),
      overshoot: range(INTRO.overshoot, 0, 4, 0.1, '오버슈트 강도'),
      landSquash: range(INTRO.landSquash, 0, 2, 0.05, '착지 스쿼시'),
      tiltAngle: range(INTRO.tiltAngle, -20, 20, 1, '갸웃 각도(°)'),
      tiltTime: range(INTRO.tiltTime, 0.2, 2, 0.05, '갸웃 시간(초)'),
      startScale: range(INTRO.startScale, 0.3, 1, 0.05, '시작 크기'),
      depth: range(INTRO.depth, 0.5, 2.5, 0.05, '시작 깊이'),
      riseStretch: range(INTRO.riseStretch, 0, 2, 0.05, '등장 스트레치'),
      idleWeight: range(INTRO.idleWeight, 0, 1, 0.05, '인트로 중 idle'),
    },
    { collapsed: true },
  )

  // 동작 줄이기 설정이면 등장 없이 바로 제자리에 둔다.
  const reducedMotion = useReducedMotion()
  const active = s.enabled && !reducedMotion

  const element = useThree((state) => state.gl.domElement)
  const inView = useHasBeenInView(element, INTRO.visibleThreshold)
  const frames = useRef(0)

  /** 모델이 로드되고(이 훅이 실행 중) 캔버스가 화면에 보이면 true. useFrame마다 한 번 부른다. */
  const ready = () => {
    frames.current += 1
    return !active || (frames.current > WARMUP_FRAMES && inView.current)
  }

  const sample = useCallback<Sample>(
    (frame) => {
      if (!active || frame.state !== 'intro') return {}
      return introPose(frame.stateTime, s, shared)
    },
    [active, s, shared],
  )

  const shadow = (frame: MotionFrame) => (active && frame.state === 'intro' ? introShadow(frame.stateTime, s) : 1)

  const timing: Timing = active
    ? { duration: introDuration(s, shared), idleWeight: s.idleWeight }
    : { duration: 0, idleWeight: 1 }

  return { sample, shadow, ready, timing, replayRequested }
}
