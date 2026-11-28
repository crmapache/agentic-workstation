import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { rm, mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'

import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import { macInput } from './cg-events'
import { ComputerHand } from './computer-hand'

/**
 * Своя стрелка ИИ вживую (ADR 0139): настоящая рука на настоящих событиях мака кликает, тянет и
 * крутит колесо на странице отдельного Chrome for Testing (свой временный профиль - браузер
 * человека не трогается), а курсор человека остаётся там, где был. Запуск -
 * AGENTIC_WORKSTATION_COMPUTER_E2E=1; нужен «Универсальный доступ» для того, кто запускает тест.
 * Мышь во время прогона не трогать: тест сверяет, что курсор на месте.
 */

const findChromium = async (): Promise<string | null> => {
  const cache = join(homedir(), 'Library/Caches/ms-playwright')
  const builds = existsSync(cache)
    ? (await readdir(cache)).filter((name) => /^chromium-\d+$/.test(name)).sort()
    : []

  for (const build of builds.reverse()) {
    const app = join(cache, build, 'chrome-mac-arm64/Google Chrome for Testing.app')

    if (existsSync(app)) return app
  }

  return null
}

const isWanted = process.env['AGENTIC_WORKSTATION_COMPUTER_E2E'] === '1'
const app = isWanted && process.platform === 'darwin' ? await findChromium() : null

const PAGE = `<!doctype html><title>own pointer</title><style>body{margin:0;background:#fff}
#b{position:fixed;left:40px;top:40px;width:120px;height:40px}
#h{position:fixed;left:200px;top:40px;width:140px;height:60px;background:#def}
#s{position:fixed;left:40px;top:140px;width:200px;height:120px;overflow:auto;background:#eee}
#d{position:fixed;left:300px;top:160px;width:60px;height:60px;background:#fc9}</style>
<button id=b>Press</button><div id=h>hover</div><div id=s><div style="height:1000px"></div></div>
<div id=d>drag</div><script>
window.log=[];b.onclick=e=>log.push('click:'+e.isTrusted);h.onmouseenter=()=>log.push('hover');
s.onscroll=()=>log.push('scroll');let from=null;d.onmousedown=e=>{from=[e.clientX,e.clientY]};
onmouseup=e=>{if(from){log.push('drag:'+(e.clientX-from[0])+','+(e.clientY-from[1]));from=null}};
</script>`

const AREA = { x: 0, y: 0, width: 4000, height: 4000 }

describe.skipIf(!app)('своя стрелка ИИ вживую (ADR 0139)', () => {
  let browser: ChildProcess | null = null
  let profile = ''
  let socket: WebSocket | null = null
  let origin = { x: 0, y: 0 }
  let calls = 0

  /** Выражение в странице по CDP. */
  const evaluate = <T>(expression: string): Promise<T> => {
    const id = (calls += 1)

    return new Promise((resolve) => {
      const onMessage = (message: { data: unknown }) => {
        const data = JSON.parse(String(message.data)) as {
          id: number
          result: { result: { value: T } }
        }

        if (data.id !== id) return

        socket?.removeEventListener('message', onMessage)
        resolve(data.result.result.value)
      }

      socket?.addEventListener('message', onMessage)
      socket?.send(
        JSON.stringify({
          id,
          method: 'Runtime.evaluate',
          params: { expression, returnByValue: true },
        }),
      )
    })
  }

  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  beforeAll(async () => {
    profile = await mkdtemp(join(tmpdir(), 'aw-own-pointer-'))
    browser = spawn(
      join(app ?? '', 'Contents/MacOS/Google Chrome for Testing'),
      [
        `--user-data-dir=${profile}`,
        '--remote-debugging-port=0',
        '--no-first-run',
        '--no-default-browser-check',
        '--window-position=60,120',
        '--window-size=520,420',
        `--app=data:text/html,${encodeURIComponent(PAGE)}`,
      ],
      { stdio: 'ignore' },
    )

    const portFile = join(profile, 'DevToolsActivePort')

    for (let tries = 0; tries < 100 && !existsSync(portFile); tries += 1) await pause(100)

    const [port] = (await readFile(portFile, 'utf8')).split('\n')
    const pages = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as Array<{
      type: string
      webSocketDebuggerUrl: string
    }>
    const page = pages.find((one) => one.type === 'page')

    socket = new WebSocket(page?.webSocketDebuggerUrl ?? '')
    await new Promise((resolve) => socket?.addEventListener('open', resolve))
    // Запущенный браузер сам встаёт вперёд; open -a открыл бы ему второе окно поверх страницы.
    await pause(800)
    origin = await evaluate<{ x: number; y: number }>(
      '({ x: screenX, y: screenY + outerHeight - innerHeight })',
    )
  }, 20_000)

  afterAll(async () => {
    socket?.close()
    browser?.kill()
    await pause(300)
    await rm(profile, { recursive: true, force: true })
  })

  const at = (x: number, y: number) => ({ x: origin.x + x, y: origin.y + y })

  it('кликает, наводит, тянет и крутит колесо, а курсор человека остаётся на месте', async () => {
    const hand = new ComputerHand(macInput)
    const signal = new AbortController().signal
    const home = macInput.cursor()

    await hand.click(at(100, 60), AREA, { button: 'left', count: 1, modifiers: [] }, signal)
    await hand.hover(at(270, 70), AREA, signal)
    await hand.drag(at(330, 190), at(410, 210), AREA, signal)
    await hand.scroll(at(140, 200), AREA, 200, 0, signal)
    await pause(300)

    const log = await evaluate<string[]>('log')
    const now = macInput.cursor()

    expect(log).toContain('click:true')
    expect(log).toContain('hover')
    expect(log).toContain('drag:80,20')
    expect(log).toContain('scroll')
    expect(Math.hypot(now.x - home.x, now.y - home.y)).toBeLessThan(1)
  }, 30_000)
})
