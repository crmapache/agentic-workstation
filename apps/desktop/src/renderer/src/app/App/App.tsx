import { QueryClientProvider } from '@tanstack/react-query'

import { TooltipGroup } from '@agentic-workstation/ui/Tooltip'

import { queryClient } from '../query-client'
import { MainProcessSync } from '../MainProcessSync/MainProcessSync'
import { Workbench } from '../../workbench/Workbench/Workbench'

/**
 * Корень окна: провайдеры, синхронизация с главным процессом и рабочая область. Подсказки
 * окна - одной группой: соседняя после только что закрытой открывается без задержки.
 */
export const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipGroup>
      <MainProcessSync />
      <Workbench />
    </TooltipGroup>
  </QueryClientProvider>
)
