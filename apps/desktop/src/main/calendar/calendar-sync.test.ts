import { rm, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { CalendarFailure, CalendarSourceDraft } from '@shared/calendar'

import { Vault } from '../storage/vault'
import { CalendarClock } from './calendar-clock'
import { CalendarService } from './calendar-service'
import { CalendarStore } from './calendar-store'
import { CalendarSync } from './calendar-sync'
import type { AiSource } from './calendar-sync'
import type { AiRead, AiReadPlan } from './ai/calendar-ai-run'

const plainCipher = {
  available: () => true,
  encrypt: (text: string) => Buffer.from(text),
  decrypt: (data: Buffer) => data.toString(),
}

const NOW = new Date(2026, 10, 23, 9).getTime()

/** Рабочий Outlook в браузере с запасным путём по экрану - окном KVM. */
const outlook: CalendarSourceDraft = {
  id: null,
  kind: 'ai-browser',
  name: 'Work Outlook',
  color: 1,
  visible: true,
  inOverlaps: true,
  connectorId: 'b',
  profile: 'Work',
  url: 'https://outlook.office.com/calendar/view/week',
  instructions: 'The laptop shows Outlook in the KVM window.',
  timeZone: null,
  allowClicks: true,
  signIn: null,
  screen: { connectorId: 'c', app: 'JetKVM' },
  weeksAhead: 1,
  ai: [{ provider: 'claude', model: '', effort: '' }],
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 10))

/** Прочитанное, которое сервис ещё пишет на диск. */
const writes: Promise<void>[] = []

/** Чтение кончается записью: ждать её саму, а не угадывать время - на занятой машине его не хватает. */
const settle = async () => {
  await tick()
  while (writes.length > 0) {
    await Promise.all(writes.splice(0))
    await tick()
  }
}

const watched = (service: CalendarService): CalendarService => {
  const applyRead = service.applyRead.bind(service)

  service.applyRead = (...read) => {
    const write = applyRead(...read)

    writes.push(write)

    return write
  }

  return service
}

/**
 * Читатель ИИ понарошку: браузер всегда разлогинен, экран читается, только если план его пускает
 * сейчас или человек «отошёл». Помнит планы, с которыми его звали.
 */
const fakeReader = (person: { away: boolean }) => {
  const plans: AiReadPlan[] = []
  const ai = (_source: AiSource, plan: AiReadPlan): Promise<AiRead> => {
    plans.push(plan)

    const browser = plan.browser ? { ok: false as const, failure: 'login-required' as const } : null
    const screenNow = plan.screen === 'now' || (plan.screen === 'away' && person.away)

    if (plan.screen === 'never' || (!screenNow && plan.screen === 'away')) {
      return Promise.resolve({ result: browser, screenLeft: plan.screen === 'away' })
    }

    return Promise.resolve({
      result: { ok: true, events: [], covered: { from: NOW, to: NOW + 1 }, byAi: true },
      screenLeft: false,
    })
  }

  return { plans, ai }
}

describe('CalendarSync and the screen that waits for the person (ADR 0177)', () => {
  let dir = ''

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'aw-calendar-away-'))
  })

  afterEach(async () => {
    // Папку убирают, когда в неё уже ничего не пишут.
    await settle()
    await rm(dir, { recursive: true, force: true })
  })

  const setup = async (person: { away: boolean }) => {
    const service = watched(
      await CalendarService.load({
        store: CalendarStore.inDir(dir, await Vault.load(join(dir, 'calendar.vault'), plainCipher)),
        now: () => NOW,
        onState: () => undefined,
        post: () => undefined,
        zone: () => 'UTC',
        clockFormat: () => '24h',
      }),
    )
    const reader = fakeReader(person)
    const sync = new CalendarSync(
      service,
      { direct: () => Promise.reject(new Error('нет прямых')), ai: reader.ai },
      () => NOW,
    )
    const failures: CalendarFailure[] = []

    sync.onUnattendedFailure = (_source, failure) => failures.push(failure)

    const saved = await service.save(outlook)

    if (!saved.outcome.ok) throw new Error('источник не сохранился')

    return { service, sync, reader, failures, id: saved.outcome.id }
  }

  it('in the morning the browser goes first and the screen waits until the person steps away', async () => {
    const person = { away: false }
    const { service, sync, reader, failures, id } = await setup(person)
    const source = service.source(id)

    sync.syncMorning(source ? [source] : [])
    await settle()

    expect(reader.plans).toEqual([{ browser: true, screen: 'away' }])
    expect(sync.awaiting()).toEqual([id])
    expect(service.state().sources[0]?.sync).toMatchObject({
      phase: 'away',
      failure: 'login-required',
    })
    // Экран остался на потом - это не сбой: карточку «не прочитан» пока не шлём.
    expect(failures).toEqual([])

    person.away = true
    sync.retryAway()
    await settle()

    expect(reader.plans.at(-1)).toEqual({ browser: false, screen: 'away' })
    expect(sync.awaiting()).toEqual([])
    expect(service.state().sources[0]?.sync).toMatchObject({ phase: 'idle', failure: null })
    sync.stop()
  })

  it('the button reads the screen at once, a chat never takes it', async () => {
    const { sync, reader, id } = await setup({ away: false })

    sync.syncFromAi(true)
    await settle()
    sync.sync(id, true)
    await settle()

    expect(reader.plans).toEqual([
      { browser: true, screen: 'never' },
      { browser: true, screen: 'now' },
    ])
    expect(sync.awaiting()).toEqual([])
    sync.stop()
  })

  it('the end of the work day and Stop drop the wait', async () => {
    const { service, sync, id } = await setup({ away: false })
    const source = service.source(id)

    sync.syncMorning(source ? [source] : [])
    await settle()
    expect(sync.awaiting()).toEqual([id])

    sync.dropAway()
    expect(sync.awaiting()).toEqual([])
    expect(service.state().sources[0]?.sync.phase).toBe('idle')

    sync.syncMorning(source ? [source] : [])
    await settle()
    sync.cancel(id)
    expect(sync.awaiting()).toEqual([])
    sync.stop()
  })

  it('the clock starts the morning, shows a card while the screen waits and closes it once read', async () => {
    const person = { away: false }
    const { service, sync } = await setup(person)
    const posted: { id: string; title: string }[] = []
    const closed: [string, string][] = []
    const clock = new CalendarClock(
      service,
      sync,
      {
        post: (item) => posted.push(item),
        close: (id, outcome) => closed.push([id, outcome]),
        openId: () => null,
      },
      () => person.away,
      () => NOW,
    )

    await clock.tick()
    await settle()
    await clock.tick()

    expect(posted.map((item) => item.title)).toEqual(['Calendar waits for a free screen'])

    person.away = true
    await clock.tick()
    await settle()
    await clock.tick()

    expect(closed).toEqual([[posted[0]?.id, 'done']])
    sync.stop()
  })

  it('after an IDE restart the clock waits for the screen again and keeps its card', async () => {
    const person = { away: false }
    const first = await setup(person)
    const posted: { id: string; title: string }[] = []
    const closed: [string, string][] = []
    const notices = {
      post: (item: { id: string; title: string }) => posted.push(item),
      close: (id: string, outcome: string) => closed.push([id, outcome]),
      openId: (prefix: string) =>
        posted.find((item) => item.id.startsWith(prefix) && !closed.some(([id]) => id === item.id))
          ?.id ?? null,
    }
    const clockOf = (service: CalendarService, sync: CalendarSync) =>
      new CalendarClock(
        service,
        sync,
        notices,
        () => person.away,
        () => NOW,
      )

    await clockOf(first.service, first.sync).tick()
    await settle()
    await clockOf(first.service, first.sync).tick()
    first.sync.stop()
    expect(posted).toHaveLength(1)

    // Перезапуск: сервис с диска, память синка и часов пуста.
    const service = watched(
      await CalendarService.load({
        store: CalendarStore.inDir(dir, await Vault.load(join(dir, 'calendar.vault'), plainCipher)),
        now: () => NOW,
        onState: () => undefined,
        post: () => undefined,
        zone: () => 'UTC',
        clockFormat: () => '24h',
      }),
    )
    const reader = fakeReader(person)
    const sync = new CalendarSync(
      service,
      { direct: () => Promise.reject(new Error('нет прямых')), ai: reader.ai },
      () => NOW,
    )
    const clock = clockOf(service, sync)

    await clock.tick()
    expect(sync.awaiting()).toEqual([first.id])
    expect(posted).toHaveLength(1)

    person.away = true
    await clock.tick()
    await settle()
    await clock.tick()

    expect(reader.plans).toEqual([{ browser: false, screen: 'away' }])
    expect(closed).toEqual([[posted[0]?.id, 'done']])
    sync.stop()
  })
})
