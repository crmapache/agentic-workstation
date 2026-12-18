import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import type { UpdateStatus, UpdateFailureReason } from '@shared/updates'

import { updateView, updateOfferOf, updateMarkTone } from './updates.utils'

const t = ((key: string) => key) as unknown as TFunction

const available = (patch: Partial<Extract<UpdateStatus, { kind: 'available' }>> = {}) =>
  ({
    kind: 'available',
    version: '0.1.82',
    notes: '',
    install: { mode: 'automatic' },
    dismissed: false,
    ...patch,
  }) as const

const failed = (
  reason: UpdateFailureReason,
  dismissed = false,
): Extract<UpdateStatus, { kind: 'failed' }> => ({
  kind: 'failed',
  version: '0.1.82',
  reason,
  dismissed,
})

describe('updateView', () => {
  it('новая версия ставится из приложения - одна кнопка «обновить»', () => {
    expect(updateView(t, available())).toMatchObject({
      description: 'updates.availableText',
      tone: 'neutral',
      actions: [{ id: 'install', label: 'updates.install' }],
    })
  })

  it('поставить из приложения нельзя - «скачать» и причина', () => {
    const status = available({ install: { mode: 'manual', reason: 'not-installed' } })

    expect(updateView(t, status)).toMatchObject({
      description: 'updates.manualReason.not-installed',
      actions: [{ id: 'download' }],
    })
  })

  it('сбой, который может пройти, - «повторить» первой, «скачать» второй', () => {
    const view = updateView(t, failed('download'))

    expect(view.actions.map((action) => action.id)).toEqual(['retry', 'download'])
  })

  it('чужая подпись от повтора не изменится - только «скачать»', () => {
    const view = updateView(t, failed('signature'))

    expect(view.tone).toBe('danger')
    expect(view.actions.map((action) => action.id)).toEqual(['download'])
  })

  it('загрузка - полоса с долей и без кнопок', () => {
    expect(updateView(t, { kind: 'downloading', version: '0.1.82', progress: 0.4 })).toMatchObject({
      progress: 0.4,
      actions: [],
    })
  })
})

describe('точка новой версии', () => {
  it('горит и у закрытого уведомления: версия ждёт установки', () => {
    const offer = updateOfferOf(available({ dismissed: true }))

    expect(offer).not.toBeNull()
    expect(offer && updateMarkTone(offer)).toBe('accent')
  })

  it('сбой - красная', () => {
    const offer = updateOfferOf(failed('install', true))

    expect(offer && updateMarkTone(offer)).toBe('danger')
  })

  it('нечего ждать - не горит: новее нет, качается, ставится', () => {
    expect(updateOfferOf(undefined)).toBeNull()
    expect(updateOfferOf({ kind: 'idle' })).toBeNull()
    expect(updateOfferOf({ kind: 'downloading', version: '0.1.82', progress: 0 })).toBeNull()
    expect(updateOfferOf({ kind: 'installing', version: '0.1.82' })).toBeNull()
  })
})
