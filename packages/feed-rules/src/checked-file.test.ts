import { it, expect, describe } from 'vitest'

import { checkedFileIn } from './checked-file'

const answer = JSON.stringify(
  {
    checked: true,
    file: 'aw://attachment/f-1',
    name: 'Invoice {MZ4}.pdf',
    what: 'Invoice MZ4',
    recipient: 'Vlad',
    status: 'refused',
    verdict: 'It is MZ3.',
  },
  null,
  2,
)

describe('checkedFileIn', () => {
  it('файл из ответа проверки, и с припиской провайдера о картинке', () => {
    const file = {
      id: 'f-1',
      name: 'Invoice {MZ4}.pdf',
      what: 'Invoice MZ4',
      recipient: 'Vlad',
      status: 'refused',
      verdict: 'It is MZ3.',
    }

    expect(checkedFileIn(answer)).toEqual(file)
    expect(checkedFileIn(`${answer}\n[Image: source: /tmp/a.jpg]`)).toEqual(file)
  })

  it('список полки, чужой и обрезанный ответ - не карточка', () => {
    expect(checkedFileIn('{ "files": [{ "file": "aw://attachment/f-1" }] }')).toBeNull()
    expect(checkedFileIn('{ "checked": true, "tab": 5 }')).toBeNull()
    expect(checkedFileIn(answer.slice(0, 80))).toBeNull()
  })
})
