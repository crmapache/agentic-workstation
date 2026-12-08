import { it, expect, describe } from 'vitest'

import { blockedUrlOf, blockingFrameOf, isAccessRefusal, isSrcdocWithTail } from './srcdoc-frames'

const PAGE = 'https://youtrack.example/issue/ITS-32100'

/** Отказ Chrome по адресу - слово в слово, как его отдаёт chrome.debugger. */
const cannotAccess = (url: string) =>
  `Cannot access contents of url "${url}". Extension manifest must request permission to access this host.`

describe('отказы Chrome из-за кадров (ADR 0170)', () => {
  it('достаёт адрес из отказа и узнаёт about:srcdoc с хвостом', () => {
    expect(blockedUrlOf(cannotAccess('about:srcdoc#locale=en&editable=false'))).toBe(
      'about:srcdoc#locale=en&editable=false',
    )
    expect(blockedUrlOf('Cannot access a chrome:// URL')).toBeNull()

    expect(isSrcdocWithTail('about:srcdoc#locale=en&editable=false')).toBe(true)
    expect(isSrcdocWithTail('about:srcdoc?x=1')).toBe(true)
    expect(isSrcdocWithTail('about:srcdoc')).toBe(false)
    expect(isSrcdocWithTail('about:blank#x')).toBe(false)
  })

  it('отличает кадр, закрывший вкладку, от закрытой самой страницы', () => {
    expect(blockingFrameOf(cannotAccess('about:srcdoc#a'), PAGE)).toBe('about:srcdoc#a')
    expect(blockingFrameOf(cannotAccess(PAGE), PAGE)).toBeNull()
    expect(
      blockingFrameOf('Cannot access a chrome-extension:// URL of different extension', PAGE),
    ).toBe('chrome-extension://')
    expect(
      blockingFrameOf(
        'Cannot access a chrome-extension:// URL of different extension',
        'chrome-extension://other/page.html',
      ),
    ).toBeNull()
    expect(blockingFrameOf('Cannot access a chrome:// URL', 'chrome://settings/')).toBeNull()
    expect(blockingFrameOf('Cannot access a chrome:// URL', PAGE)).toBe('chrome://')
    expect(blockingFrameOf('The extensions gallery cannot be scripted.', PAGE)).toBeNull()
  })

  it('отказ доступа отличает от обычной ошибки команды', () => {
    expect(isAccessRefusal(cannotAccess('about:srcdoc#a'))).toBe(true)
    expect(isAccessRefusal('Cannot access a chrome:// URL')).toBe(true)
    expect(isAccessRefusal('No node with given id found')).toBe(false)
  })
})
