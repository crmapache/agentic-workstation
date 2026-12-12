import { it, expect, describe } from 'vitest'

import { voiceNote, isVoiceNote, voiceFromNote, splitVoiceNote } from './voice-note'

describe('voiceNote', () => {
  it('asks for a short spoken reply in the language of the line', () => {
    const note = voiceNote({ lang: 'ru' })

    expect(note).toContain('Reply in Russian')
    expect(note.startsWith('<system-reminder>')).toBe(true)
    expect(note.endsWith('</system-reminder>')).toBe(true)
    expect(note).not.toContain('heard it only up to')
  })

  // ADR 0141: у синтеза нет разметки ударений - только текст, написанный для уха.
  it('asks to write for the ear, and ё only in Russian', () => {
    const russian = voiceNote({ lang: 'ru' })

    expect(russian).toContain('Write for the ear: end each sentence with a period')
    expect(russian).toContain('No abbreviations, symbols')
    expect(russian).toContain('Write ё wherever it belongs')
    expect(voiceNote({ lang: 'es', screen: 'showing' })).toContain('Write for the ear')
    expect(voiceNote({ lang: 'en' })).not.toContain('ё')
  })

  it('tells the model what the person heard of the reply they cut off', () => {
    const note = voiceNote({ lang: 'en', heard: 'First sentence. Second' })

    expect(note).toContain('heard it only up to: "First sentence. Second"')
  })

  // ADR 0187: человек договорил мысль до ответа - модель отвечает на обе части вместе.
  it('tells the model the words continue the previous message only when they do', () => {
    expect(voiceNote({ lang: 'ru', continues: true })).toContain(
      "continue the user's previous message",
    )
    expect(voiceNote({ lang: 'ru' })).not.toContain('previous message')
  })

  it('a call that can show tells the model it may show on the screen when asked (ADR 0140)', () => {
    const note = voiceNote({ lang: 'en', screen: 'ready' })

    expect(note).toContain('1-3 sentences')
    expect(note).toContain('You can also show things on the user')
    expect(note).toContain('the IDE hangs up after 5 seconds of their silence')
    expect(note).not.toContain('Walkthrough: you are showing things')
    expect(voiceNote({ lang: 'en' })).not.toContain('show things on the user')
  })

  it('tells the model it shows things on the screen while the showing goes on', () => {
    const note = voiceNote({ lang: 'ru', screen: 'showing' })

    expect(note).toContain('Walkthrough: you are showing things')
    // ADR 0135: вопрос - только инструментом ask, каждый ответ начинается словами, а не молчанием.
    expect(note).toContain('ask questions only with its ask tool')
    expect(note).toContain('Start every reply with one short sentence')
    // ADR 0140: конец показа - не конец звонка.
    expect(note).toContain('the IDE hangs up after 5 seconds of their silence')
    expect(note).not.toContain('1-3 sentences')
    expect(note).not.toContain('user_marks')
    expect(voiceFromNote(note)).toEqual({ lang: 'ru' })
  })

  it('tells the model to look at the marks the user drew', () => {
    expect(voiceNote({ lang: 'ru', screen: 'showing', drawn: 1 })).toContain(
      'the user drew a mark on the screen: call the walkthrough tool user_marks',
    )
    expect(voiceNote({ lang: 'ru', screen: 'showing', drawn: 3 })).toContain('drew 3 marks')
  })

  it('keeps only the tail of a long heard part', () => {
    const note = voiceNote({ lang: 'en', heard: `${'a'.repeat(1000)}END` })

    expect(note).toContain('END"')
    expect(note).not.toContain('a'.repeat(400))
  })
})

describe('reading the note back', () => {
  it('finds the language of a voice line', () => {
    expect(voiceFromNote(voiceNote({ lang: 'es' }))).toEqual({ lang: 'es' })
    expect(isVoiceNote(voiceNote({ lang: 'pt' }))).toBe(true)
  })

  it('does not take the person talking about the note for the note', () => {
    expect(voiceFromNote('Voice call: the user said this out loud (language: ru)')).toBeNull()
    expect(isVoiceNote('what is <system-reminder>?')).toBe(false)
  })

  it('splits the words from a note sent in one text', () => {
    const text = `Show my meetings\n\n${voiceNote({ lang: 'ru' })}`

    expect(splitVoiceNote(text)).toEqual({ text: 'Show my meetings', voice: { lang: 'ru' } })
  })

  it('keeps what follows the note, like an editor note sent after it', () => {
    const text = `Fix it\n\n${voiceNote({ lang: 'en' })}\n\n# Context from my IDE setup:`

    expect(splitVoiceNote(text)).toEqual({
      text: 'Fix it\n\n# Context from my IDE setup:',
      voice: { lang: 'en' },
    })
  })

  it('leaves a text without a note as it is', () => {
    expect(splitVoiceNote('Hello')).toEqual({ text: 'Hello', voice: null })
  })
})
