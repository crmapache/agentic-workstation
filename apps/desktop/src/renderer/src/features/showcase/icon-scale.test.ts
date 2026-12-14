import { it, expect } from 'vitest'

import { ICON_SCALE } from '@agentic-workstation/ui/Icon.constants'

/*
 * Шкала глифов в коде (lucide берёт число) - та же, что токены --size-icon-* в стилях: правка
 * одного места без другого развела бы значки кнопок и строк с их рамками.
 */
const [tokensCss = ''] = Object.values(
  import.meta.glob<string>('../../../../../../../packages/ui/src/styles/tokens.css', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
)

it('шкала глифов в коде совпадает с токенами --size-icon-*', () => {
  for (const [step, size] of Object.entries(ICON_SCALE)) {
    expect(tokensCss, step).toContain(`--size-icon-${step}: ${size}px;`)
  }
})
