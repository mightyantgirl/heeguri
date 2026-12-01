/**
 * 표정 이름 → 텍스처. 아직 표정 텍스처가 없어서 비어 있고, 요청은 무시된다.
 * 지금 머리는 재질 하나를 쓰므로, 표정을 넣을 때는 얼굴 재질 분리나 별도 메쉬가 필요하다.
 */
const FACES: Record<string, never> = {}

export function applyFace(name: string | null) {
  if (name === null || !(name in FACES)) return
}
