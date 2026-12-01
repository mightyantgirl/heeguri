import { celebrate } from './celebrate'
import { greet } from './greet'
import { sample } from './sample'
import type { ChoreographyDef } from './types'

/** leva 드롭다운과 /render 페이지에 나오는 목록. 새 안무는 여기에 추가한다. */
export const CHOREOGRAPHY_DEFS: ChoreographyDef[] = [celebrate, greet, { name: sample.name, build: () => sample }]

export const CHOREOGRAPHY_NAMES = CHOREOGRAPHY_DEFS.map((d) => d.name)

export const defaultParams = ({ params = {} }: ChoreographyDef): Record<string, number> =>
  Object.fromEntries(Object.entries(params).map(([key, p]) => [key, p.value]))

/** 설정값을 일부만 주면 나머지는 기본값을 쓴다. 이름이 없으면 null */
export function buildChoreography(name: string, overrides: Record<string, number> = {}) {
  const def = CHOREOGRAPHY_DEFS.find((d) => d.name === name)
  return def ? def.build({ ...defaultParams(def), ...overrides }) : null
}
