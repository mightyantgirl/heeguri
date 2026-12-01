import { useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import type { Mesh } from 'three'

export const PART_NAMES = ['head', 'body', 'arm_L', 'arm_R', 'tail', 'foot_L', 'foot_R', 'tie'] as const
export type PartName = (typeof PART_NAMES)[number]
export type PartRefs = Record<PartName, RefObject<Mesh | null>>

export function useRaccoonRefs(): PartRefs {
  const head = useRef<Mesh>(null)
  const body = useRef<Mesh>(null)
  const arm_L = useRef<Mesh>(null)
  const arm_R = useRef<Mesh>(null)
  const tail = useRef<Mesh>(null)
  const foot_L = useRef<Mesh>(null)
  const foot_R = useRef<Mesh>(null)
  const tie = useRef<Mesh>(null)
  return useMemo(() => ({ head, body, arm_L, arm_R, tail, foot_L, foot_R, tie }), [])
}
