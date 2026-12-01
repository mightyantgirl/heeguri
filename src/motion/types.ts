import type { PartName } from '../components/useRaccoonRefs'

export type Vec3 = [number, number, number]

/** root는 캐릭터 전체(발바닥 중앙 기준). 점프, 스쿼시, 등장처럼 몸 전체가 움직일 때 쓴다. */
export type TargetName = PartName | 'root'

/** 기본 포즈에 더하는 값. 생략한 항목은 0이다. */
export interface Offset {
  position?: Vec3
  /** 도(degree) */
  rotation?: Vec3
  /** 더하는 값이다. 0이면 변화 없음, [0, 0.03, 0]이면 scale Y 1.03 */
  scale?: Vec3
}

export type Offsets = Partial<Record<TargetName, Offset>>

export type MotionState = 'intro' | 'idle' | 'click' | 'choreo'

/** 한 프레임에서 모든 모션이 공유하는 입력 */
export interface MotionFrame {
  state: MotionState
  /** 현재 상태에 들어온 뒤 지난 시간(초) */
  stateTime: number
  /** 모델이 나타난 뒤 지난 시간(초). idle처럼 계속 도는 모션에 쓴다. */
  elapsed: number
  delta: number
}

export type Sample = (frame: MotionFrame) => Offsets

/** 상태 하나를 차지하는 모션(intro, click)의 시간 설정 */
export interface Timing {
  /** 상태가 유지되는 시간(초) */
  duration: number
  /** 이 상태일 때의 idle 강도(0 ~ 1) */
  idleWeight: number
}
