import { defineChoreography } from '../timeline'

/**
 * 타임라인 도구 확인용 예제. 이징 5가지와 표정 트랙을 모두 쓴다. 실제 안무가 생기면 지워도 된다.
 * 몸통 scale을 바꾸면 다른 파츠가 따라가지 않으므로, 전체 눌림은 root scale로 준다.
 */
export const sample = defineChoreography({
  name: 'sample',
  duration: 2.4,
  tracks: {
    root: {
      position: [
        [0, [0, 0, 0]],
        [0.3, [0, 0, 0]],
        [0.55, [0, 0.07, 0], 'easeOutCubic'],
        [0.8, [0, 0, 0], 'easeInQuad'],
        [2.4, [0, 0, 0]],
      ],
      scale: [
        [0, [0, 0, 0]],
        [0.25, [0.04, -0.06, 0.04], 'easeOutCubic'],
        [0.45, [-0.02, 0.04, -0.02], 'easeOutCubic'],
        [0.8, [0.04, -0.06, 0.04], 'easeInQuad'],
        [1.3, [0, 0, 0], 'spring'],
      ],
    },
    head: {
      rotation: [
        [0, [0, 0, 0]],
        [0.8, [0, 0, 0]],
        [1.2, [0, 0, 10], 'easeOutBack'],
        [1.7, [0, 0, -8], 'easeInOutSine'],
        [2.3, [0, 0, 0], 'easeInOutSine'],
      ],
    },
    // arm_L은 +가 올리기, arm_R은 -가 올리기
    arm_L: {
      rotation: [
        [0, [0, 0, 0]],
        [0.8, [0, 0, 0]],
        [1.2, [0, 0, 55], 'easeOutBack'],
        [1.8, [0, 0, 55]],
        [2.3, [0, 0, 0], 'easeInOutSine'],
      ],
    },
    arm_R: {
      rotation: [
        [0, [0, 0, 0]],
        [0.8, [0, 0, 0]],
        [1.2, [0, 0, -55], 'easeOutBack'],
        [1.8, [0, 0, -55]],
        [2.3, [0, 0, 0], 'easeInOutSine'],
      ],
    },
    tail: {
      rotation: [
        [0, [0, 0, 0]],
        [0.8, [0, 0, 0]],
        [1.1, [0, 20, 0], 'easeOutCubic'],
        [1.5, [0, -20, 0], 'easeInOutSine'],
        [2.4, [0, 0, 0], 'spring'],
      ],
    },
  },
  // 표정 텍스처가 아직 없어 화면에는 반영되지 않는다.
  face: [
    [0.2, 'smile'],
    [2.0, 'default'],
  ],
})
