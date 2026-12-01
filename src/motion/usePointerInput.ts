import { useEffect, useRef } from 'react'
import type { PointerInput } from './pointerPose'

const nowSeconds = () => performance.now() / 1000

/**
 * 창 전체에서 포인터를 듣는다. R3F의 state.pointer는 캔버스 밖으로 나간 것을 알려주지 않고,
 * leva 패널처럼 캔버스를 덮는 요소 위에서는 갱신되지 않는다.
 */
export function usePointerInput(element: HTMLElement) {
  // 처음에는 오래전에 움직인 것으로 두어 정면을 본다.
  const input = useRef<PointerInput>({ x: 0, y: 0, movedAt: -1e9, leftAt: null, touch: false })

  useEffect(() => {
    const look = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      input.current = {
        x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
        y: 1 - ((event.clientY - rect.top) / rect.height) * 2,
        movedAt: nowSeconds(),
        leftAt: null,
        touch: event.pointerType === 'touch',
      }
    }
    const leave = () => {
      input.current.leftAt ??= nowSeconds()
    }
    const out = (event: PointerEvent) => {
      // relatedTarget이 없으면 창 밖으로 나간 것이다. 터치는 손을 떼도 잠시 바라본다.
      if (event.pointerType !== 'touch' && event.relatedTarget === null) leave()
    }

    window.addEventListener('pointermove', look, { passive: true })
    window.addEventListener('pointerdown', look, { passive: true })
    window.addEventListener('pointerout', out)
    window.addEventListener('blur', leave)
    return () => {
      window.removeEventListener('pointermove', look)
      window.removeEventListener('pointerdown', look)
      window.removeEventListener('pointerout', out)
      window.removeEventListener('blur', leave)
    }
  }, [element])

  return input
}
