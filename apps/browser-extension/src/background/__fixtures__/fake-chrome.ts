type Tab = {
  id: number
  windowId: number
  index: number
  groupId: number
  url: string
  title: string
  active: boolean
  status: 'complete'
  lastAccessed: number
  autoDiscardable: boolean
  openerTabId?: number
}

type Group = {
  id: number
  windowId: number
  title: string
  color: string
  collapsed: boolean
}

const later = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/**
 * Chrome глазами сервис-воркера, в памяти: окна, вкладки, группы и хранилище - то, на что
 * опираются вкладки агентов (ADR 0273). Каждый вызов отвечает не сразу: два открытия разом
 * перемешиваются, как в настоящем Chrome. Поведение сверено с живым (browser-groups.e2e.test.ts):
 * пустая группа исчезает, свёрнутая раскрывается от новой вкладки, закрытая активная вкладка
 * показывает соседнюю.
 */
export class FakeChrome {
  tabs: Tab[] = []
  groups: Group[] = []
  focusedWindow = 1
  readonly storage: Record<string, unknown> = {}
  onActivated: (info: { tabId: number; windowId: number }) => void = () => undefined
  private nextId = 100
  private clock = 1

  constructor() {
    this.human(1, 'https://human.example/1')
    this.human(2, 'https://human.example/2')
  }

  /** Вкладка человека, открытая и активная в окне. */
  human(windowId: number, url: string, groupId = -1): Tab {
    const tab = this.add(windowId, url)

    tab.groupId = groupId
    this.activate(tab.id)

    return tab
  }

  /** Человек перезапустил Chrome: те же страницы и группы, но под новыми id. */
  restart(): void {
    const groups = new Map(this.groups.map((group) => [group.id, this.nextId++]))

    for (const group of this.groups) group.id = groups.get(group.id) ?? -1
    for (const tab of this.tabs) {
      tab.id = this.nextId++
      tab.groupId = groups.get(tab.groupId) ?? -1
    }
  }

  tab(id: number): Tab | undefined {
    return this.tabs.find((tab) => tab.id === id)
  }

  activeIn(windowId: number): Tab | undefined {
    return this.tabs.find((tab) => tab.windowId === windowId && tab.active)
  }

  /** Человек щёлкнул по вкладке. */
  activate(id: number): void {
    const tab = this.tab(id)

    if (!tab) throw new Error(`No tab with id: ${id}.`)

    for (const other of this.tabs) if (other.windowId === tab.windowId) other.active = false

    tab.active = true
    tab.lastAccessed = this.clock++
    this.onActivated({ tabId: id, windowId: tab.windowId })
  }

  /**
   * Закрыть вкладку: активную Chrome сменяет той, что её открыла, а нет такой - соседкой по группе,
   * потом соседней справа и слева.
   */
  remove(id: number): void {
    const tab = this.tab(id)

    if (!tab) throw new Error(`No tab with id: ${id}.`)

    const row = this.tabs.filter((item) => item.windowId === tab.windowId)
    const at = row.indexOf(tab)
    const near = [...row.slice(at + 1), ...row.slice(0, at).reverse()]
    const neighbour =
      near.find((item) => item.id === tab.openerTabId) ??
      near.find((item) => tab.groupId >= 0 && item.groupId === tab.groupId) ??
      near[0]

    this.tabs = this.tabs.filter((item) => item !== tab)
    this.dropEmptyGroups()

    if (tab.active && neighbour) this.activate(neighbour.id)
  }

  /** То, что подставляется вместо глобального chrome. */
  readonly api = {
    storage: {
      local: {
        get: async (key: string) => {
          await later()

          return structuredClone({ [key]: this.storage[key] })
        },
        set: async (values: Record<string, unknown>) => {
          await later()
          Object.assign(this.storage, structuredClone(values))
        },
      },
    },
    windows: {
      getLastFocused: async () => {
        await later()
        if (!this.tabs.some((tab) => tab.windowId === this.focusedWindow))
          throw new Error('No window')

        return { id: this.focusedWindow }
      },
      create: async () => {
        await later()
        this.focusedWindow = this.nextId++
        this.human(this.focusedWindow, 'chrome://newtab/')

        return { id: this.focusedWindow }
      },
    },
    tabs: {
      query: async (filter: Partial<Pick<Tab, 'windowId' | 'groupId' | 'active'>>) => {
        await later()

        return this.tabs
          .filter((tab) =>
            Object.entries(filter).every(([key, value]) => tab[key as keyof Tab] === value),
          )
          .map((tab) => ({ ...tab }))
      },
      get: async (id: number) => {
        await later()

        const tab = this.tab(id)

        if (!tab) throw new Error(`No tab with id: ${id}.`)

        return { ...tab }
      },
      create: async (options: { windowId: number; url?: string; active: boolean }) => {
        await later()

        const tab = this.add(options.windowId, options.url ?? 'chrome://newtab/')

        if (options.active) this.activate(tab.id)

        return { ...tab }
      },
      update: async (
        id: number,
        change: { active?: boolean; autoDiscardable?: boolean; openerTabId?: number },
      ) => {
        await later()

        const tab = this.tab(id)

        if (!tab) throw new Error(`No tab with id: ${id}.`)
        if (change.active) this.activate(id)
        if (change.autoDiscardable !== undefined) tab.autoDiscardable = change.autoDiscardable
        if (change.openerTabId !== undefined) tab.openerTabId = change.openerTabId
      },
      remove: async (id: number) => {
        await later()
        this.remove(id)
      },
      group: async (options: {
        tabIds: number[]
        groupId?: number
        createProperties?: { windowId: number }
      }) => {
        await later()

        const group =
          options.groupId === undefined
            ? {
                id: this.nextId++,
                windowId: options.createProperties?.windowId ?? this.focusedWindow,
                title: '',
                color: 'grey',
                collapsed: false,
              }
            : this.groups.find((item) => item.id === options.groupId)

        if (!group) throw new Error(`No group with id: ${options.groupId}.`)
        if (!this.groups.includes(group)) this.groups.push(group)

        group.collapsed = false
        for (const tab of this.tabs) {
          if (options.tabIds.includes(tab.id))
            Object.assign(tab, { groupId: group.id, windowId: group.windowId })
        }
        this.dropEmptyGroups()

        return group.id
      },
      ungroup: async (ids: number[]) => {
        await later()
        for (const tab of this.tabs) if (ids.includes(tab.id)) tab.groupId = -1
        this.dropEmptyGroups()
      },
    },
    tabGroups: {
      query: async () => {
        await later()

        return this.groups.map((group) => ({ ...group }))
      },
      get: async (id: number) => {
        await later()

        const group = this.groups.find((item) => item.id === id)

        if (!group) throw new Error(`No group with id: ${id}.`)

        return { ...group }
      },
      update: async (id: number, change: Partial<Group>) => {
        await later()

        const group = this.groups.find((item) => item.id === id)

        if (!group) throw new Error(`No group with id: ${id}.`)

        return { ...Object.assign(group, change) }
      },
    },
  }

  private add(windowId: number, url: string): Tab {
    const tab: Tab = {
      id: this.nextId++,
      windowId,
      index: this.tabs.filter((item) => item.windowId === windowId).length,
      groupId: -1,
      url,
      title: '',
      active: false,
      status: 'complete',
      lastAccessed: 0,
      autoDiscardable: true,
    }

    this.tabs.push(tab)

    return tab
  }

  private dropEmptyGroups(): void {
    this.groups = this.groups.filter((group) => this.tabs.some((tab) => tab.groupId === group.id))
  }
}
