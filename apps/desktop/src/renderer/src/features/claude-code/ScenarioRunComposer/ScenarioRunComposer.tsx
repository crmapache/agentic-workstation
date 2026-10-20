import { useId, useState } from 'react'
import type { DragEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'

import { carriesFiles } from '../field-clipboard.utils'
import composerStyles from '../Composer/Composer.module.scss'
import { suggestOptionId } from '../Composer/Composer.utils'
import { FieldChips } from '../Composer/parts/FieldChips'
import { ImproveNote } from '../Composer/parts/ImproveNote'
import { SuggestList } from '../Composer/parts/SuggestList'
import { WritingTools } from '../Composer/parts/WritingTools'
import { useHeadComposer } from './ScenarioRunComposer.hooks'
import styles from './ScenarioRunComposer.module.scss'
import type { ScenarioRunComposerProps } from './ScenarioRunComposer.types'

/**
 * Поле главному потоку под лентой прогона (поле головы в ACC) - полноценное поле IDE, тот же
 * вид и те же части, что у поля чата: подсказка «@» и улучшение над рамкой, текст с чипами,
 * в ряду - звёздочка и скрепка, справа Send. Голова - один разговор на всю ночь, слова и её
 * ответ ложатся в ленту под карточкой, где прогон стоит. У законченного прогона поле молчит
 * и говорит, куда идти - в чат.
 */
export const ScenarioRunComposer = (props: ScenarioRunComposerProps) => {
  const { t } = useTranslation()
  const listId = useId()
  const [isDropping, setIsDropping] = useState(false)
  const composer = useHeadComposer(props)
  const { field, suggest, improve, handlers, isOver } = composer
  const { fieldRef, registry, handleInput, handleCompositionEnd, clearChipSelection } = field
  const hasRows = suggest.rows.length > 0
  const placeholder = isOver
    ? t('claudeCode.scenarios.run.tell.over')
    : t('claudeCode.scenarios.run.tell.placeholder')

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (isOver || !carriesFiles(event.dataTransfer)) return

    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setIsDropping(true)
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDropping(false)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    setIsDropping(false)

    if (!isOver) composer.clipboard.handleDrop(event)
  }

  return (
    <div className={styles.scenarioRunComposer} data-over={isOver || undefined}>
      {hasRows && (
        <SuggestList
          id={listId}
          rows={suggest.rows}
          highlight={suggest.highlight}
          isFiles={suggest.isFiles}
          onPick={suggest.pick}
          onHover={suggest.hover}
        />
      )}
      <ImproveNote
        note={improve.note}
        canRestore={improve.canRestore}
        onRestore={improve.restore}
      />
      <div
        className={composerStyles.box}
        data-dropping={isDropping || undefined}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}>
        <div
          ref={fieldRef}
          role="textbox"
          aria-multiline
          aria-label={t('claudeCode.scenarios.run.tell.placeholder')}
          aria-disabled={isOver || undefined}
          aria-controls={hasRows ? listId : undefined}
          aria-activedescendant={hasRows ? suggestOptionId(listId, suggest.highlight) : undefined}
          className={composerStyles.field}
          data-placeholder={composer.draft.tokens.length > 0 ? undefined : placeholder}
          contentEditable={!isOver}
          suppressContentEditableWarning
          onInput={(event) => handleInput(event.nativeEvent)}
          onCompositionEnd={handleCompositionEnd}
          onKeyDown={handlers.handleKeyDown}
          onPaste={composer.clipboard.handlePaste}
          onCopy={composer.clipboard.handleCopy}
          onCut={composer.clipboard.handleCut}
          onDragStart={composer.clipboard.handleDragStart}
          onMouseDown={clearChipSelection}
          onFocus={handlers.handleFocus}
          onBlur={handlers.handleBlur}
        />
        <FieldChips registry={registry} fieldRef={fieldRef} />
        <div className={composerStyles.toolbar}>
          {!isOver && (
            <WritingTools
              canImprove={improve.canImprove}
              isImproving={improve.running}
              isRetry={improve.retry}
              isShell={false}
              canSlash={false}
              onImprove={() => void improve.run()}
              onAttach={handlers.handleAttach}
            />
          )}
          <span className={composerStyles.spacer} />
          <Button
            size="sm"
            variant="primary"
            disabled={!composer.canSend}
            onClick={handlers.handleSend}>
            {t('claudeCode.scenarios.run.tell.send')}
          </Button>
        </div>
      </div>
    </div>
  )
}
