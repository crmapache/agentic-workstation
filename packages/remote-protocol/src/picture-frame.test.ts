import { it, expect, describe } from 'vitest'

import { isAudioBody } from './audio-frame'
import { encodeBody } from './body'
import { parsePhoneMessage } from './phone-messages'
import { isPictureBody, decodePictureFrame, encodePictureFrame } from './picture-frame'

describe('кадр живой картинки', () => {
  it('туда и обратно; не путается ни со звуком, ни с JSON', () => {
    const body = encodePictureFrame({ n: 70_000, picture: new Uint8Array([1, 2, 3]) })

    expect(decodePictureFrame(body)).toEqual({ n: 70_000, picture: new Uint8Array([1, 2, 3]) })
    expect(isAudioBody(body)).toBe(false)
    expect(isPictureBody(encodeBody({ p: 1, k: 'pong' }))).toBe(false)
    expect(decodePictureFrame(new Uint8Array([4]))).toBeNull()
  })

  it('слова телефона: смотреть, хватит, показал', () => {
    const conversationId = '4386a207-b806-44a5-ada7-828319a55569'

    expect(
      parsePhoneMessage({ p: 1, k: 'live', act: 'watch', conversationId, pictures: true }),
    ).not.toBeNull()
    expect(parsePhoneMessage({ p: 1, k: 'live', act: 'seen', n: 3 })).not.toBeNull()
    expect(parsePhoneMessage({ p: 1, k: 'live', act: 'stop' })).not.toBeNull()
    expect(parsePhoneMessage({ p: 1, k: 'live', act: 'watch', conversationId: '../x' })).toBeNull()
  })
})
