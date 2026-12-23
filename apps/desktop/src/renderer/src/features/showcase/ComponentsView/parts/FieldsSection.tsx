import { useState } from 'react'
import { Search, CaseSensitive } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CodeField } from '@agentic-workstation/ui/CodeField'
import { CodeSnippet } from '@agentic-workstation/ui/CodeSnippet'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { ProgressBar } from '@agentic-workstation/ui/ProgressBar'
import { Spinner } from '@agentic-workstation/ui/Spinner'
import { TextArea } from '@agentic-workstation/ui/TextArea'
import { TextField } from '@agentic-workstation/ui/TextField'

import { PROGRESS_STEPS, PROGRESS_SAMPLES } from '../ComponentsView.constants'
import styles from '../ComponentsView.module.scss'
import { ShowcaseSection } from '../../ShowcaseSection/ShowcaseSection'
import { Specimen } from '../../Specimen/Specimen'
import { DateTimeFieldsSpecimen } from './DateTimeFieldsSpecimen'
import { FoundListSpecimen } from './FoundListSpecimen'
import { IconFieldSpecimen } from './IconFieldSpecimen'
import { RollingLineSpecimen } from './RollingLineSpecimen'
import { SearchListSpecimen } from './SearchListSpecimen'
import { SelectFieldSpecimen } from './SelectFieldSpecimen'

/**
 * Раздел «Поля и прогресс»: поле с иконкой, поле с ошибкой, недоступное, многострочное, поле
 * выбора, список поиска под полем, строка кода с копией, полосы прогресса, знак работы без доли - и он же
 * кольцом вокруг номера, как у текущей остановки дороги сценария.
 */
export const FieldsSection = () => {
  const { t } = useTranslation('showcase')
  const [query, setQuery] = useState('')
  const [chatQuery, setChatQuery] = useState('')
  const [branch, setBranch] = useState('main')
  const [note, setNote] = useState('')
  const [code, setCode] = useState('482')

  return (
    <ShowcaseSection title={t('sections.fields')}>
      <Specimen label={t('specimens.textField')} layout="column">
        <TextField
          label={t('samples.search')}
          hideLabel
          icon={Search}
          placeholder={t('samples.searchPlaceholder')}
          value={query}
          onChange={setQuery}
        />
        {/* Кнопки внутри поля справа (trailing): поиск по чатам - стереть и переключатели. */}
        <TextField
          label={t('samples.search')}
          hideLabel
          icon={Search}
          placeholder={t('samples.searchPlaceholder')}
          value={chatQuery}
          trailing={
            <IconButton icon={CaseSensitive} size="sm" label={t('samples.matchCase')} active />
          }
          onChange={setChatQuery}
        />
        <TextField
          label={t('samples.fieldLabel')}
          placeholder={t('samples.fieldPlaceholder')}
          value=""
          disabled
          onChange={() => undefined}
        />
      </Specimen>

      <Specimen label={t('specimens.textFieldError')} layout="column">
        <TextField
          label={t('samples.fieldLabel')}
          value={branch}
          error={t('samples.fieldError')}
          onChange={setBranch}
        />
      </Specimen>

      <Specimen label={t('specimens.codeField')} layout="column">
        <CodeField label={t('samples.codeField')} value={code} onChange={setCode} />
        <CodeField label={t('samples.codeField')} value={code} invalid onChange={setCode} />
        <CodeField label={t('samples.codeField')} value="482916" disabled onChange={setCode} />
      </Specimen>

      <Specimen label={t('specimens.textArea')} layout="column">
        <TextArea
          label={t('samples.noteLabel')}
          placeholder={t('samples.notePlaceholder')}
          value={note}
          onChange={setNote}
        />
        <TextArea
          label={t('samples.instructionsLabel')}
          placeholder={t('samples.notePlaceholder')}
          value={note}
          resizable
          onChange={setNote}
        />
        <TextArea
          label={t('samples.noteLabel')}
          value={t('samples.noteSample')}
          error={t('samples.noteError')}
          onChange={() => undefined}
        />
        <TextArea
          label={t('samples.noteLabel')}
          value={t('samples.noteSample')}
          disabled
          onChange={() => undefined}
        />
      </Specimen>

      <SelectFieldSpecimen />

      <IconFieldSpecimen />

      <DateTimeFieldsSpecimen />

      <SearchListSpecimen />
      <FoundListSpecimen />

      <Specimen label={t('specimens.codeSnippet')} layout="column">
        <CodeSnippet
          code={t('samples.snippetShort')}
          copyLabel={t('samples.copy')}
          copiedLabel={t('samples.copied')}
        />
        <CodeSnippet
          code={t('samples.snippetLong')}
          copyLabel={t('samples.copy')}
          copiedLabel={t('samples.copied')}
        />
      </Specimen>

      <Specimen label={t('specimens.progress')} layout="column">
        {PROGRESS_SAMPLES.map(({ value, tone }) => (
          <ProgressBar key={value} value={value} tone={tone} label={t('samples.progressLabel')} />
        ))}
        <ProgressBar label={t('samples.progressLabel')} />
        <ProgressBar steps={PROGRESS_STEPS} label={t('samples.progressSteps')} />
      </Specimen>

      <Specimen label={t('specimens.spinner')}>
        <Spinner label={t('samples.spinnerLabel')} />
        <Spinner size="md" label={t('samples.spinnerLabel')} />
        <Spinner tone="neutral" label={t('samples.spinnerLabel')} />
        <Spinner size="md" tone="neutral" label={t('samples.spinnerLabel')} />
        <Spinner tone="warning" label={t('samples.spinnerLabel')} />
        <Spinner size="md" tone="warning" label={t('samples.spinnerLabel')} />
        <Spinner variant="steps" label={t('samples.spinnerLabel')} />
        <Spinner size="md" variant="steps" label={t('samples.spinnerLabel')} />
        <Spinner tone="neutral" variant="steps" label={t('samples.spinnerLabel')} />
        <Spinner tone="warning" variant="steps" label={t('samples.spinnerLabel')} />
        <Spinner size="md" tone="warning" variant="steps" label={t('samples.spinnerLabel')} />
        <span className={styles.spinnerSign}>
          {t('samples.spinnerStop')}
          <span className={styles.spinnerAround}>
            <Spinner size="around" tone="warning" label={t('samples.spinnerLabel')} />
          </span>
        </span>
      </Specimen>

      <RollingLineSpecimen />
    </ShowcaseSection>
  )
}
