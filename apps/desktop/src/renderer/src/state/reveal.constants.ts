import { IS_MAC } from '../lib/platform'

/**
 * Подпись пункта «показать в Finder» - одна у дерева, вкладки редактора и списка изменений. На
 * Windows системный обзор файлов - Проводник, и пункт зовётся по нему.
 */
export const REVEAL_LABEL = IS_MAC ? 'reveal.label' : 'reveal.labelWindows'
