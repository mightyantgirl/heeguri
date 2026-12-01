import { useLayoutEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { Environment, Lightformer } from '@react-three/drei'
import { useControls } from 'leva'
import { LOOK_CONFIG } from '../motion/config'

const WHITE = '#ffffff'
const { softboxes, key: keyLight, rim: rimLight } = LOOK_CONFIG

const range = (value: number, min: number, max: number, step: number, label: string) => ({
  value,
  min,
  max,
  step,
  label,
})

/** 흰색 조명만 쓰는 스튜디오 조명. 값은 LOOK_CONFIG, leva의 light 폴더에서 조절한다. */
export function Lights() {
  const { exposure, envIntensity, ambient, key, rim } = useControls(
    'light',
    {
      exposure: range(LOOK_CONFIG.exposure, 0.3, 2, 0.01, 'exposure'),
      envIntensity: range(LOOK_CONFIG.envIntensity, 0, 3, 0.01, '환경 세기'),
      ambient: range(LOOK_CONFIG.ambient, 0, 1, 0.01, 'ambient'),
      key: range(keyLight.intensity, 0, 4, 0.01, '키라이트'),
      rim: range(rimLight.intensity, 0, 3, 0.01, '림라이트'),
    },
    { collapsed: true },
  )

  const gl = useThree((state) => state.gl)
  useLayoutEffect(() => {
    gl.toneMappingExposure = exposure
  }, [gl, exposure])

  return (
    <>
      <ambientLight color={WHITE} intensity={ambient} />
      {/* 정면 위쪽의 키라이트 */}
      <directionalLight name="key" color={WHITE} intensity={key} position={keyLight.position} />
      {/* 뒤쪽 위의 약한 림라이트 */}
      <directionalLight name="rim" color={WHITE} intensity={rim} position={rimLight.position} />

      {/* 가장자리까지 빛이 돌아 들어오게 하는 스튜디오 환경. 화면 배경에는 보이지 않는다. */}
      <Environment resolution={256} environmentIntensity={envIntensity}>
        {/* 스튜디오의 벽과 바닥에서 반사되는 중립색 */}
        <color attach="background" args={[LOOK_CONFIG.studioColor]} />
        {Object.entries(softboxes).map(([name, box]) => (
          <Lightformer
            key={name}
            form="rect"
            color={WHITE}
            intensity={box.intensity}
            position={box.position}
            scale={box.scale}
            target={[0, 0.5, 0]}
          />
        ))}
      </Environment>
    </>
  )
}
