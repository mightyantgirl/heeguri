import { useCallback, useMemo, useRef } from 'react'
import { button, useControls } from 'leva'
import { CHOREOGRAPHY_DEFS, CHOREOGRAPHY_NAMES } from './choreos'
import type { ChoreographyDef } from './choreos/types'
import { blendOffsets } from './compose'
import { CHOREO } from './config'
import { createPlayer, sampleChoreography, sampleFace } from './timeline'
import type { Choreography, PlayOptions } from './timeline'
import type { MotionFrame, Offsets, Timing } from './types'

/** 안무 하나의 설정 폴더를 만들고, 지금 설정값으로 만든 안무를 돌려준다. */
function useBuilt(def: ChoreographyDef): Choreography {
  const values = useControls(def.name, def.params ?? {}, { collapsed: true }) as Record<string, number>
  const key = JSON.stringify(values)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => def.build(values), [def, key])
}

export function useChoreography() {
  /** 재생 요청. 다음 프레임에 처리한다. */
  const request = useRef<{ name: string; options: PlayOptions } | null>(null)
  const selected = useRef(CHOREOGRAPHY_NAMES[0])
  /** 스크러버 위치(0~1). 0이면 미리보기가 아니다. */
  const scrubbing = useRef(0)
  const reset = useRef<() => void>(() => {})

  /** 코드에서 안무를 재생한다. 끝까지 재생하면 onComplete를 부른다. */
  const play = useCallback((name: string, options: PlayOptions = {}) => {
    request.current = { name, options }
  }, [])

  const [settings, set] = useControls(
    'choreo',
    () => ({
      name: {
        value: CHOREOGRAPHY_NAMES[0],
        options: CHOREOGRAPHY_NAMES,
        label: '안무',
        onChange: (name: string) => {
          selected.current = name
          scrubbing.current = 0
          reset.current()
        },
      },
      재생: button(() => play(selected.current)),
      speed: { value: CHOREO.speed, min: 0.1, max: 3, step: 0.05, label: '속도 배율' },
      scrub: {
        value: 0,
        min: 0,
        max: 1,
        step: 0.001,
        label: '스크러버(0~끝)',
        // 0으로 되돌리면 미리보기를 끝낸다.
        onChange: (progress: number) => {
          scrubbing.current = progress
        },
      },
      idleWeight: { value: CHOREO.idleWeight, min: 0, max: 1, step: 0.05, label: '재생 중 idle' },
      recoverTime: { value: CHOREO.recoverTime, min: 0, max: 2, step: 0.05, label: 'idle 복귀(초)' },
    }),
    { collapsed: true },
  )
  reset.current = () => set({ scrub: 0 })

  // CHOREOGRAPHY_DEFS는 고정된 목록이라 훅의 호출 순서가 바뀌지 않는다.
  const built = Object.fromEntries(CHOREOGRAPHY_DEFS.map((def) => [def.name, useBuilt(def)]))

  const player = useRef(createPlayer())
  const run = useRef({ blend: 1, from: {} as Offsets, last: {} as Offsets, face: null as string | null })
  const playingNow = useRef<Choreography | null>(null)

  /**
   * 대기 중인 재생 요청을 처리한다. canStart가 false면(인트로, 클릭 반응 중) 요청을 버린다.
   * 재생을 시작했으면 true
   */
  const takeRequest = (canStart: boolean, onFinished: (idleRestored: boolean) => void) => {
    const next = request.current
    request.current = null
    const choreography = next && built[next.name]
    if (!next || !choreography || !canStart) return false
    scrubbing.current = 0
    reset.current()
    // 재생 중에 다시 시작해도 자세가 튀지 않도록 직전 자세에서 이어 붙인다.
    run.current.from = player.current.playing ? run.current.last : {}
    run.current.blend = 0
    player.current.play(choreography, {
      onComplete: () => {
        onFinished((choreography.idleBlendOut ?? 0) > 0)
        next.options.onComplete?.()
      },
    })
    return true
  }

  const sample = (frame: MotionFrame): Offsets => {
    const r = run.current
    r.face = null
    // 마지막 프레임에서도 어떤 안무였는지 알 수 있게 update 전에 기억한다.
    playingNow.current = frame.state === 'choreo' ? player.current.choreography : null
    if (frame.state !== 'choreo') {
      r.last = {}
      return {}
    }
    r.blend += frame.delta / CHOREO.restartBlend
    const { offsets, face } = player.current.update(frame.delta * settings.speed)
    r.face = face
    r.last = blendOffsets(r.from, offsets, r.blend)
    return r.last
  }

  /** 스크러버 미리보기 중이면 그 시각의 자세. 아니면 null */
  const samplePreview = () => {
    const choreography = built[selected.current]
    if (scrubbing.current <= 0 || !choreography) return null
    const time = scrubbing.current * choreography.duration
    return { choreography, offsets: sampleChoreography(choreography, time), face: sampleFace(choreography, time) }
  }

  const stop = () => {
    player.current.stop()
    run.current.last = {}
  }

  const timing: Pick<Timing, 'idleWeight'> & { recoverTime: number } = {
    idleWeight: settings.idleWeight,
    recoverTime: settings.recoverTime,
  }

  return {
    play,
    takeRequest,
    sample,
    samplePreview,
    stop,
    timing,
    face: () => run.current.face,
    /** 재생 중인 안무가 idle을 미리 올리는 구간이면 진행률(0~1), 아니면 null */
    idleBlendProgress: () => {
      const current = player.current.choreography
      const span = current?.idleBlendOut ?? 0
      if (!current || span <= 0) return null
      const left = current.duration - player.current.time
      return left < span ? 1 - left / span : null
    },
    /** 이번 프레임에 재생 중인 안무 */
    active: () => playingNow.current,
  }
}
