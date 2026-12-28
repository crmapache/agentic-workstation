import { it, expect, describe } from 'vitest'

import { freshIn } from './fresh.ts'
import { threadIn, threadLink } from './link.ts'
import { OWNER } from './thread.ts'
import type { Message } from './thread.ts'

const say = (id: string, uid: string, more: Partial<Message> = {}): Message => ({
  id,
  uid,
  by: uid,
  time: 0,
  text: id,
  ...more,
})
const idsOf = (...args: Parameters<typeof freshIn>) => freshIn(...args).map((one) => one.id)

describe('новые ответы гостю', () => {
  const asked = say('ask', 'g1')
  const answers = [say('a1', OWNER), say('a2', 'g2')]

  it('всё после его слов, кто бы ни ответил', () => {
    expect(idsOf([asked, ...answers], 'g1')).toEqual(['a1', 'a2'])
  })

  it('виденное и то, на что он уже ответил, не новое', () => {
    expect(idsOf([asked, ...answers], 'g1', 'a1')).toEqual(['a2'])
    expect(idsOf([asked, ...answers, say('thanks', 'g1')], 'g1', 'a1')).toEqual([])
  })

  it('ветка, где он не писал, его не зовёт', () => {
    expect(idsOf([asked, ...answers], 'g3')).toEqual([])
  })

  it('удалённый ответ не зовёт, а пропавшая память не прячет', () => {
    expect(idsOf([asked, say('a1', OWNER, { gone: true })], 'g1')).toEqual([])
    expect(idsOf([asked, ...answers], 'g1', 'no-such')).toEqual(['a1', 'a2'])
  })

  it('порядок решают сообщения, а не часы', () => {
    const late = say('ask', 'g1', { time: 5000 })
    expect(idsOf([late, say('a1', OWNER, { time: 1000 })], 'g1')).toEqual(['a1'])
  })
})

describe('ссылка на ветку', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e'

  it('читается обратно', () => {
    const link = threadLink('https://pages.test/abc', id)
    expect(link).toBe(`https://pages.test/abc#c-${id}`)
    expect(threadIn(new URL(link).hash)).toBe(id)
  })

  it('чужой хвост адреса - не ветка', () => {
    expect(['', '#', '#one', `#${id}`, '#c-1', `#c-${id}<b>`].map(threadIn)).toEqual(
      Array(6).fill(null),
    )
  })
})
