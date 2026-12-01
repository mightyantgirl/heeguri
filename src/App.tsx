import { Suspense, useLayoutEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import { Leva } from 'leva'
import type { Group } from 'three'
import { Lights } from './components/Lights'
import { Model as Raccoon } from './components/Raccoon'
import { CAMERA, GL_OPTIONS, TARGET, shadowProps } from './scene'

// 임시 이미지(현재 모델의 정면 렌더). 원본 PNG를 받으면 이 파일만 교체한다.
const FALLBACK_URL = '/images/raccoon-fallback.png'

/** Suspense fallback. Canvas 안에서는 DOM을 그리지 않고 로딩 상태만 알린다. */
function LoadingSignal({ onChange }: { onChange: (loading: boolean) => void }) {
  useLayoutEffect(() => {
    onChange(true)
    return () => onChange(false)
  }, [onChange])
  return null
}

export default function App() {
  const [loading, setLoading] = useState(true)
  const shadowRef = useRef<Group>(null)

  return (
    <>
      {/* 임시 이미지는 같은 카메라의 정사각형 렌더라서, 높이를 화면에 맞추면 모델 위치와 거의 겹친다. */}
      {loading && <img className="fallback" src={FALLBACK_URL} alt="너구리 캐릭터를 불러오는 중" />}
      <Leva collapsed={false} />
      <Canvas
        camera={CAMERA}
        dpr={[1, 2]}
        gl={GL_OPTIONS}
        onCreated={(state) => {
          state.camera.lookAt(...TARGET)
          // 개발 중에만: 색감 확인 스크립트가 렌더러와 씬의 실제 값을 읽고 바꿀 수 있게 한다.
          if (import.meta.env.DEV) Object.assign(window, { __three: state })
        }}
      >
        <Lights />

        <Suspense fallback={<LoadingSignal onChange={setLoading} />}>
          <Raccoon shadowRef={shadowRef} />
          <ContactShadows ref={shadowRef} {...shadowProps} />
        </Suspense>

        {import.meta.env.DEV && <OrbitControls target={TARGET} />}
      </Canvas>
    </>
  )
}
