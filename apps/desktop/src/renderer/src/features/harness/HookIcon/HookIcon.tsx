import { forwardRef } from 'react'
import type { LucideIcon, LucideProps } from 'lucide-react'
import { Webhook } from 'lucide-react'

import { HOOK_ICON_VIEW_BOX } from './HookIcon.constants'

/**
 * Значок вида «хук» (ADR 0235): Webhook из lucide с рамкой по его рисунку. Рисунок выше середины
 * своей рамки, и в строке группы рядом с подписью он стоял на 0,3-0,8 px выше середины её
 * заглавных; в плашке плитки - так же выше её середины. Тот же тип, что у значков lucide: его
 * берут плашка, плитка и раздел.
 */
export const HookIcon: LucideIcon = forwardRef<SVGSVGElement, Omit<LucideProps, 'ref'>>(
  (props, ref) => <Webhook ref={ref} viewBox={HOOK_ICON_VIEW_BOX} {...props} />,
)

HookIcon.displayName = 'HookIcon'
