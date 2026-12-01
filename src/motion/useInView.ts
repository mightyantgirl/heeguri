import { useEffect, useRef } from 'react'

/** 요소가 화면에 threshold 비율 이상 보인 적이 있으면 true가 되는 ref */
export function useHasBeenInView(element: Element, threshold: number) {
  const seen = useRef(false)

  useEffect(() => {
    if (seen.current) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting && e.intersectionRatio >= threshold)) {
          seen.current = true
          observer.disconnect()
        }
      },
      { threshold },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [element, threshold])

  return seen
}
