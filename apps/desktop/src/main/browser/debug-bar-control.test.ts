import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { BrowserProcess } from './debug-bar'
import type { QuitAsk, QuitAsks } from './debug-bar-asks'
import { DebugBarControl } from './debug-bar-control'
import type { DebugBarPorts } from './debug-bar-control'

const CHROME: BrowserProcess = {
  pid: 501,
  exe: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: [],
  name: 'Google Chrome',
  started: '1796661453.65304',
}

/** Общий файл перезапусков в памяти: его делят «IDE» одного теста. */
const memoryAsks = () => {
  const map = new Map<string, QuitAsk>()
  const asks: QuitAsks = {
    get: (key) => Promise.resolve(map.get(key) ?? null),
    put: (key, ask) => {
      map.set(key, ask)

      return Promise.resolve()
    },
    remove: (key) => {
      map.delete(key)

      return Promise.resolve()
    },
  }

  return { asks, map }
}

const TIMING = { pollMs: 100, askMs: 1000, deadlineMs: 5000, refreshMs: 50, openMs: 3000 }

/**
 * Система подделкой: какие браузеры видны, живы ли процессы, ответы на выход и запуск. Выход
 * подделки - процесс умирает, когда тест скажет (quit).
 */
const setup = (
  options: {
    asks?: boolean
    opens?: boolean
    shared?: ReturnType<typeof memoryAsks>
    self?: number
  } = {},
) => {
  let browsers: BrowserProcess[] | null = [CHROME]
  const alive = new Set([CHROME.pid, 9001, 9002])
  const launched: BrowserProcess[] = []
  const asked: number[] = []
  const handedOff: [BrowserProcess, number][] = []
  const changed = vi.fn()
  const shared = options.shared ?? memoryAsks()
  const ports: DebugBarPorts = {
    list: () => Promise.resolve(browsers),
    askToQuit: (pid) => {
      asked.push(pid)

      return options.asks ?? true
    },
    isAlive: (pid) => alive.has(pid),
    launch: (browser) => {
      launched.push(browser)

      return Promise.resolve(options.opens ?? true)
    },
    asks: shared.asks,
    self: options.self ?? 9001,
    handOff: (browser, untilMs) => {
      handedOff.push([browser, untilMs])

      return Promise.resolve(4242)
    },
    changed,
  }
  const control = new DebugBarControl(ports, TIMING)

  return {
    control,
    launched,
    asked,
    handedOff,
    shared,
    changed,
    kill: (pid: number) => alive.delete(pid),
    unreadable: () => {
      browsers = null
    },
    quit: (pid = CHROME.pid) => {
      alive.delete(pid)
      browsers = (browsers ?? []).filter((item) => item.pid !== pid)
    },
    show: (list: BrowserProcess[]) => {
      browsers = list
    },
  }
}

describe('плашка отладчика: перезапуск браузера без неё', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('браузер без ключа - с плашкой; с ключом - без; список меняется - окну новое состояние', async () => {
    const { control, changed, show } = setup()

    await control.refresh()
    expect(control.state().browsers).toEqual([{ pid: 501, name: 'Google Chrome', quiet: false }])
    expect(changed).toHaveBeenCalledTimes(1)

    await control.refresh()
    expect(changed).toHaveBeenCalledTimes(1)

    show([{ ...CHROME, args: ['--silent-debugger-extension-api'] }])
    await control.refresh()
    expect(control.state().browsers[0]?.quiet).toBe(true)
  })

  it('мак: просит выйти, ждёт выхода и запускает тот же браузер', async () => {
    const { control, asked, launched, quit, show } = setup()

    await control.refresh()
    await control.restart(501)
    expect(asked).toEqual([501])
    expect(control.state().restart).toEqual({
      pid: 501,
      name: 'Google Chrome',
      step: 'closing',
      manual: false,
    })

    quit()
    await vi.advanceTimersByTimeAsync(TIMING.pollMs)
    expect(launched).toEqual([CHROME])
    // Прежней строки уже нет, новый процесс ещё не подключил расширение - «открываем».
    expect(control.state().browsers).toEqual([])
    expect(control.state().restart?.step).toBe('opening')

    show([{ ...CHROME, pid: 777, args: ['--silent-debugger-extension-api'] }])
    await vi.advanceTimersByTimeAsync(TIMING.refreshMs)
    expect(control.state().restart).toBeNull()
    expect(control.state().browsers).toEqual([{ pid: 777, name: 'Google Chrome', quiet: true }])
    expect(control.state().failure).toBeNull()
  })

  it('запущенный браузер не подключил расширение - «открываем» уходит само, без сбоя', async () => {
    const { control, quit } = setup()

    await control.refresh()
    await control.restart(501)
    quit()
    await vi.advanceTimersByTimeAsync(TIMING.pollMs)
    expect(control.state().restart?.step).toBe('opening')

    await vi.advanceTimersByTimeAsync(TIMING.openMs)
    expect(control.state().restart).toBeNull()
    expect(control.state().failure).toBeNull()
  })

  it('отмена во время запуска не действует: браузер уже открывается', async () => {
    const { control, quit } = setup()

    await control.refresh()
    await control.restart(501)
    quit()
    await vi.advanceTimersByTimeAsync(TIMING.pollMs)
    control.cancel()
    expect(control.state().restart?.step).toBe('opening')
  })

  it('браузер не вышел сразу - «ещё открыт» (страница спрашивает), не вышел совсем - сбой', async () => {
    const { control, launched } = setup()

    await control.refresh()
    await control.restart(501)
    await vi.advanceTimersByTimeAsync(TIMING.askMs + TIMING.pollMs)
    expect(control.state().restart?.step).toBe('waiting')

    await vi.advanceTimersByTimeAsync(TIMING.deadlineMs)
    expect(control.state().restart).toBeNull()
    expect(control.state().failure).toEqual({ name: 'Google Chrome', reason: 'not-closed' })
    expect(launched).toEqual([])
  })

  it('Windows: выходит человек - ждём его и запускаем', async () => {
    const { control, launched, quit } = setup({ asks: false })

    await control.refresh()
    await control.restart(501)
    expect(control.state().restart).toMatchObject({ step: 'waiting', manual: true })

    await vi.advanceTimersByTimeAsync(TIMING.pollMs * 3)
    expect(launched).toEqual([])

    quit()
    await vi.advanceTimersByTimeAsync(TIMING.pollMs)
    expect(launched).toEqual([CHROME])
  })

  it('отмена: браузер вышел позже - IDE его не запускает', async () => {
    const { control, launched, quit } = setup()

    await control.refresh()
    await control.restart(501)
    control.cancel()
    expect(control.state().restart).toBeNull()

    quit()
    await vi.advanceTimersByTimeAsync(TIMING.pollMs * 3)
    expect(launched).toEqual([])
  })

  it('не запустился - сбой not-opened; открыли заново сами - сбой уходит', async () => {
    const { control, quit, show } = setup({ opens: false })

    await control.refresh()
    await control.restart(501)
    quit()
    await vi.advanceTimersByTimeAsync(TIMING.pollMs)
    expect(control.state().failure).toEqual({ name: 'Google Chrome', reason: 'not-opened' })

    await vi.advanceTimersByTimeAsync(TIMING.refreshMs)
    expect(control.state().failure?.reason).toBe('not-opened')

    show([{ ...CHROME, pid: 777 }])
    await control.refresh()
    expect(control.state().failure).toBeNull()
  })

  it('браузер уже закрыт - сбой gone, выйти его не просят; второй перезапуск поверх первого - нет', async () => {
    const { control, asked, quit } = setup()

    await control.refresh()
    quit()
    await control.restart(501)
    expect(asked).toEqual([])
    expect(control.state().failure).toEqual({ name: 'Google Chrome', reason: 'gone' })

    const other = setup()

    await other.control.refresh()
    await other.control.restart(501)
    await other.control.restart(501)
    expect(other.asked).toEqual([501])
  })

  it('второй сигнал тому же процессу не уходит: Chrome ловит его раз, второй убил бы его на месте', async () => {
    const { control, asked } = setup()

    await control.refresh()
    await control.restart(501)
    control.cancel()
    await control.restart(501)
    expect(asked).toEqual([501])
    expect(control.state().restart).toMatchObject({ step: 'waiting', manual: true })
  })

  it('не закрылся к сроку - повтор просит выйти человека, сигнала нет', async () => {
    const { control, asked } = setup()

    await control.refresh()
    await control.restart(501)
    await vi.advanceTimersByTimeAsync(TIMING.deadlineMs + TIMING.pollMs)
    expect(control.state().failure?.reason).toBe('not-closed')

    await control.restart(501)
    expect(asked).toEqual([501])
    expect(control.state().restart?.manual).toBe(true)
  })

  it('две IDE на один Chrome: пока первая ждёт, вторая не перезапускает и не шлёт сигнал', async () => {
    const shared = memoryAsks()
    const dev = setup({ shared, self: 9001 })
    const installed = setup({ shared, self: 9002 })

    await dev.control.refresh()
    await installed.control.refresh()
    await dev.control.restart(501)
    await installed.control.restart(501)
    expect(installed.asked).toEqual([])
    expect(installed.control.state().failure).toEqual({
      name: 'Google Chrome',
      reason: 'elsewhere',
    })

    // Первая передумала - вторая может, но без сигнала: его уже послали.
    dev.control.cancel()
    await vi.advanceTimersByTimeAsync(0)
    await installed.control.restart(501)
    expect(installed.asked).toEqual([])
    expect(installed.control.state().restart?.manual).toBe(true)
  })

  it('отметка ушедшей IDE (её процесса нет) не мешает новой: та же IDE после перезапуска', async () => {
    const shared = memoryAsks()
    const before = setup({ shared, self: 9001 })

    await before.control.refresh()
    await before.control.restart(501)
    before.kill(9001)

    const after = setup({ shared, self: 9002 })

    after.kill(9001)
    await after.control.refresh()
    await after.control.restart(501)
    expect(after.control.state().restart).toMatchObject({ manual: true })
    expect(after.asked).toEqual([])
  })

  it('выход IDE во время ожидания: ждать и запустить остаётся помощнику, он - в отметке', async () => {
    const { control, handedOff, shared } = setup()

    await control.refresh()
    await control.restart(501)
    await vi.advanceTimersByTimeAsync(1000)
    await control.dispose()
    expect(handedOff).toHaveLength(1)
    expect(handedOff[0]?.[0]).toEqual(CHROME)
    expect(handedOff[0]?.[1]).toBeGreaterThan(TIMING.deadlineMs - 2000)
    expect([...shared.map.values()]).toEqual([
      expect.objectContaining({ asked: true, owner: 4242 }),
    ])
  })

  it('браузер вышел - отметка о его процессе стирается', async () => {
    const { control, quit, shared } = setup()

    await control.refresh()
    await control.restart(501)
    expect(shared.map.size).toBe(1)

    quit()
    await vi.advanceTimersByTimeAsync(TIMING.pollMs)
    expect(shared.map.size).toBe(0)
  })

  it('список не прочитался - прежний остаётся, а не прячется', async () => {
    const { control, unreadable } = setup()

    await control.refresh()
    unreadable()
    await control.refresh()
    expect(control.state().browsers).toHaveLength(1)
  })

  it('незнакомый pid (окно устарело) - ничего не происходит', async () => {
    const { control, asked } = setup()

    await control.refresh()
    await control.restart(9999)
    expect(asked).toEqual([])
    expect(control.state().restart).toBeNull()
  })
})
