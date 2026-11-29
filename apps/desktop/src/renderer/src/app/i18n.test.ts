import { it, expect, describe } from 'vitest'

import { providerI18n, withOverrides } from '../lib/provider-i18n'
import antigravityEn from '../locales/en.antigravity.json'
import codexEn from '../locales/en.codex.json'
import en from '../locales/en.json'
import kimiEn from '../locales/en.kimi.json'
import openCodeEn from '../locales/en.opencode.json'

import './i18n'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Ключи-листья: путь через точку. */
const leaves = (value: Record<string, unknown>, prefix = ''): string[] =>
  Object.entries(value).flatMap(([key, child]) =>
    isRecord(child) ? leaves(child, `${prefix}${key}.`) : [`${prefix}${key}`],
  )

describe('переводы панели провайдера', () => {
  it('строки провайдеров - только поверх существующих ключей', () => {
    const known = new Set(leaves(en))

    for (const own of [codexEn, antigravityEn, kimiEn, openCodeEn]) {
      expect(leaves(own).filter((key) => !known.has(key))).toEqual([])
    }
  })

  it('поверх общих ложится своё, общие не меняются', () => {
    const base = { a: { b: 'x', c: 'y' }, d: 'z' }

    expect(withOverrides(base, { a: { b: 'own' } })).toEqual({ a: { b: 'own', c: 'y' }, d: 'z' })
    expect(base.a.b).toBe('x')
  })

  it('панель Codex говорит своим именем и своими режимами', () => {
    const t = providerI18n('codex').t

    expect(t('agentPanel.welcome.title')).toBe('Ask Codex about this project')
    expect(t('agentPanel.cliMissingTitle')).toBe('Codex is not installed')
    expect(t('agentPanel.modes.labels.acceptEdits')).toBe('Auto')
    expect(t('agentPanel.composer.placeholder', { agent: 'X' })).toContain('Ask X')
  })

  it('панели Antigravity и Kimi говорят своими именами и режимами', () => {
    expect(providerI18n('antigravity').t('agentPanel.cliMissingTitle')).toBe(
      'Antigravity CLI is not installed',
    )
    expect(providerI18n('kimi').t('agentPanel.modes.labels.auto')).toBe('Ask When Needed')
    expect(providerI18n('kimi').t('agentPanel.modes.labels.bypassPermissions')).toBe('Never Ask')
  })

  it('форма задания называет режим словами его провайдера, а не Claude', () => {
    expect(providerI18n('antigravity').t('tasks.form.modes.auto')).toBe(
      'Auto (Antigravity decides what is safe)',
    )
    expect(providerI18n('kimi').t('tasks.form.modes.auto')).toBe(
      'Ask When Needed (risky commands ask)',
    )
    expect(providerI18n('kimi').t('tasks.form.modes.bypassPermissions')).toBe(
      'Never Ask (nothing asks)',
    )
    expect(providerI18n('codex').t('tasks.form.modes.default')).toBe('Ask me in Notifications')
  })
})
