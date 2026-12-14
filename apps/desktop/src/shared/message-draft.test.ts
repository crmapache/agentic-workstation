import { it, expect, describe } from 'vitest'

import { isPastedImage, pastedCaption } from './message-draft'

describe('вставленная картинка', () => {
  it('подпись - «Image #N», и по ней картинку узнают обе стороны', () => {
    expect(pastedCaption(3)).toBe('Image #3')
    expect(isPastedImage({ kind: 'img', value: pastedCaption(3) })).toBe(true)
  })

  it('с байтами в чипе - вставленная при любой подписи; путь картинки и файл - нет', () => {
    expect(
      isPastedImage({ kind: 'img', value: 'shot.png', data: 'data:image/png;base64,AA' }),
    ).toBe(true)
    expect(isPastedImage({ kind: 'img', value: 'shot.png', path: '/p/shot.png' })).toBe(false)
    expect(isPastedImage({ kind: 'file', value: 'Image #1' })).toBe(false)
  })
})
