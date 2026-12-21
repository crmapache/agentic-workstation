import { it, expect, describe } from 'vitest'

import type {
  CalendarOptionsWire,
  CalendarSourceFormWire,
} from '@agentic-workstation/remote-protocol/planning-edit-wire-types'

import { editOf, formOf, withKind, freeColor, problemOf } from './SourceScreen.utils'

const OPTIONS: CalendarOptionsWire = {
  google: [{ connectorId: 'g1', label: 'max@x.io', calendars: [] }],
  browsers: [{ connectorId: 'b1', label: 'Chrome', profiles: [{ id: 'Max', label: 'Max' }] }],
  screens: [],
  signIns: [],
}

const source = (over: Partial<CalendarSourceFormWire>): CalendarSourceFormWire => ({
  id: 's1',
  name: 'Work',
  color: 0,
  kind: 'ics',
  phase: 'idle',
  lastOkAt: null,
  failure: null,
  visible: true,
  inOverlaps: true,
  urlMask: 'https://ics.example/…',
  connectorId: '',
  calendarIds: [],
  profile: '',
  url: '',
  instructions: '',
  allowClicks: false,
  signIn: null,
  app: '',
  weeksAhead: 0,
  count: 3,
  ...over,
})

describe('форма источника календаря (ADR 0259)', () => {
  it('новый - Google единственного аккаунта и самый редкий цвет', () => {
    const form = formOf(null, OPTIONS, [source({ color: 0 }), source({ color: 1 })])

    expect(form).toMatchObject({ kind: 'google', connectorId: 'g1', color: 2, allowClicks: true })
    expect(freeColor([])).toBe(0)
  })

  it('ICS при правке можно оставить с прежней ссылкой, новому она нужна', () => {
    const ics = formOf(source({}), OPTIONS, [])

    expect(problemOf(ics, true)).toBeNull()
    expect(problemOf(ics, false)).toBe('url')
    expect(editOf(ics, 's1')).toEqual({
      id: 's1',
      name: 'Work',
      color: 0,
      visible: true,
      inOverlaps: true,
      kind: 'ics',
      url: '',
    })
  })

  it('другой вид - подключение того вида, если оно одно; браузеру нужны профиль и страница', () => {
    const browser = withKind(formOf(null, OPTIONS, []), 'ai-browser', OPTIONS)

    expect(browser.connectorId).toBe('b1')
    expect(problemOf({ ...browser, name: 'Outlook' }, false)).toBe('url')
    expect(problemOf({ ...browser, name: 'Outlook', url: 'https://outlook.example' }, false)).toBe(
      'profile',
    )
    expect(
      editOf({ ...browser, name: 'Outlook', url: ' https://o.example ', profile: 'Max' }, null),
    ).toMatchObject({ kind: 'ai-browser', url: 'https://o.example', signIn: null, weeksAhead: 2 })
  })
})
