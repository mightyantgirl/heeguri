import { useCallback, useRef } from 'react'
import { MathUtils } from 'three'
import { mix, smooth } from './shared'
import type { MotionState, Timing } from './types'

interface Options {
  intro: Timing
  click: Timing
  choreo: { idleWeight: number; recoverTime: number }
  /** click을 새로 시작해도 되면 true */
  canStartClick: (state: 'idle' | 'click', stateTime: number) => boolean
  /** idle을 끄면 false (설정 또는 prefers-reduced-motion) */
  idleEnabled: boolean
  idleFadeSpeed: number
  idleRecoverSpeed: number
}

/**
 * intro → idle ⇄ click, idle ⇄ choreo
 * 프레임마다 바뀌는 값이라 React state 대신 ref에 둔다.
 */
export function useMotionState(options: Options) {
  const { intro, click, choreo, canStartClick, idleEnabled, idleFadeSpeed, idleRecoverSpeed } = options
  const machine = useRef({
    state: 'intro' as MotionState,
    stateTime: 0,
    elapsed: 0,
    idleWeight: intro.idleWeight,
    /** 안무가 끝난 뒤 정해진 시간에 걸쳐 idle 강도를 되돌리는 중이면 값이 있다. */
    recovery: null as { from: number; elapsed: number } | null,
  })

  const enter = useCallback((next: MotionState) => {
    const m = machine.current
    if (import.meta.env.DEV) console.debug(`[motion] ${m.state} -> ${next}`)
    m.state = next
    m.stateTime = 0
    m.recovery = null
  }, [])

  /** intro와 안무 중의 클릭은 무시한다. click 중에는 canStartClick이 허용할 때만 다시 시작한다. */
  const triggerClick = useCallback(() => {
    const { state, stateTime } = machine.current
    if ((state === 'idle' || state === 'click') && canStartClick(state, stateTime)) enter('click')
  }, [enter, canStartClick])

  /** 안무는 idle에서 시작하거나, 재생 중인 안무를 다시 시작할 수 있다. */
  const canStartChoreo = () => machine.current.state === 'idle' || machine.current.state === 'choreo'
  const startChoreo = () => enter('choreo')
  /** idleRestored: 안무가 끝나기 전에 idle 강도를 이미 1까지 올렸으면 true */
  const finishChoreo = (idleRestored = false) => {
    enter('idle')
    const m = machine.current
    if (idleRestored && idleEnabled) m.idleWeight = 1
    m.recovery = { from: m.idleWeight, elapsed: 0 }
  }
  /** 안무의 끝부분에서 idle 강도를 미리 올린다. progress 0~1 */
  const blendIdleOut = (progress: number) => {
    const m = machine.current
    if (m.state !== 'choreo' || !idleEnabled) return
    m.idleWeight = Math.max(m.idleWeight, mix(choreo.idleWeight, 1, smooth(progress)))
  }

  /** 인트로를 처음부터 다시 실행한다. */
  const replayIntro = () => {
    enter('intro')
    machine.current.idleWeight = intro.idleWeight
  }

  /**
   * useFrame에서 한 프레임에 한 번 호출한다.
   * introReady가 false인 동안에는 인트로의 첫 자세에서 기다린다.
   */
  const advance = (delta: number, introReady: boolean) => {
    const m = machine.current
    if (m.state === 'intro' && !introReady) return m
    m.stateTime += delta
    m.elapsed += delta

    if (m.state === 'intro' && m.stateTime >= intro.duration) enter('idle')
    else if (m.state === 'click' && m.stateTime >= click.duration) enter('idle')

    updateIdleWeight(delta)
    return m
  }

  const updateIdleWeight = (delta: number) => {
    const m = machine.current
    if (!idleEnabled) {
      m.idleWeight = 0
      m.recovery = null
    } else if (m.recovery) {
      m.recovery.elapsed += delta
      const progress = choreo.recoverTime > 0 ? m.recovery.elapsed / choreo.recoverTime : 1
      m.idleWeight = mix(m.recovery.from, 1, smooth(progress))
      if (progress >= 1) m.recovery = null
    } else {
      const targets = { intro: intro.idleWeight, click: click.idleWeight, choreo: choreo.idleWeight, idle: 1 }
      const target = targets[m.state]
      // 줄일 때는 빠르게, 끝난 뒤에는 서서히 돌아온다.
      const speed = target > m.idleWeight ? idleRecoverSpeed : idleFadeSpeed
      m.idleWeight = MathUtils.damp(m.idleWeight, target, speed, delta)
    }
    // 개발 중에만: 확인 스크립트가 상태와 idle 강도를 읽는다.
    if (import.meta.env.DEV) Object.assign(window, { __motion: m })
  }

  return { advance, triggerClick, replayIntro, canStartChoreo, startChoreo, finishChoreo, blendIdleOut }
}
