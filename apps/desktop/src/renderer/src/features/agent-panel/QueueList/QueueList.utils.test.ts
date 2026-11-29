import { it, expect, describe } from 'vitest'

import { queueHintKey, queuePictures, sendStopsTurn } from './QueueList.utils'

describe('картинки очереди', () => {
  it('вставленная без файла - по месту среди вставленных; с файлом и выбранная - файлом', () => {
    const queued = (image: number) => ({
      kind: 'queued',
      conversationId: 'c1',
      queuedId: 'q1',
      image,
    })
    const pictures = queuePictures(
      [
        { kind: 'text', value: 'look ' },
        { kind: 'chip', chip: { kind: 'img', value: 'Image #4' } },
        { kind: 'chip', chip: { kind: 'img', value: 'shot.png' } },
        { kind: 'chip', chip: { kind: 'img', value: 'Image #5', path: '/p/pasted.png' } },
        { kind: 'chip', chip: { kind: 'img', value: 'Image #6' } },
      ],
      'c1',
      'q1',
    )

    expect(pictures).toEqual([
      null,
      { place: queued(0) },
      { place: { kind: 'file', path: 'shot.png' }, name: 'shot.png' },
      // Записанную вставку IDE со временем убирает - тогда байты очереди.
      { place: { kind: 'file', path: '/p/pasted.png' }, fallback: queued(1) },
      { place: queued(2) },
    ])
  })
})

describe('подпись очереди', () => {
  it('во время хода - по его концу; без хода - что держит', () => {
    expect(queueHintKey(true, 'reopened')).toBe('agentPanel.queue.hint')
    expect(queueHintKey(false, 'reopened')).toBe('agentPanel.queue.afterReopen')
    expect(queueHintKey(false, 'paused')).toBe('agentPanel.queue.afterYou')
    expect(queueHintKey(false, 'blocked')).toBe('agentPanel.queue.held')
    expect(queueHintKey(false, undefined)).toBe('agentPanel.queue.held')
  })
})

describe('«отправить сейчас» и идущий ход', () => {
  it('агент без слов посреди хода (Kimi) - ход останавливается; без хода - просто уходит', () => {
    expect(sendStopsTurn(true, false, 'save the password')).toBe(true)
    expect(sendStopsTurn(false, false, 'save the password')).toBe(false)
  })

  it('Claude читает посреди хода, а команду «/» - только после остановки', () => {
    expect(sendStopsTurn(true, true, 'also check the tests')).toBe(false)
    expect(sendStopsTurn(true, true, '  /compact')).toBe(true)
    expect(sendStopsTurn(true, true, '/ not a command')).toBe(false)
  })
})
