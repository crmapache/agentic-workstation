import { it, expect, describe } from 'vitest'

import {
  failureOf,
  safeFilename,
  feedbackTarget,
  describeFailure,
  buildFeedbackRequest,
} from './feedback-request'
import {
  FEEDBACK_KEY_ENV,
  FEEDBACK_URL_ENV,
  FEEDBACK_KEY_HEADER,
  FEEDBACK_SERVICE_KEY,
} from './feedback.constants'

const TARGET = { url: 'https://feedback.example/v1/feedback', key: 'k' }

/** Разобрать собранный запрос обратно настоящим разборщиком multipart. */
const parse = async (request: Awaited<ReturnType<typeof buildFeedbackRequest>>) =>
  new Request(request.url, {
    method: 'POST',
    headers: request.headers,
    body: new Uint8Array(request.body),
  }).formData()

describe('запрос отзыва', () => {
  it('поля и файлы - как ждёт сервис, ключ - в заголовке', async () => {
    const request = await buildFeedbackRequest(
      {
        kind: 'bug',
        text: 'It hangs',
        email: 'me@example.com',
        environment: 'Amazing IDE 0.3.0 · macOS 15',
        report: 'report body',
        files: [
          { name: 'снимок.png', bytes: new Uint8Array([1, 2, 3]) },
          { name: 'a"b\r\nX-Evil: 1.log', bytes: new Uint8Array([4]) },
        ],
      },
      TARGET,
    )

    expect(request.url).toBe(TARGET.url)
    expect(request.headers[FEEDBACK_KEY_HEADER]).toBe('k')
    expect(request.headers['content-type']).toMatch(/^multipart\/form-data; boundary=/)

    const form = await parse(request)

    expect(form.get('kind')).toBe('bug')
    expect(form.get('text')).toBe('It hangs')
    expect(form.get('email')).toBe('me@example.com')
    expect(form.get('environment')).toBe('Amazing IDE 0.3.0 · macOS 15')

    const report = form.get('report')

    expect(report).toBeInstanceOf(File)
    expect(await (report as File).text()).toBe('report body')

    const files = form.getAll('file') as File[]

    expect(files.map((item) => item.name)).toEqual(['снимок.png', 'a_b__X-Evil: 1.log'])
    expect([...new Uint8Array(await files[0]!.arrayBuffer())]).toEqual([1, 2, 3])
  })

  it('без отчёта и файлов - только текстовые поля, текст идёт первым', async () => {
    const request = await buildFeedbackRequest(
      { kind: 'hello', text: 'Hi', email: '', environment: 'env', report: null, files: [] },
      TARGET,
    )
    const form = await parse(request)

    expect([...form.keys()]).toEqual(['kind', 'text', 'email', 'environment'])
    expect(new TextDecoder().decode(request.body).indexOf('name="kind"')).toBeGreaterThan(0)
  })

  it('адрес и ключ подменяются окружением, иначе - опубликованные', () => {
    expect(feedbackTarget({})).toEqual({
      url: 'https://feedback.mzpizote.com/v1/feedback',
      key: FEEDBACK_SERVICE_KEY,
    })
    expect(
      feedbackTarget({ [FEEDBACK_URL_ENV]: 'http://localhost:8081/', [FEEDBACK_KEY_ENV]: ' x ' }),
    ).toEqual({ url: 'http://localhost:8081/v1/feedback', key: 'x' })
  })

  it('имя файла не выбирается из поля формы', () => {
    expect(safeFilename('a"b\\c\nd')).toBe('a_b_c_d')
    expect(safeFilename('')).toBe('file')
    expect(safeFilename(`${'x'.repeat(300)}.log`)).toHaveLength(120)
  })

  it('ответ сервиса - кодом причины', () => {
    expect(failureOf(204)).toBeNull()
    expect(failureOf(413)).toBe('tooLarge')
    expect(failureOf(429)).toBe('tooMany')
    expect(failureOf(400)).toBe('refused')
    expect(failureOf(403)).toBe('refused')
    expect(failureOf(502)).toBe('service')
  })

  it('немая цепочка причин всё равно что-то говорит', () => {
    const inner = new Error('')

    inner.name = 'UnresolvedAddressException'

    expect(describeFailure(new TypeError('fetch failed', { cause: inner }))).toBe(
      'TypeError <- UnresolvedAddressException: fetch failed',
    )
    expect(describeFailure('boom')).toBe('boom')
  })
})
