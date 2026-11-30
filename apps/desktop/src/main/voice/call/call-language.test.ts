import { it, expect, describe } from 'vitest'

import { isForeign, askedLanguage, isForeignSpeech } from './call-language'

describe('call language (ADR 0138)', () => {
  it('hears an explicit request to switch the language in Russian, English and Spanish', () => {
    expect(askedLanguage('Давай по-английски')).toBe('en')
    expect(askedLanguage('Говори со мной на испанском, пожалуйста')).toBe('es')
    expect(askedLanguage('Переключись на русский')).toBe('ru')
    expect(askedLanguage('Отвечай теперь по-немецки')).toBe('de')
    expect(askedLanguage("Let's speak Russian")).toBe('ru')
    expect(askedLanguage('Can you switch to Spanish please')).toBe('es')
    expect(askedLanguage('Answer in English from now on')).toBe('en')
    expect(askedLanguage('Habla en inglés, por favor')).toBe('en')
    expect(askedLanguage('Cambiemos al ruso')).toBe('ru')
  })

  it('does not take a task about a language for a request to switch', () => {
    expect(askedLanguage('Напиши письмо на английском')).toBeNull()
    expect(askedLanguage('Давай напишем письмо на английском')).toBeNull()
    expect(askedLanguage('Ответь ему по-английски')).toBeNull()
    expect(askedLanguage('Translate this page to English')).toBeNull()
    expect(askedLanguage('Reply to him in Spanish')).toBeNull()
    expect(askedLanguage('Это английская версия сайта')).toBeNull()
  })

  it('sets aside a line that is not in the call language', () => {
    // Приложение «Шахматы» озвучивает ход, а микрофон его слышит (прогон 2026-11-28).
    expect(isForeign('pony seven two e six', ['en'], 'ru')).toBe(true)
    expect(isForeign('A massa muscular seu dez por zura', ['pt'], 'ru')).toBe(true)
    expect(isForeign('Te voy a', ['es'], 'ru')).toBe(true)
    expect(isForeign('Te voy a', ['es'], 'en')).toBe(true)
    expect(isForeign('Покажи, как ходит конь', ['ru'], 'en')).toBe(true)
  })

  it('keeps a line in the call language, a mixed one and a short one', () => {
    expect(isForeign('Покажи, как ходит конь', ['ru'], 'ru')).toBe(false)
    expect(isForeign('Ok, а теперь посмотри почту', ['pt'], 'ru')).toBe(false)
    expect(isForeign('да', ['ru'], 'en')).toBe(false)
    expect(isForeign('Open the settings now', ['en'], 'en')).toBe(false)
    expect(isForeign('Do it with the knight', ['es'], 'en')).toBe(false)
  })
  it('does not let foreign speech cut the answer, from the first Latin word in a Russian call', () => {
    expect(isForeignSpeech('pony', ['en'], ['ru'])).toBe(true)
    expect(isForeignSpeech('Ok, а теперь', ['ru'], ['ru'])).toBe(false)
    expect(isForeignSpeech('стоп', ['ru'], ['en'])).toBe(false)
    expect(isForeignSpeech('stop', ['en'], ['ru'])).toBe(false)
    expect(isForeignSpeech('Te voy', ['es'], ['en'])).toBe(false)
  })

  // ADR 0151: человек перебил по-русски в испанском звонке - русский теперь и его язык.
  it('takes speech in any language of the person in the call, and a call to the AI in any', () => {
    expect(isForeignSpeech('вернись на шаг назад', ['ru'], ['es'])).toBe(true)
    expect(isForeignSpeech('вернись на шаг назад', ['ru'], ['es', 'ru'])).toBe(false)
    expect(isForeignSpeech('Стой, стой, слушай меня', ['ru'], ['es'])).toBe(false)
    expect(isForeignSpeech('Слушай, покажи ещё раз', ['ru'], ['es'])).toBe(false)
    expect(isForeignSpeech('pony seven two', ['en'], [])).toBe(false)
  })
})
