import { it, expect, describe, beforeEach } from 'vitest'

import { useActionNoticeStore } from './action-notice.store'

const failed = { tone: 'danger' as const, title: 'Commit failed' }
const renamed = { tone: 'success' as const, title: 'Renamed' }

describe('итог действия в углу окна', () => {
  beforeEach(() => useActionNoticeStore.setState({ notice: null }))

  it('свой прошлый итог снимается, пока он в углу', () => {
    useActionNoticeStore.getState().show(failed)
    useActionNoticeStore.getState().dismissIf(failed)

    expect(useActionNoticeStore.getState().notice).toBeNull()
  })

  it('итог другого действия, вставший после, остаётся', () => {
    useActionNoticeStore.getState().show(failed)
    useActionNoticeStore.getState().show(renamed)
    useActionNoticeStore.getState().dismissIf(failed)

    expect(useActionNoticeStore.getState().notice).toBe(renamed)
  })

  it('равный по тексту, но другой итог - не свой', () => {
    useActionNoticeStore.getState().show({ ...failed })
    useActionNoticeStore.getState().dismissIf(failed)

    expect(useActionNoticeStore.getState().notice).toEqual(failed)
  })

  it('своего итога не было - угол не трогается', () => {
    useActionNoticeStore.getState().show(renamed)
    useActionNoticeStore.getState().dismissIf(null)

    expect(useActionNoticeStore.getState().notice).toBe(renamed)
  })
})
