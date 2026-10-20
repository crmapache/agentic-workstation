import type { Conversation } from '@shared/claude'
import type { PanelTab, PanelTabId, PanelTabKind } from '@shared/claude-panel-tabs'
import { panelTabId, isPanelTabId, PANEL_TAB_KEY, PANEL_TAB_KINDS } from '@shared/claude-panel-tabs'

import { moveUnit, placesOf, stripOrder, unitBeside } from './panel-order'

/** Вкладка панели на диске: вид, ключ (id прогона), проект и соседи слева при последней расстановке. */
export type StoredPanelTab = {
  kind: PanelTabKind
  key?: string | undefined
  projectPath: string
  unitsLeft: string[]
}

const idOf = (tab: Pick<StoredPanelTab, 'kind' | 'key'>): PanelTabId =>
  panelTabId(tab.kind, tab.key)

type Tab = Pick<Conversation, 'id' | 'groupId' | 'projectPath'>

/** Что вкладкам панели нужно от сервиса разговоров: полоса, выбор, перенос группы. */
export type PanelTabsHost = {
  /** Разговоры всех проектов в порядке полосы. */
  conversations: () => readonly Tab[]
  activeByProject: () => Record<string, string>
  setActive: (projectPath: string, id: string | null) => void
  /** Перенести группу разговоров целиком перед группой before (TabStrip.moveGroup). */
  moveGroup: (groupId: string, before: string | null) => void
  changed: () => void
}

/**
 * Вкладки панели в полосе (статистика, позже сценарии и прогоны): открыть, закрыть,
 * переставить. Своё место держат соседями слева (panel-order.ts), выбранная вкладка панели
 * лежит в activeByProject рядом с выбранными разговорами - выбранное в полосе одно.
 */
export class PanelTabs {
  private tabs: StoredPanelTab[] = []

  constructor(private readonly host: PanelTabsHost) {}

  restore(stored: readonly StoredPanelTab[]): void {
    this.tabs = [...stored]
  }

  get stored(): StoredPanelTab[] {
    return this.tabs
  }

  has(projectPath: string, id: string): boolean {
    return this.ofProject(projectPath).some((tab) => idOf(tab) === id)
  }

  /** Вкладки панели всех проектов с местом в нынешней полосе - для окна. */
  view(): PanelTab[] {
    const projects = [...new Set(this.tabs.map((tab) => tab.projectPath))]

    return projects.flatMap((projectPath) => {
      const order = this.orderOf(projectPath)

      return this.ofProject(projectPath).map((tab) => {
        const id = idOf(tab)

        return { id, kind: tab.kind, projectPath, at: order.indexOf(id), key: tab.key }
      })
    })
  }

  /** Открыть вкладку (уже стоит - выбрать её): новая встаёт в конец полосы. key - id прогона. */
  open(projectPath: string, kind: PanelTabKind, key?: string): void {
    const id = panelTabId(kind, key)

    if (!this.has(projectPath, id)) {
      this.tabs = [
        ...this.tabs,
        { kind, ...(key && { key }), projectPath, unitsLeft: this.orderOf(projectPath) },
      ]
    }

    this.host.setActive(projectPath, id)
    this.host.changed()
  }

  /** Закрыть вкладку панели; была выбранной - выбор к соседу справа, у последней - слева. */
  close(projectPath: string, id: string): void {
    if (!this.has(projectPath, id)) return

    const tabs = this.tabsOf(projectPath)
    const next = this.host.activeByProject()[projectPath] === id ? unitBeside(tabs, id) : undefined

    this.tabs = this.tabs.filter((tab) => tab.projectPath !== projectPath || idOf(tab) !== id)

    if (next !== undefined) this.host.setActive(projectPath, next)

    this.host.changed()
  }

  /**
   * Переставить единицу полосы (группу разговоров или вкладку панели) перед before (null - в
   * конец). Группа разговоров уезжает к своим (TabStrip), вкладки панели запоминают новых
   * соседей слева.
   */
  move(projectPath: string, unit: string, before: string | null): void {
    const order = this.orderOf(projectPath)
    const next = moveUnit(order, unit, before)

    if (!next) return

    const groups = next.filter((item) => !isPanelTabId(item))

    if (!isPanelTabId(unit)) {
      this.host.moveGroup(unit, groups[groups.indexOf(unit) + 1] ?? null)
    }

    const places = new Map(
      placesOf(next, new Set(next.filter(isPanelTabId))).map((place) => [place.id, place]),
    )

    const own = this.ofProject(projectPath)

    this.tabs = [
      ...this.tabs.filter((tab) => tab.projectPath !== projectPath),
      ...[...places.values()].flatMap((place) => {
        const tab = own.find((item) => idOf(item) === place.id)

        return tab ? [{ ...tab, unitsLeft: [...place.unitsLeft] }] : []
      }),
    ]
    this.host.changed()
  }

  /**
   * Что выбрать, когда разговоров у проекта не осталось: вкладку панели, если она стоит, -
   * пустой экран принадлежит пустой полосе, а не полосе со статистикой.
   */
  fallback(projectPath: string): PanelTabId | null {
    const [first] = this.ofProject(projectPath)

    return first ? idOf(first) : null
  }

  private ofProject(projectPath: string) {
    return this.tabs.filter((tab) => tab.projectPath === projectPath)
  }

  /** Единицы полосы проекта: группы разговоров и вкладки панели. */
  private orderOf(projectPath: string): string[] {
    const groups = [
      ...new Set(
        this.host
          .conversations()
          .filter((tab) => tab.projectPath === projectPath)
          .map((tab) => tab.groupId),
      ),
    ]
    const panels = this.ofProject(projectPath).map((tab) => ({
      id: idOf(tab),
      unitsLeft: tab.unitsLeft,
    }))

    return stripOrder(groups, panels)
  }

  /** Вкладки полосы проекта по одной: группы развёрнуты в свои разговоры. */
  private tabsOf(projectPath: string): string[] {
    const ofProject = this.host.conversations().filter((tab) => tab.projectPath === projectPath)

    return this.orderOf(projectPath).flatMap((unit) =>
      isPanelTabId(unit)
        ? [unit]
        : ofProject.filter((tab) => tab.groupId === unit).map((tab) => tab.id),
    )
  }
}

/** Вкладки панели из файла: чужое и битое пропускается. */
export const parsePanelTabs = (value: unknown): StoredPanelTab[] =>
  Array.isArray(value)
    ? value.flatMap((item: unknown) => {
        if (typeof item !== 'object' || item === null) return []

        const { kind, key, projectPath, unitsLeft } = item as Record<string, unknown>
        const known = PANEL_TAB_KINDS.find((candidate) => candidate === kind)
        const usableKey = typeof key === 'string' && PANEL_TAB_KEY.test(key) ? key : undefined

        if (!known || typeof projectPath !== 'string') return []
        // Вкладка прогона без прогона - ничья.
        if (known === 'scenarioRun' && !usableKey) return []

        const left = Array.isArray(unitsLeft)
          ? unitsLeft.filter((unit): unit is string => typeof unit === 'string')
          : []

        return [{ kind: known, ...(usableKey && { key: usableKey }), projectPath, unitsLeft: left }]
      })
    : []

/** Выбранное в полосе на диске может быть и вкладкой панели - если она стоит. */
export const isStoredPanelTab = (
  stored: readonly StoredPanelTab[],
  projectPath: string,
  id: string,
): id is PanelTabId => stored.some((tab) => tab.projectPath === projectPath && idOf(tab) === id)
