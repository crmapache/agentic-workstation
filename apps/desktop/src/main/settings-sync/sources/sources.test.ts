import { it, vi, expect, describe } from 'vitest'

import type { CalendarSource } from '@shared/calendar'
import { DEFAULT_CALENDAR_SETTINGS } from '@shared/calendar-settings'
import type { PanelPrefs } from '@shared/panel-prefs'
import { DEFAULT_PANEL_PREFS } from '@shared/panel-prefs'
import { DEFAULT_SOUND_PREFS } from '@shared/sounds'
import type { SoundPrefs } from '@shared/sounds'

import type { SettingValue, SettingSource } from '../setting-source'
import { calendarSources } from './calendar-source'
import { WindowLookSource } from './look-source'
import { panelSources } from './models-source'
import { cloneUrl, ProjectSources } from './projects-source'
import { soundsSource } from './sound-source'

const applyTo = (source: SettingSource, changes: Record<string, SettingValue | undefined>) =>
  source.apply(new Map(Object.entries(changes)))

describe('вид окна', () => {
  it('пока окно молчит, о нём ничего не известно; пришедшее ставится и сразу читается', () => {
    const send = vi.fn()
    const look = new WindowLookSource(send)
    expect([look.knows(), look.read()]).toEqual([false, {}])

    look.report({ textSize: 100, bars: { side: null, main: null, provider: null } })
    look.apply(new Map(Object.entries({ 'look/window/textSize': 120 })))
    expect(send).toHaveBeenCalledWith({ textSize: 120 })
    expect(look.read()['look/window/textSize']).toBe(120)
  })
})

describe('звуки', () => {
  it('поводы и громкость едут, «выключить все» - нет', async () => {
    let prefs: SoundPrefs = { ...DEFAULT_SOUND_PREFS, muteAll: true, volumes: { limit: 20 } }
    const source = soundsSource({
      value: () => prefs,
      set: (next) => Promise.resolve((prefs = next)),
    })
    expect(JSON.stringify(await source.read())).not.toContain('muteAll')

    await applyTo(source, {
      'sound/events/limit': { muted: true, volume: null },
      'sound/events/error': { muted: false, volume: 55 },
    })
    expect(prefs).toEqual({ muteAll: true, muted: ['limit'], volumes: { error: 55 } })
  })
})

describe('модели', () => {
  it('своя модель, пресет и новый чат ставятся; негодное поле не держит остальные', () => {
    let prefs: PanelPrefs = { ...DEFAULT_PANEL_PREFS, customModels: ['old'] }
    const setPrefs = (patch: unknown) => {
      if ('newTabMode' in (patch as object)) throw new Error('нет такого режима')
      prefs = { ...prefs, ...(patch as Partial<PanelPrefs>) }
    }
    const [, chat] = panelSources('claude', { prefs: () => prefs, setPrefs })
    const preset = { name: 'Fast', model: 'new', effort: null, mode: 'default', fast: false }

    void applyTo(chat as SettingSource, {
      'models/claude/newTabMode': 'x',
      'models/claude/newTabModel': 'new',
      'models/claude/custom/new': true,
      'models/claude/custom/old': undefined,
      'models/claude/preset/0': preset,
      'models/claude/presetCount': 1,
    })
    expect(prefs).toMatchObject({
      customModels: ['new'],
      presets: [preset],
      presetCount: 1,
      newTabModel: 'new',
    })
  })
})

describe('проекты и избранное', () => {
  const setup = (origins: Record<string, string>) => {
    const marked = new Map<string, Set<string>>()
    const projects = new ProjectSources({
      workspace: () => ({
        projects: Object.keys(origins).map((rootPath) => ({
          id: rootPath,
          name: rootPath.slice(1),
          rootPath,
        })),
        recentProjects: [],
        activeProjectId: null,
      }),
      repoOf: (rootPath) =>
        Promise.resolve(
          origins[rootPath] ? { key: origins[rootPath], url: `git@${origins[rootPath]}` } : null,
        ),
      favorites: {
        all: (rootPath) => [...(marked.get(rootPath) ?? [])],
        set: (rootPath, paths, isOn) => {
          const set = marked.get(rootPath) ?? new Set()
          for (const path of paths)
            if (isOn) set.add(path)
            else set.delete(path)
          marked.set(rootPath, set)

          return Promise.resolve()
        },
        changed: () => undefined,
      },
    })

    return { projects, marked }
  }

  it('проект узнаётся по репозиторию, избранное едет путём от корня', async () => {
    const mac = setup({ '/a': 'github.com/me/a' })
    const pc = setup({ '/work/a': 'github.com/me/a' })
    await Promise.all([mac.projects.refresh(), pc.projects.refresh()])
    mac.marked.set('/a', new Set(['docs/план и заметки.md']))
    const [, favorites] = mac.projects.sources()
    const [, arrived] = pc.projects.sources()
    const values = (await favorites?.read()) ?? {}

    await applyTo(arrived as SettingSource, values)
    expect(pc.marked.get('/work/a')).toEqual(new Set(['docs/план и заметки.md']))
  })

  it('папку проекта перенесли - место настройки другое', async () => {
    const { projects } = setup({ '/a': 'github.com/me/a' })
    await projects.refresh()
    const [, favorites] = projects.sources()

    expect(favorites?.place?.('projects/favorite/github.com%2Fme%2Fa/x')).toBe('/a')
  })

  it('две копии одного репозитория - чьё избранное, непонятно: не трогаются', async () => {
    const { projects } = setup({ '/a': 'github.com/me/a', '/b': 'github.com/me/a' })
    await projects.refresh()
    const [, favorites] = projects.sources()

    expect(favorites?.knows?.('projects/favorite/github.com%2Fme%2Fa/x')).toBe(false)
  })

  it('проекты с другого компьютера - те, чьего репозитория здесь нет', async () => {
    const { projects } = setup({ '/a': 'github.com/me/a' })
    await projects.refresh()
    const list = projects.elsewhere(
      new Map<string, SettingValue>([
        [ProjectSources.nameOf('github.com/me/a'), { name: 'a', url: 'u' }],
        [ProjectSources.nameOf('github.com/me/b'), { name: 'b', url: 'git@github.com:me/b.git' }],
        [ProjectSources.nameOf('github.com/me/c'), 'битая запись'],
      ]),
    )

    expect(list).toEqual([{ key: 'github.com/me/b', name: 'b', url: 'git@github.com:me/b.git' }])
  })

  it('токен из адреса в аккаунт не уезжает', () => {
    expect(cloneUrl('https://ghp_token@github.com/me/a.git')).toBe('https://github.com/me/a.git')
    expect(cloneUrl('https://me:pass@host/a')).toBe('https://host/a')
    expect(cloneUrl('git@github.com:me/a.git')).toBe('git@github.com:me/a.git')
  })
})

describe('источники календаря', () => {
  const google: CalendarSource = {
    id: 's1',
    kind: 'google',
    name: 'Work',
    color: 2,
    visible: false,
    inOverlaps: true,
    connectorId: 'my-google',
    calendarIds: ['primary'],
  }
  const calendar = (initial: CalendarSource[], hidden: string[] = []) => {
    let sources = initial
    const [source] = calendarSources({
      sources: () => sources,
      settings: () => DEFAULT_CALENDAR_SETTINGS,
      setSettings: () => Promise.resolve(),
      adopt: (next) => {
        sources = [...sources.filter((one) => one.id !== next.id), next]

        return Promise.resolve()
      },
      hidden: () => hidden,
      drop: (ids) => Promise.resolve((sources = sources.filter((one) => !ids.includes(one.id)))),
    })

    return { source: source as SettingSource, now: () => sources }
  }

  it('вход и «показывать» остаются здесь; новый источник ждёт подключения', async () => {
    const values = await calendar([google]).source.read()
    expect(JSON.stringify(values)).not.toContain('my-google')

    const pc = calendar([])
    await applyTo(pc.source, values)
    expect(pc.now()).toEqual([{ ...google, connectorId: '', visible: true, needsSetup: true }])
  })

  it('правка имени не трогает здешний вход, удаление убирает источник', async () => {
    const pc = calendar([{ ...google, connectorId: 'other' }])
    const [name, value] = Object.entries(await pc.source.read())[0] ?? []
    await applyTo(pc.source, { [name ?? '']: { ...(value as object), name: 'Team' } })
    expect(pc.now()).toEqual([{ ...google, connectorId: 'other', name: 'Team' }])

    await applyTo(pc.source, { [name ?? '']: undefined })
    expect(pc.now()).toEqual([])
  })

  it('неподключённый, убранный здесь, - не удаление: синхронизация о нём больше не знает', () => {
    const pc = calendar([], ['s1'])

    expect(pc.source.knows?.('calendar/source/s1')).toBe(false)
    expect(pc.source.knows?.('calendar/source/s2')).toBe(true)
  })

  it('вышли из аккаунта - неподключённые уходят с ним, свои остаются', async () => {
    const pc = calendar([google, { ...google, id: 's2', needsSetup: true }])
    await pc.source.leave?.()

    expect(pc.now().map((one) => one.id)).toEqual(['s1'])
  })
})
