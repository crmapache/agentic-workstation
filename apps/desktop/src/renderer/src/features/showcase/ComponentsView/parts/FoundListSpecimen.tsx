import { useRef, useState } from 'react'
import { Search, AlignLeft, MessageSquare } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'
import { ListBox } from '@agentic-workstation/ui/ListBox'
import { useListBox } from '@agentic-workstation/ui/ListBox.hooks'
import { ListBoxOption } from '@agentic-workstation/ui/ListBoxOption'
import { Popover } from '@agentic-workstation/ui/Popover'
import { useFieldPopover } from '@agentic-workstation/ui/Popover.hooks'
import { TextField } from '@agentic-workstation/ui/TextField'

import { FOUND_SAMPLES } from '../ComponentsView.constants'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Образец находок под полем (ADR 0264): строки tall - подпись до двух строк, путь, кусок
 * найденного; сделанная - тише. Список - в Popover у правого края поля (anchorEnd), который
 * держит поле (useFieldPopover): открыт, пока в поле фокус, клик по самому полю его не закрывает.
 */
export const FoundListSpecimen = () => {
  const { t } = useTranslation('showcase')
  const box = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const popover = useFieldPopover(isOpen, box)
  const list = useListBox(isOpen ? FOUND_SAMPLES.length : 0, query)

  const handlePick = () => setIsOpen(false)

  return (
    <Specimen label={t('specimens.listBoxTall')} layout="column">
      <div ref={box}>
        <TextField
          {...list.comboboxProps}
          label={t('samples.foundLabel')}
          hideLabel
          icon={Search}
          placeholder={t('samples.foundLabel')}
          value={query}
          onChange={setQuery}
          onFocus={() => setIsOpen(true)}
          onBlur={() => setIsOpen(false)}
          onKeyDown={(event) => list.handleKeyDown(event, handlePick)}
        />
      </div>
      <Popover {...popover} dismiss="manual" placement="anchorEnd" width="lg">
        {isOpen && (
          <ListBox {...list.listBoxProps} label={t('samples.foundLabel')}>
            {FOUND_SAMPLES.map((sample, index) => (
              <ListBoxOption
                key={sample.key}
                id={list.optionId(index)}
                size="tall"
                leading={<ChoiceMark shape="square" checked={sample.done} tone="success" />}
                label={sample.label}
                highlight={[{ start: 0, length: 3 }]}
                dimmed={sample.done}
                description={t(`samples.foundPaths.${sample.key}`)}
                snippet={
                  sample.snippet === null
                    ? undefined
                    : {
                        text: t(`samples.foundSnippets.${sample.key}`),
                        highlight: [{ start: 0, length: 6 }],
                        icon: sample.snippet === 'comment' ? MessageSquare : AlignLeft,
                      }
                }
                active={index === list.activeIndex}
                onSelect={handlePick}
                onActivate={() => list.setActiveIndex(index)}
              />
            ))}
          </ListBox>
        )}
      </Popover>
    </Specimen>
  )
}
