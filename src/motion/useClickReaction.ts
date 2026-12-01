import { useCallback, useEffect, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { button, useControls } from 'leva'
import { MathUtils } from 'three'
import { blendOffsets } from './compose'
import { clickPose, clickTimeline } from './clickPose'
import { CLICK } from './config'
import type { Offsets, Sample, Timing } from './types'

const range = (value: number, min: number, max: number, step: number, label: string) => ({
  value,
  min,
  max,
  step,
  label,
})

export function useClickReaction() {
  /** leva 버튼이 눌리면 true. 다음 프레임에 클릭한 것처럼 처리한다. */
  const requested = useRef(false)

  const s = useControls(
    'click',
    {
      '테스트 실행': button(() => {
        requested.current = true
      }),
      enabled: CLICK.enabled,
      jumpHeight: range(CLICK.jumpHeight, 0, 0.3, 0.005, '점프 높이'),
      squashStrength: range(CLICK.squashStrength, 0, 2, 0.05, '스쿼시 강도'),
      prepTime: range(CLICK.prepTime, 0.05, 0.6, 0.01, '준비(초)'),
      airTime: range(CLICK.airTime, 0.15, 1, 0.01, '점프(초)'),
      landTime: range(CLICK.landTime, 0.05, 0.6, 0.01, '착지(초)'),
      waveTime: range(CLICK.waveTime, 0.3, 2, 0.05, '손 흔들기(초)'),
      waveCount: range(CLICK.waveCount, 1, 4, 1, '흔드는 횟수'),
      waveAngle: range(CLICK.waveAngle, 0, 30, 1, '흔드는 각도(°)'),
      waveLift: range(CLICK.waveLift, 0, 80, 1, '손 올림(°)'),
      stiffness: range(CLICK.stiffness, 100, 1500, 10, '스프링 stiffness'),
      damping: range(CLICK.damping, 4, 60, 1, '스프링 damping'),
      armRaise: range(CLICK.armRaise, 0, 80, 1, '점프 팔 올림(°)'),
      landSquash: range(CLICK.landSquash, 0, 2, 0.05, '착지 스쿼시 배율'),
      nodAngle: range(CLICK.nodAngle, 0, 20, 0.5, '끄덕임(°)'),
      tailDroop: range(CLICK.tailDroop, 0, 40, 1, '꼬리 처짐(°)'),
      tieDroop: range(CLICK.tieDroop, 0, 0.3, 0.01, '넥타이 늘어짐'),
      tieFlap: range(CLICK.tieFlap, 0, 30, 1, '넥타이 들림(°)'),
      dragDelay: range(CLICK.dragDelay, 0, 0.2, 0.01, '꼬리·타이 지연(초)'),
      settleTime: range(CLICK.settleTime, 0.1, 1, 0.05, '재점프 정리(초)'),
      squashY: range(CLICK.squashY, 0, 0.3, 0.005, '스쿼시 Y'),
      squashXZ: range(CLICK.squashXZ, 0, 0.2, 0.005, '스쿼시 XZ'),
      stretchY: range(CLICK.stretchY, 0, 0.3, 0.005, '스트레치 Y'),
      stretchXZ: range(CLICK.stretchXZ, 0, 0.2, 0.002, '스트레치 XZ'),
      sink: range(CLICK.sink, 0, 0.05, 0.001, '준비 내려감'),
      idleWeight: range(CLICK.idleWeight, 0, 1, 0.05, '반응 중 idle'),
      hoverScale: range(CLICK.hoverScale, 1, 1.1, 0.005, 'hover 크기'),
    },
    { collapsed: true },
  )

  const run = useRef({ jumpOnly: false, last: {} as Offsets, from: {} as Offsets })

  // 커서와 hover 크기. 터치에는 hover가 없다.
  const element = useThree((state) => state.gl.domElement)
  const hover = useRef({ active: false, amount: 0 })
  const setHovered = useCallback((active: boolean) => {
    hover.current.active = active
  }, [])
  useEffect(
    () => () => {
      element.style.cursor = ''
    },
    [element],
  )

  /** 새 반응을 시작할 수 있으면 준비하고 true. 손 흔들기 중의 클릭은 점프만 다시 한다. */
  const tryStart = useCallback(
    (state: 'idle' | 'click', stateTime: number) => {
      if (!s.enabled) return false
      if (state === 'click') {
        if (run.current.jumpOnly || stateTime < clickTimeline(s, false).landed) return false
        run.current.jumpOnly = true
        run.current.from = run.current.last // 직전 자세에서 이어 붙인다.
      } else {
        run.current.jumpOnly = false
        run.current.from = {}
      }
      return true
    },
    [s],
  )

  const sample = useCallback<Sample>(
    (frame) => {
      const h = hover.current
      // 인트로 중에는 클릭할 수 없으므로 hover 표시도 하지 않는다.
      const hovering = h.active && s.enabled && (frame.state === 'idle' || frame.state === 'click')
      const cursor = hovering ? 'pointer' : ''
      if (element.style.cursor !== cursor) element.style.cursor = cursor
      h.amount = MathUtils.damp(h.amount, hovering ? s.hoverScale - 1 : 0, 14, frame.delta)

      let pose: Offsets = {}
      if (s.enabled && frame.state === 'click') {
        pose = clickPose(frame.stateTime, s, run.current.jumpOnly)
        if (run.current.jumpOnly) pose = blendOffsets(run.current.from, pose, frame.stateTime / s.prepTime)
      }
      run.current.last = pose

      const [x, y, z] = [h.amount, h.amount, h.amount]
      return { ...pose, root: { ...pose.root, scale: [x, y, z] } }
    },
    [s, element],
  )

  // 재점프는 길이가 다르므로 읽을 때마다 계산한다.
  const timing: Timing = {
    get duration() {
      return s.enabled ? clickTimeline(s, run.current.jumpOnly).end : 0
    },
    idleWeight: s.enabled ? s.idleWeight : 1,
  }

  return { sample, timing, tryStart, setHovered, requested, settings: s }
}
