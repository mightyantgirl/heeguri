import type { Choreography } from '../timeline'

export interface ChoreographyParam {
  value: number
  min: number
  max: number
  step: number
  label: string
}

export interface ChoreographyDef {
  name: string
  /** leva에서 조절할 값. 안무 이름의 폴더에 나온다. */
  params?: Record<string, ChoreographyParam>
  /** 설정값으로 안무를 만든다. */
  build: (values: Record<string, number>) => Choreography
}
