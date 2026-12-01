/**
 * 두 스크린샷(Buffer)이 사실상 같은지 본다.
 * 자세가 완전히 같아도 렌더링 반올림으로 픽셀 한두 개가 1~2단계 달라질 수 있어 그만큼은 허용한다.
 */
export async function nearlySame(page, a, b) {
  const diff = await page.evaluate(
    async (images) => {
      const [A, B] = await Promise.all(
        images.map(async (data) => {
          const img = new Image()
          img.src = 'data:image/png;base64,' + data
          await img.decode()
          const context = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')
          context.drawImage(img, 0, 0)
          return context.getImageData(0, 0, img.width, img.height).data
        }),
      )
      let pixels = 0
      let max = 0
      for (let p = 0; p < A.length; p += 4) {
        const v = Math.max(...[0, 1, 2, 3].map((k) => Math.abs(A[p + k] - B[p + k])))
        if (v) pixels++
        max = Math.max(max, v)
      }
      return { pixels, max }
    },
    [a.toString('base64'), b.toString('base64')],
  )
  return diff.pixels <= 5 && diff.max <= 2
}
