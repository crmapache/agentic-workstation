import { it, expect } from 'vitest'

import { quiet } from './canvas-visit'

it('слова Chromium: путь файла вместо адреса черновика, правило CSP не пересказывается', () => {
  const base = 'aw-page://canvas-14e001c9-06fe-4e3f-bdd8-2ed1cdedb4cd/draft/'

  expect(quiet(`ReferenceError: x is not defined\n at ${base}index.html?1440x900:1:117`)).toBe(
    'ReferenceError: x is not defined at index.html:1:117',
  )
  expect(quiet(`at f (${base}assets/app.js:3:1)`)).toBe('at f (assets/app.js:3:1)')
  expect(
    quiet(
      'Loading the script \'https://cdn.test/a.js?1x2\' violates the following Content Security Policy directive: "script-src".',
    ),
  ).toBe("Loading the script 'https://cdn.test/a.js?1x2'")
})
