import type { DragEvent, KeyboardEvent } from 'react'
import { useRef, useState, useEffect, useLayoutEffect } from 'react'

import type { Project } from '@shared/workspace'

import { defaultHour } from '../scenarios-hours.utils'
import { isoWeekday } from '../scenarios-hub.utils'
import {
  placed,
  rowKey,
  landing,
  stepped,
  placement,
  placeOfRow,
  shelvesOpen,
} from '../scenarios-shelves.utils'
import type { RowBox } from '../scenarios-shelves.utils'
import { DOUBLE_PRESS_MS } from '../scenarios.constants'
import { useScenarioActions } from '../scenarios.queries'
import { useScenariosStore } from '../scenarios.store'
import type { ScenariosOverlay } from '../scenarios.types'
import { DRAG_TYPE, BLANK_DRAG_IMAGE } from './ScenarioShelves.constants'
import type {
  Carried,
  DragFrame,
  DragPoint,
  GripHandlers,
  ShelfActions,
  ArrangeOptions,
} from './ScenarioShelves.types'

/** Раскладка полок от их верха: верх полок едет с прокруткой, и числа от него ей не мешают. */
const measureFrame = (root: HTMLElement, key: string): DragFrame => {
  const base = root.getBoundingClientRect().top
  const rows: RowBox[] = []
  let origin = 0

  for (const node of root.querySelectorAll<HTMLElement>('[data-shelf-row]')) {
    const rect = node.getBoundingClientRect()
    const nodeKey = node.dataset.shelfRow ?? ''

    if (nodeKey === key) origin = rect.top - base
    else
      rows.push({
        key: nodeKey,
        shelf: node.dataset.shelf === 'project' ? 'project' : 'user',
        top: rect.top - base,
        height: rect.height,
      })
  }

  const heading = root.querySelector<HTMLElement>('[data-shelf-heading="user"]')
  const shelves = root.querySelectorAll('[data-shelf-heading]').length
  const box = heading?.getBoundingClientRect()

  return { rows, origin, boundary: box && shelves > 1 ? box.top - base + box.height / 2 : null }
}

/**
 * Перестановка строк полок (Shelves.tsx в ACC, но на HTML5 DnD): строку берут за ручку, она
 * прячется, а её место - рамка её же роста - едет туда, куда она легла бы. Решение читается по
 * раскладке, снятой в начале жеста: соседи, уступившие место, его не двигают, и строка не
 * мечется между полками при неподвижной руке. Option+стрелка - то же с клавиатуры.
 */
export const useShelfArrange = ({ shown, canShare, settled, onMove }: ArrangeOptions) => {
  const rootRef = useRef<HTMLDivElement>(null)
  const carriedRef = useRef<Carried | null>(null)
  const timer = useRef(0)
  const focusAfter = useRef<string | null>(null)
  const [carried, setCarried] = useState<Carried | null>(null)
  // Картинка переноса - заранее: не загруженную к началу жеста Chromium заменил бы снимком.
  const [blankImage] = useState(() => Object.assign(new Image(), { src: BLANK_DRAG_IMAGE }))

  // Переставленная стрелкой строка уходит из DOM и возвращается (своя полка - переносом,
  // чужая - новым ключом после ответа), фокус с ней пропадает - его возвращают ручке. Пришёл
  // ответ (или отказ) - ждать больше нечего: ручку не ищут, чтобы не украсть фокус потом.
  useLayoutEffect(() => {
    const target = focusAfter.current

    if (!target) return

    const grip = rootRef.current?.querySelector<HTMLElement>(`[data-grip="${CSS.escape(target)}"]`)

    if (grip && grip !== document.activeElement) grip.focus()
    if (settled) focusAfter.current = null
  })

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const finish = (dropped: boolean) => {
    const state = carriedRef.current

    window.clearTimeout(timer.current)
    carriedRef.current = null
    setCarried(null)

    if (!state || !dropped) return

    const end = placed(state.start, state.key, state.place)
    const move = placement(state.start, end, state.key)

    if (move) onMove(end, move)
  }

  const handleDragStart = (event: DragEvent<HTMLElement>, key: string) => {
    const root = rootRef.current
    const row = event.currentTarget.closest<HTMLElement>('[data-shelf-row]')
    const start = placeOfRow(shown, key)

    if (!root || !row || !start) return

    const rect = row.getBoundingClientRect()
    const grab = event.clientY - rect.top

    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(DRAG_TYPE, key)
    // Системный снимок строки прячется: за рукой едет своя копия в краске полки, куда ляжет.
    event.dataTransfer.setDragImage(blankImage, 0, 0)
    carriedRef.current = {
      key,
      from: start.shelf,
      height: rect.height,
      width: rect.width,
      grab,
      grabX: event.clientX - rect.left,
      at: { x: event.clientX, y: event.clientY },
      start: shown,
      place: start,
      frame: measureFrame(root, key),
    }
    // Спрятать строку прямо в dragstart - оборвать жест (Chromium): прячется следующим тиком.
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCarried(carriedRef.current), 0)
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    const state = carriedRef.current
    const root = rootRef.current

    if (!state || !root) return

    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'

    const top = event.clientY - root.getBoundingClientRect().top - state.grab
    const place = landing({
      key: state.key,
      from: state.from,
      top,
      bottom: top + state.height,
      origin: state.frame.origin,
      rows: state.frame.rows,
      boundary: state.frame.boundary,
      open: shelvesOpen(state.start, state.key, canShare),
    })

    if (place.shelf === state.place.shelf && place.index === state.place.index) return

    carriedRef.current = { ...state, place }
    setCarried(carriedRef.current)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!carriedRef.current) return

    event.preventDefault()
    finish(true)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>, key: string) => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return

    event.preventDefault()

    const at = placeOfRow(shown, key)

    if (!at) return

    const open = shelvesOpen(shown, key, canShare)
    const end = placed(shown, key, stepped(shown, key, at, event.key === 'ArrowDown', open))
    const move = placement(shown, end, key)

    if (!move) return

    focusAfter.current = `${move.to}:${move.id}`
    onMove(end, move)
  }

  const grip: GripHandlers = {
    onDragStart: handleDragStart,
    onDragEnd: () => finish(false),
    onKeyDown: handleKeyDown,
  }

  return { rootRef, carried, grip, handleDragOver, handleDrop }
}

/**
 * Где рука, пока несут строку (для копии за рукой): со всего окна, а не только над полками -
 * копия не должна замирать у края хаба. Свой слушатель у копии: перерисовывается только она.
 */
export const useDragPoint = (start: DragPoint): DragPoint => {
  const [point, setPoint] = useState(start)

  useEffect(() => {
    const handleDragOver = (event: globalThis.DragEvent) => {
      // Уход за окно Chromium отмечает dragover с нулями - копия остаётся, где была.
      if (event.clientX === 0 && event.clientY === 0) return

      setPoint({ x: event.clientX, y: event.clientY })
    }

    document.addEventListener('dragover', handleDragOver)

    return () => document.removeEventListener('dragover', handleDragOver)
  }, [])

  return point
}

/**
 * Что строка делает со сценарием (ScenariosTab в ACC): Run без вопросов стартует сразу, с
 * вопросами - открывает форму; очередь, час и удаление - формой поверх хаба. Второе нажатие Run
 * того же сценария в DOUBLE_PRESS_MS - дребезг, а не второй прогон.
 */
export const useShelfActions = (project: Project): ShelfActions => {
  const actions = useScenarioActions(project)
  const updateHub = useScenariosStore((store) => store.updateHub)
  const lastStart = useRef<{ key: string; at: number } | null>(null)
  const path = project.rootPath
  const open = (over: ScenariosOverlay) => updateHub(path, () => ({ over }))

  const run: ShelfActions['run'] = (scenario) => {
    // Формы, открытые с чужими ответами, отправляют непрочитанное: всегда пустая.
    if (scenario.inputs.length > 0) return open({ kind: 'start', scenario, values: {} })

    const key = rowKey(scenario)
    const now = Date.now()
    const last = lastStart.current

    if (last && last.key === key && now - last.at < DOUBLE_PRESS_MS) return

    lastStart.current = { key, at: now }
    void actions.start(scenario.id, scenario.scope, {})
  }

  const when: ShelfActions['when'] = (scenario) => {
    const now = Date.now()

    open({
      kind: 'when',
      scenario,
      scheduleId: '',
      hour: { at: defaultHour(now), repeat: 'once', weekday: isoWeekday(now) },
      values: {},
    })
  }

  return {
    edit: (scenario) =>
      updateHub(path, () => ({ edit: { draft: scenario, fresh: false, at: { part: 'name' } } })),
    run,
    queue: (scenario) => open({ kind: 'queue', scenario, values: {}, afterSuccess: true }),
    when,
    duplicate: (scenario) => void actions.duplicate(scenario.id, scenario.scope),
    remove: (scenario) => open({ kind: 'confirm', what: { kind: 'deleteScenario', scenario } }),
    openRun: (runId) => void actions.openTab(runId),
    create: (scope) => updateHub(path, () => ({ over: { kind: 'new' }, newScope: scope })),
  }
}
