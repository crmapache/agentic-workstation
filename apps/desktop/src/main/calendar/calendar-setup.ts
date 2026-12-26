import { join } from 'node:path'

import { powerMonitor, powerSaveBlocker } from 'electron'

import type { CalendarSource, CalendarSignIns, GoogleCalendarsOutcome } from '@shared/calendar'
import type { ClockFormat } from '@shared/clock'
import type { InboxItem } from '@shared/inbox'
import type { ProviderId } from '@shared/providers'
import { MINUTE_MS, SECOND_MS } from '@shared/time-units'
import { machineTimeZone } from '@shared/zone-time'

import type { ConnectorsService } from '../connectors/connectors-service'
import type { InboxService } from '../inbox/inbox-service'
import { broadcast } from '../ipc/broadcast'
import type { ScenarioProvider } from '../providers/scenario-provider'
import type { SecretBook } from '../secrets/secret-book'
import { ELECTRON_CIPHER } from '../storage/electron-cipher'
import { Vault } from '../storage/vault'
import { onTimeZoneChange } from '../time-zone/zone-watch'
import { CalendarClock } from './calendar-clock'
import { unattendedFailureCard } from './calendar-morning'
import { CalendarService } from './calendar-service'
import { signInEntry, signInOptions } from './calendar-sign-ins'
import type { SourceResult } from './calendar-snapshot'
import { CalendarStore } from './calendar-store'
import { CalendarSync } from './calendar-sync'
import type { SyncWindow } from './calendar-window'
import { CalendarAiReader } from './ai/calendar-ai-run'
import { readGoogle, listGoogleCalendars } from './sources/google-source'
import { readIcs } from './sources/ics-source'

export type CalendarRuntime = {
  service: CalendarService
  sync: CalendarSync
  /** Календари аккаунта Google коннектора - для формы источника. */
  googleCalendars: (connectorId: string) => Promise<GoogleCalendarsOutcome>
  /** Общие записи входа хранилища - для формы источника (ADR 0177). */
  signIns: () => CalendarSignIns
  /**
   * Номер перемены календаря - растёт с каждым новым состоянием (события, синк, накладки).
   * Телефон (ADR 0232) по нему перечитывает открытый календарь.
   */
  revision: () => number
  /** Слушатели перемены состояния: телефон и синхронизация настроек. */
  onChanged: (listener: () => void) => void
  shutdown: () => void
}

/**
 * Человек отошёл: столько не трогал компьютер, и экран не заперт. Меньше - мышь ещё в руке;
 * больше - дисплей успевает уснуть (у маков по умолчанию через несколько минут).
 */
const AWAY_MS = 3 * MINUTE_MS

const isAway = () => powerMonitor.getSystemIdleState(AWAY_MS / SECOND_MS) === 'idle'

/** Дисплей не засыпает, пока ИИ читает экран: снимки уснувшего экрана - чёрные. */
const keepAwake = (): (() => void) => {
  const id = powerSaveBlocker.start('prevent-display-sleep')

  return () => powerSaveBlocker.stop(id)
}

/** Прямое чтение: Google - входом коннектора, ICS - по ссылке из хранилища. */
const directReader =
  (service: CalendarService, connectors: ConnectorsService) =>
  async (
    source: CalendarSource,
    window: SyncWindow,
    signal: AbortSignal,
  ): Promise<SourceResult> => {
    const read =
      source.kind === 'google'
        ? await (async () => {
            const session = connectors.calendar.google(source.connectorId, signal)

            if (typeof session === 'string') return { ok: false as const, failure: session }

            return readGoogle(
              (url, request) => session.request(url, request),
              source.calendarIds,
              source.id,
              window,
              signal,
            )
          })()
        : source.kind === 'ics'
          ? await (async () => {
              const url = service.icsUrl(source.id)

              if (!url) return { ok: false as const, failure: 'vault-unavailable' as const }

              return readIcs(url, source.id, window, signal, machineTimeZone())
            })()
          : { ok: false as const, failure: 'provider-unsupported' as const }

    return read.ok ? { ...read, covered: window, byAi: false } : read
  }

/**
 * Календарь звонков (ADR 0114, 0116): `calendar.json`, `calendar-events.json` и ссылки ICS в
 * своём `calendar.vault`, движок синка с таймером и чтением после сна, ИИ-читатель через шлюз с
 * допуском, часы напоминаний и утреннего синка. Новые накладки и напоминания - карточками в
 * уведомлениях IDE. Stop в капсуле Computer гасит и чтение календаря по экрану.
 */
export const startCalendar = async (setup: {
  dataDir: string
  runners: ReadonlyMap<ProviderId, ScenarioProvider>
  connectors: ConnectorsService
  inbox: InboxService
  secrets: SecretBook
  /** Формат часов IDE для времени в карточках (ADR 0206). */
  clockFormat: () => ClockFormat
}): Promise<CalendarRuntime> => {
  const vault = await Vault.load(join(setup.dataDir, 'calendar.vault'), ELECTRON_CIPHER)
  let revision = 0
  const listeners = new Set<() => void>()
  const service = await CalendarService.load({
    store: CalendarStore.inDir(setup.dataDir, vault),
    now: () => Date.now(),
    onState: (state) => {
      revision += 1
      broadcast('calendar:changed', state)
      for (const listener of listeners) listener()
    },
    post: (item) => setup.inbox.post(item),
    zone: machineTimeZone,
    clockFormat: setup.clockFormat,
  })
  const { computer } = setup.connectors
  const notices = {
    post: (item: InboxItem) => {
      setup.inbox.post(item)
    },
    close: (itemId: string, outcome: string) => setup.inbox.close(itemId, outcome),
    openId: (prefix: string) =>
      setup.inbox.all().find((item) => item.doneAt === 0 && item.id.startsWith(prefix))?.id ?? null,
  }
  const reader = new CalendarAiReader({
    connectors: setup.connectors.calendar,
    computer: {
      holding: () => computer.holding,
      ready: () => computer.state().supported && !computer.state().needsPermissions,
    },
    runners: setup.runners,
    dataDir: setup.dataDir,
    now: () => Date.now(),
    machineZone: machineTimeZone,
    knownZone: (id) => service.lastZone(id),
    signIns: (id) => signInEntry(setup.secrets, id),
    away: isAway,
    keepAwake,
    notices,
  })
  const sync = new CalendarSync(service, {
    direct: directReader(service, setup.connectors),
    ai: (source, plan, signal) => reader.read(source, plan, signal),
  })
  const clock = new CalendarClock(service, sync, notices, isAway)
  // Stop капсулы гасит и чтение календаря по экрану (ADR 0114) - своей подпиской, рядом с остальными.
  const unsubscribe = computer.onStopped((key) => reader.stop(key))
  const resumed = () => {
    sync.resumed()
    void clock.tick()
  }

  sync.onUnattendedFailure = (source, failure) =>
    setup.inbox.post(unattendedFailureCard(source, failure))
  // Кнопка Sync в карточке «не синхронизирован сегодня»: человек нажал сам - читаются все, и
  // по экрану тоже.
  setup.inbox.calendarSync = () => sync.sync(null, true)
  powerMonitor.on('resume', resumed)
  // Компьютер сменил пояс (ADR 0293): прямые источники и утренний синк - по новым часам.
  const unwatchZone = onTimeZoneChange(() => {
    sync.zoneChanged()
    void clock.tick()
  })

  sync.start()
  clock.start()

  return {
    service,
    sync,
    googleCalendars: (connectorId) => {
      const session = setup.connectors.calendar.google(connectorId, new AbortController().signal)

      return typeof session === 'string'
        ? Promise.resolve({ ok: false, failure: session })
        : listGoogleCalendars((url, request) => session.request(url, request))
    },
    signIns: () => signInOptions(setup.secrets),
    revision: () => revision,
    onChanged: (listener) => void listeners.add(listener),
    shutdown: () => {
      unsubscribe()
      powerMonitor.off('resume', resumed)
      unwatchZone()
      setup.inbox.calendarSync = null
      clock.stop()
      sync.stop()
    },
  }
}
