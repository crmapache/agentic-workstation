import { it, expect, describe } from 'vitest'

import { ByteCache } from './byte-cache.ts'
import { Slots } from './slots.ts'

describe('готовые ответы в памяти', () => {
  it('своя версия отдаётся, другая собирается заново, лишнее вытесняет самое давнее', () => {
    const cache = new ByteCache<{ bytes: number; name: string }>(10)
    cache.put('a', '1', { bytes: 4, name: 'a1' })
    cache.put('b', '1', { bytes: 4, name: 'b1' })
    expect(cache.find('a', '1')?.name).toBe('a1')
    expect(cache.find('a', '2')).toBeNull()

    cache.put('c', '1', { bytes: 4, name: 'c1' })
    expect(cache.find('b', '1')).toBeNull()
    expect(cache.find('a', '1')?.name).toBe('a1')
  })

  it('ответ больше потолка держится один, пока не придёт следующий', () => {
    const cache = new ByteCache<{ bytes: number }>(10)
    cache.put('big', '1', { bytes: 50 })
    expect(cache.find('big', '1')).not.toBeNull()
    cache.put('small', '1', { bytes: 1 })
    expect(cache.find('big', '1')).toBeNull()
  })
})

describe('места на отдачу файлов', () => {
  it('сверх своего - в очередь, а не отказ; освободилось - следующий', async () => {
    const slots = new Slots({ perKey: 1, total: 2, waitMs: 1000 })
    const first = await slots.acquire('a')
    const second = slots.acquire('a')
    const other = await slots.acquire('b')
    expect(other).not.toBeNull()

    first?.()
    first?.()
    expect(await second).not.toBeNull()
  })

  it('не дождался - null, и место в очереди он не держит', async () => {
    const slots = new Slots({ perKey: 1, total: 1, waitMs: 20 })
    const first = await slots.acquire('a')
    expect(await slots.acquire('b')).toBeNull()
    first?.()
    expect(await slots.acquire('b')).not.toBeNull()
  })
})
