import { it, expect, describe } from 'vitest'

import { PartialInput } from './partial-input'

/** Вход целиком одним куском. */
const read = (json: string) => {
  const input = new PartialInput()

  input.push(json)

  return input
}

/** Тот же вход, разрезанный в каждом месте на два куска, - разбор от разреза не зависит. */
const splitsAgree = (json: string) => {
  const whole = read(json)

  for (let at = 0; at <= json.length; at++) {
    const input = new PartialInput()

    input.push(json.slice(0, at))
    input.push(json.slice(at))
    expect(input.fields).toEqual(whole.fields)
    expect([...input.closed]).toEqual([...whole.closed])
    expect(input.breaks).toEqual(whole.breaks)
  }
}

describe('PartialInput', () => {
  it('reads the string fields of a finished input', () => {
    const input = read(
      '{"description": "Remove likes", "subagent_type": "general-purpose", "run_in_background": true, "prompt": "Go"}',
    )

    expect(input.fields).toEqual({
      description: 'Remove likes',
      subagent_type: 'general-purpose',
      prompt: 'Go',
    })
    expect([...input.closed]).toEqual(['description', 'subagent_type', 'prompt'])
  })

  it('gives the last field as far as it is written, not closed yet', () => {
    const input = read('{"description": "Remove Cyrillic", "subagent_type": "gene')

    expect(input.fields).toEqual({ description: 'Remove Cyrillic', subagent_type: 'gene' })
    expect(input.closed.has('subagent_type')).toBe(false)
  })

  it('has nothing before the first key is written', () => {
    expect(read('').fields).toEqual({})
    expect(read('{').fields).toEqual({})
    expect(read('{"descr').fields).toEqual({})
    expect(read('{"description": ').fields).toEqual({})
  })

  it('starts a field the moment its opening quote arrives', () => {
    expect(read('{"description": "').fields).toEqual({ description: '' })
  })

  it('decodes escapes and holds back one cut at the end', () => {
    expect(read('{"prompt": "line\\none \\"q\\" \\u00e9').fields).toEqual({
      prompt: 'line\none "q" é',
    })
    expect(read('{"prompt": "a\\').fields).toEqual({ prompt: 'a' })
    expect(read('{"prompt": "a\\u00').fields).toEqual({ prompt: 'a' })
  })

  it('counts line breaks of a growing file', () => {
    const input = read('{"file_path": "/tmp/a.ts", "content": "one\\ntwo\\nthr')

    expect(input.fields['content']).toBe('one\ntwo\nthr')
    expect(input.breaks['content']).toBe(2)
    expect(input.closed.has('file_path')).toBe(true)
  })

  it('skips nested values, strings with brackets inside them too', () => {
    expect(
      read(
        '{"name": "arch-audit-pool", "args": {"mode": "x}", "list": [1, {"a": "]"}]}, "tail": "t"}',
      ).fields,
    ).toEqual({ name: 'arch-audit-pool', tail: 't' })
    expect(read('{"name": "flow", "args": {"mode": "ver').fields).toEqual({ name: 'flow' })
  })

  it('reads nothing from what is not an object', () => {
    expect(read('["a"]').fields).toEqual({})
    expect(read('"text"').fields).toEqual({})
  })

  it('reads the same however the input is cut into pieces', () => {
    splitsAgree('{"file_path": "/tmp/x", "content": "a\\nb\\\\n\\"c\\" \\u00e9\\n"}')
    splitsAgree('{"name": "flow", "args": {"x": "}", "y": [1, 2]}, "command": "ls -la"}')
  })
})
