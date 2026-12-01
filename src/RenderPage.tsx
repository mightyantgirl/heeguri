/**
 * /render (개발 모드 전용): 안무를 24fps 프레임 단위로, 투명 배경에 렌더링하는 페이지.
 *   /render?motion=celebrate&frame=12     해당 프레임을 표시
 *   /render?motion=celebrate&ui=0         조작 UI 숨김 (캡처용)
 *   &size=320                             캔버스 한 변(CSS px)
 *   &margin=0.05                          가장 크게 움직일 때에도 남기는 여백(프레임 대비 비율)
 *   &fit=celebrate                        다른 안무의 움직임 범위로 카메라를 맞춘다. 스프라이트끼리
 *                                         캐릭터의 크기와 위치를 같게 할 때 쓴다.
 *   &armRaise=80                          안무 설정값 바꿔 보기(나머지는 기본값. leva 값은 반영되지 않는다)
 * 바닥 그림자는 그리지 않는다.
 * 스크립트에서는 window.__render.setFrame(n)을 부른 뒤 화면을 캡처한다.
 * 화면은 자동으로 다시 그리지 않고, 요청할 때만 그린다.
 */
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import type { RootState } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import { Leva } from 'leva'
import { Vector3 } from 'three'
import type { Mesh, PerspectiveCamera } from 'three'
import { Lights } from './components/Lights'
import { Model as Raccoon } from './components/Raccoon'
import { PART_NAMES } from './components/useRaccoonRefs'
import { CHOREOGRAPHY_NAMES, buildChoreography } from './motion/choreos'
import { frameCount, frameTime } from './motion/timeline'
import type { Choreography } from './motion/timeline'
import { CAMERA, GL_OPTIONS, TARGET } from './scene'

const RENDER_FPS = 24
const RESERVED = ['motion', 'choreo', 'frame', 'ui', 'size', 'margin', 'fit']

const query = new URLSearchParams(window.location.search)
const numberParam = (key: string, fallback: number) => {
  const value = Number(query.get(key) ?? NaN)
  return Number.isFinite(value) ? value : fallback
}
const FRAME_SIZE = numberParam('size', 320)
const MARGIN = numberParam('margin', 0.05)

/** 주소의 숫자 설정값을 적용한 안무 목록 */
const overrides = Object.fromEntries(
  [...query]
    .filter(([key, value]) => !RESERVED.includes(key) && Number.isFinite(Number(value)))
    .map(([key, value]) => [key, Number(value)]),
)
const CHOREOGRAPHIES: Record<string, Choreography> = Object.fromEntries(
  CHOREOGRAPHY_NAMES.map((n) => [n, buildChoreography(n, overrides)!]),
)

/** 카메라 범위를 정할 안무. 없으면 렌더링하는 안무 자신 */
const FIT = query.get('fit') ?? ''
const framingSource = (name: string) => CHOREOGRAPHIES[FIT] ?? CHOREOGRAPHIES[name]

/** 카메라가 보는 범위. 원래 화면(0~1)에서 잘라낸 정사각형 */
export interface Framing {
  x: number
  y: number
  size: number
}

export interface RenderApi {
  fps: number
  frameSize: number
  choreographies: string[]
  /** 지금 안무에 맞춰 고정한 카메라 범위 */
  framing: Framing
  /** 안무를 고르고 카메라를 다시 맞춘 뒤 프레임 수를 돌려준다. */
  load: (name: string) => { duration: number; frameCount: number }
  /** 지정한 프레임을 바로 그린다. 돌아온 뒤 화면을 캡처하면 된다. */
  setFrame: (frame: number) => { frame: number; time: number }
  /** 프레임 사이의 시각(초)을 직접 그린다. */
  setTime: (seconds: number) => void
}

declare global {
  interface Window {
    __render?: RenderApi
  }
}

interface Stage {
  draw: () => void
  get: () => RootState
}

/** 모델과 환경이 준비된 뒤 그리기에 필요한 것을 알려준다. */
function Ready({ onReady }: { onReady: (stage: Stage) => void }) {
  const get = useThree((state) => state.get)
  useEffect(() => {
    let clock = 0
    onReady({ get, draw: () => get().advance((clock += 1 / RENDER_FPS), true) })
  }, [get, onReady])
  return null
}

export default function RenderPage() {
  const showUi = query.get('ui') !== '0'
  const requested = query.get('motion') ?? query.get('choreo') ?? ''
  const initialName = CHOREOGRAPHIES[requested] ? requested : CHOREOGRAPHY_NAMES[0]

  const [name, setName] = useState(initialName)
  const [frame, setFrame] = useState(numberParam('frame', 0))
  const [stage, setStage] = useState<Stage | null>(null)
  const [api, setApi] = useState(false)
  const pose = useRef<{ choreography: Choreography | null; time: number }>({
    choreography: CHOREOGRAPHIES[initialName],
    time: 0,
  })
  const loading = useProgress((state) => state.active)

  const handleReady = useCallback((next: Stage) => setStage(next), [])

  const drawAt = useCallback(
    (choreography: Choreography, time: number) => {
      pose.current = { choreography, time }
      stage?.draw()
    },
    [stage],
  )

  /**
   * 안무의 모든 프레임에서 모든 정점을 투영해, 캐릭터가 지나가는 범위를 구하고
   * 그 범위(+여백)만 보도록 카메라를 고정한다. 카메라 위치와 원근은 그대로다.
   */
  const fitCamera = useCallback(
    (choreography: Choreography): Framing => {
      const { camera, scene } = stage!.get()
      const view = camera as PerspectiveCamera
      view.clearViewOffset()
      view.updateMatrixWorld()
      const point = new Vector3()
      const min = [Infinity, Infinity]
      const max = [-Infinity, -Infinity]
      const frames = frameCount(choreography, RENDER_FPS)
      for (let f = 0; f < frames; f++) {
        drawAt(choreography, frameTime(choreography, f, RENDER_FPS))
        scene.updateMatrixWorld(true)
        for (const part of PART_NAMES) {
          const mesh = scene.getObjectByName(part) as Mesh
          const positions = mesh.geometry.attributes.position
          for (let i = 0; i < positions.count; i++) {
            point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).project(view)
            const u = (point.x + 1) / 2
            const v = (1 - point.y) / 2
            min[0] = Math.min(min[0], u)
            min[1] = Math.min(min[1], v)
            max[0] = Math.max(max[0], u)
            max[1] = Math.max(max[1], v)
          }
        }
      }
      const size = Math.max(max[0] - min[0], max[1] - min[1]) / (1 - 2 * MARGIN)
      const framing = { x: (min[0] + max[0] - size) / 2, y: (min[1] + max[1] - size) / 2, size }
      view.setViewOffset(1, 1, framing.x, framing.y, framing.size, framing.size)
      return framing
    },
    [stage, drawAt],
  )

  /** 프레임을 정하고 즉시 그린다. */
  const show = useCallback(
    (choreography: Choreography, index: number) => {
      const last = frameCount(choreography, RENDER_FPS) - 1
      const clamped = Math.min(last, Math.max(0, Math.round(index)))
      const time = frameTime(choreography, clamped, RENDER_FPS)
      drawAt(choreography, time)
      return { frame: clamped, time }
    },
    [drawAt],
  )

  const framed = useRef<{ name: string; framing: Framing } | null>(null)

  useEffect(() => {
    if (!stage || loading) return
    if (framed.current?.name !== name) framed.current = { name, framing: fitCamera(framingSource(name)) }
    show(CHOREOGRAPHIES[name], frame)
    setApi(true)
  }, [stage, loading, name, frame, fitCamera, show])

  useEffect(() => {
    if (!api || !framed.current) return
    let current = framed.current.name
    const renderApi: RenderApi = {
      fps: RENDER_FPS,
      frameSize: FRAME_SIZE,
      choreographies: CHOREOGRAPHY_NAMES,
      framing: framed.current.framing,
      load: (next) => {
        const choreography = CHOREOGRAPHIES[next]
        if (!choreography) throw new Error(`안무가 없습니다: ${next}`)
        current = next
        framed.current = { name: next, framing: fitCamera(framingSource(next)) }
        renderApi.framing = framed.current.framing
        show(choreography, 0)
        return { duration: choreography.duration, frameCount: frameCount(choreography, RENDER_FPS) }
      },
      setFrame: (index) => show(CHOREOGRAPHIES[current], index),
      setTime: (seconds) => drawAt(CHOREOGRAPHIES[current], seconds),
    }
    window.__render = renderApi
    return () => {
      delete window.__render
    }
  }, [api, name, fitCamera, show, drawAt])

  const total = frameCount(CHOREOGRAPHIES[name], RENDER_FPS)

  return (
    <>
      <Leva hidden />
      <div style={{ width: FRAME_SIZE, height: FRAME_SIZE }}>
        <Canvas
          camera={CAMERA}
          gl={{ ...GL_OPTIONS, alpha: true }}
          // 캡처 배율에 맞춰 크게 그리고, 줄이는 것은 캡처 스크립트가 한다.
          dpr={Math.min(4, window.devicePixelRatio)}
          frameloop="never"
          onCreated={(s) => {
            s.camera.lookAt(...TARGET)
            s.gl.setClearColor(0x000000, 0)
          }}
        >
          <Lights />
          <Suspense fallback={null}>
            <Raccoon renderRef={pose} />
            <Ready onReady={handleReady} />
          </Suspense>
        </Canvas>
      </div>

      {showUi && (
        <div className="render-ui">
          <select
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setFrame(0)
            }}
          >
            {CHOREOGRAPHY_NAMES.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <button onClick={() => setFrame((f) => Math.max(0, f - 1))}>◀</button>
          <input type="range" min={0} max={total - 1} value={frame} onChange={(e) => setFrame(Number(e.target.value))} />
          <button onClick={() => setFrame((f) => Math.min(total - 1, f + 1))}>▶</button>
          <span>
            {frame} / {total - 1} 프레임 · {frameTime(CHOREOGRAPHIES[name], frame, RENDER_FPS).toFixed(3)}초 · {RENDER_FPS}fps
          </span>
        </div>
      )}
    </>
  )
}
