import { it, expect, describe } from 'vitest'

import type { SecretEntryView } from '@shared/secrets'

import { secretRuns, entryGroups } from './EntryDetails.utils'

describe('secretRuns', () => {
  it('splits a password into letters, digits and symbols', () => {
    expect(secretRuns('Ab12#$c')).toEqual([
      { kind: 'letter', text: 'Ab', at: 0 },
      { kind: 'digit', text: '12', at: 2 },
      { kind: 'symbol', text: '#$', at: 4 },
      { kind: 'letter', text: 'c', at: 6 },
    ])
  })

  it('keeps look-alikes apart: O and 0, l and 1, | and I', () => {
    expect(secretRuns('O0l1|I').map((run) => run.kind)).toEqual([
      'letter',
      'digit',
      'letter',
      'digit',
      'symbol',
      'letter',
    ])
  })

  it('treats non-Latin letters as letters and keeps an emoji whole', () => {
    expect(secretRuns('Пароль😀ñ')).toEqual([
      { kind: 'letter', text: 'Пароль', at: 0 },
      { kind: 'symbol', text: '😀', at: 6 },
      { kind: 'letter', text: 'ñ', at: 8 },
    ])
  })

  it('gives nothing for an empty value', () => {
    expect(secretRuns('')).toEqual([])
  })
})

const entry = (patch: Partial<SecretEntryView>): SecretEntryView => ({
  id: 'e1',
  scope: 'project',
  folder: null,
  kind: 'login',
  icon: null,
  title: 'Huron',
  urls: [],
  username: '',
  hasPassword: false,
  hasTotp: false,
  hasNote: false,
  fields: [],
  vars: [],
  access: 'allow',
  favorite: false,
  createdAt: 0,
  updatedAt: 0,
  usedAt: 0,
  ...patch,
})

describe('entryGroups', () => {
  it('puts sign-in on top and the rest under it', () => {
    const full = entry({
      urls: ['passwords.example.com'],
      username: 'mz',
      hasPassword: true,
      hasNote: true,
      fields: [{ id: 'f1', name: 'Favorite band', hidden: true, value: '' }],
    })

    expect(entryGroups(full)).toEqual({ signIn: true, other: true })
    expect(entryGroups(entry({ hasPassword: true }))).toEqual({ signIn: true, other: false })
  })

  it('keeps the sign-in slots of a login even when only a note is saved', () => {
    expect(entryGroups(entry({ hasNote: true }))).toEqual({ signIn: true, other: true })
  })

  it('has no sign-in group for a note or keys entry without sign-in values', () => {
    expect(entryGroups(entry({ kind: 'note', hasNote: true }))).toEqual({
      signIn: false,
      other: true,
    })
    expect(
      entryGroups(entry({ kind: 'env', vars: [{ id: 'v1', name: 'API_KEY', filled: true }] })),
    ).toEqual({ signIn: false, other: true })
  })

  it('shows no group for an empty entry', () => {
    expect(entryGroups(entry({}))).toEqual({ signIn: false, other: false })
  })
})
