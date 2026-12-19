import { it, expect, describe } from 'vitest'

import { CLI_SOURCES } from './cli-sources'
import type { FetchText } from './cli-subjects'
import { versionOf, agyPlatform } from './version-feeds'

/** Источник отвечает по адресу; запомнить, куда спросили. */
const answering = (body: string) => {
  const asked: string[] = []
  const fetchText: FetchText = (url) => {
    asked.push(url)

    return Promise.resolve(body)
  }

  return { asked, fetchText }
}

describe('откуда CLI ставится и чем обновляется (ADR 0251)', () => {
  it('Claude Code: родной установщик - `claude update` и его канал на downloads.claude.ai', async () => {
    const source = CLI_SOURCES.claude('/Users/max/.local/share/claude/versions/2.1.331')
    const { asked, fetchText } = answering('2.1.353\n')

    expect(source?.updater).toEqual({ via: 'cli', args: ['update'] })
    expect(source?.command).toBe('claude update')
    expect(await source?.latest(fetchText, '2.1.331')).toBe('2.1.353')
    expect(asked[0]).toMatch(
      /^https:\/\/downloads\.claude\.ai\/claude-code-releases\/(latest|stable)$/,
    )
    expect(CLI_SOURCES.claude('C:\\Users\\max\\.local\\bin\\claude.exe')?.command).toBe(
      'claude update',
    )
  })

  it('каск Homebrew - сам brew: установщик CLI там только печатает команду', () => {
    expect(CLI_SOURCES.claude('/opt/homebrew/Caskroom/claude-code/2.1.352/claude')?.command).toBe(
      'brew upgrade --cask claude-code',
    )
    expect(
      CLI_SOURCES.codex('/opt/homebrew/Caskroom/codex/0.179.0/codex-aarch64')?.updater,
    ).toEqual({ via: 'brew', args: ['upgrade', '--cask', 'codex'] })
    // Каск Antigravity кладёт в bin обёртку-скрипт, а не ссылку.
    expect(CLI_SOURCES.antigravity('/opt/homebrew/bin/agy')?.command).toBe(
      'brew upgrade --cask antigravity-cli',
    )
  })

  it('Codex из npm - `codex update` и метка latest пакета', async () => {
    const source = CLI_SOURCES.codex('/opt/homebrew/lib/node_modules/@openai/codex/bin/codex.js')
    const { asked, fetchText } = answering('{"latest":"0.179.0","alpha":"0.180.0-alpha.8"}')

    expect(source?.command).toBe('codex update')
    expect(await source?.latest(fetchText, '0.179.0')).toBe('0.179.0')
    expect(asked).toEqual(['https://registry.npmjs.org/-/package/@openai/codex/dist-tags'])
  })

  it('OpenCode из homebrew/core - версия формулы и brew; свой установщик - его сервер версий', async () => {
    const core = CLI_SOURCES.opencode('/opt/homebrew/Cellar/opencode/2.3.2/bin/opencode')
    const formula = answering('{"versions":{"stable":"2.5.1","head":null}}')

    expect(core?.command).toBe('brew upgrade opencode')
    expect(await core?.latest(formula.fetchText, '2.3.2')).toBe('2.5.1')

    const own = CLI_SOURCES.opencode('/Users/max/.opencode/bin/opencode')
    const server = answering('{"channel":"latest","version":"2.6.4"}')

    expect(own?.command).toBe('opencode upgrade')
    expect(await own?.latest(server.fetchText, '2.3.2')).toBe('2.6.4')
    expect(server.asked[0]).toBe('https://opencode.ai/update/api/latest/cli/npm?current=2.3.2')
  })

  it('Kimi Code: свой установщик - `kimi upgrade -y`, версия доводится на следующем запуске', async () => {
    const source = CLI_SOURCES.kimi('/Users/max/.kimi-code/bin/kimi')
    const { fetchText } = answering('2.10.1')

    expect(source).toMatchObject({ command: 'kimi upgrade -y', settles: true })
    expect(await source?.latest(fetchText, '2.7.0')).toBe('2.10.1')
  })

  it('Antigravity CLI: установщик Google - `agy update` и манифест платформы', async () => {
    const source = CLI_SOURCES.antigravity('/Users/max/.local/bin/agy')
    const { asked, fetchText } = answering('{"version":"1.6.1","url":"https://x/cli.tar.gz"}')

    expect(source?.command).toBe('agy update')
    expect(await source?.latest(fetchText, '1.5.12')).toBe('1.6.1')
    expect(asked[0]).toMatch(/\/manifests\/[a-z]+_[a-z0-9]+\.json$/)
    expect(agyPlatform('win32', 'x64')).toBe('windows_amd64')
    expect(agyPlatform('darwin', 'arm64')).toBe('darwin_arm64')
  })

  it('незнакомый способ установки (winget, scoop) - молчим, а не гадаем', () => {
    expect(
      CLI_SOURCES.codex('C:\\Users\\max\\AppData\\Local\\Microsoft\\WinGet\\Links\\codex.exe'),
    ).toBeNull()
    expect(CLI_SOURCES.kimi('C:\\Users\\max\\scoop\\apps\\kimi-code\\current\\kimi.exe')).toBeNull()
  })

  it('версия в ответе - `x.y.z` из любой записи; не ответ - null', async () => {
    expect(versionOf('rust-v0.179.0')).toBe('0.179.0')
    expect(versionOf('1.6.1,5833254750781440')).toBe('1.6.1')
    expect(versionOf(null)).toBeNull()

    const broken = answering('<html>502</html>')

    expect(
      await CLI_SOURCES.codex('/x/node_modules/@openai/codex/bin/codex.js')?.latest(
        broken.fetchText,
        '0.179.0',
      ),
    ).toBeNull()
  })
})
