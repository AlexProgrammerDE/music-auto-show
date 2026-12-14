import { describe, expect, it } from "bun:test"

import { canvasBitmapSize } from "@/lib/canvas"

describe("canvasBitmapSize", () => {
  it("matches the CSS size at standard pixel density", () => {
    expect(canvasBitmapSize(320, 144, 1)).toStrictEqual({
      width: 320,
      height: 144,
      pixelRatio: 1,
    })
  })

  it("renders sharply on high-density displays without unbounded allocation", () => {
    expect(canvasBitmapSize(320, 144, 2)).toStrictEqual({
      width: 640,
      height: 288,
      pixelRatio: 2,
    })
    expect(canvasBitmapSize(320, 144, 4)).toStrictEqual({
      width: 640,
      height: 288,
      pixelRatio: 2,
    })
  })
})
