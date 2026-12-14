import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Modal } from '@agentic-workstation/ui/Modal'

import styles from '../TaskCapsules.module.scss'
import type { CapsuleSheetProps } from '../TaskCapsules.types'
import { sheetLines, capsuleTitle, sheetSubtitle } from '../TaskCapsules.utils'
import { fleetAgentAt } from '../../AgentRun/AgentRun.utils'
import { FleetAgentSheet } from '../../AgentRun/parts/FleetAgentSheet'
import { FleetList } from '../../AgentRun/parts/FleetList'
import { useNow } from '../../../../lib/now.hooks'
import { PathText } from '../../../../shell/PathText/PathText'

/**
 * Лист задачи по нажатию на капсулу: что это, сколько идёт (у будильника - сколько ждать), чем
 * занята, поручение или команда целиком и «остановить» во всю ширину. У workflow - ещё его флот,
 * как в панели IDE: фазы и агенты, агент открывается своим окном поверх. Лист и есть «точно?»:
 * человек видит, что останавливает, прежде чем нажать. Кончилась задача - лист уходит с капсулой.
 */
export const CapsuleSheet = ({ capsule, offset, reader, onStop, onClose }: CapsuleSheetProps) => {
  const { t } = useTranslation()
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const now = useNow(1000) + offset
  const subtitle = sheetSubtitle(t, capsule, now)
  const opened = openIndex === null ? null : fleetAgentAt(capsule.fleet, openIndex)

  const handleStop = () => {
    onStop?.(capsule)
    onClose()
  }

  return (
    <Modal
      open
      title={capsuleTitle(t, capsule, offset)}
      description={subtitle || undefined}
      closeLabel={t('common.close')}
      closeSize="touch"
      onClose={onClose}
      footer={
        onStop &&
        capsule.stop && (
          <div className={styles.sheetActions}>
            <Button size="touch" variant="danger" onClick={handleStop}>
              {t(`capsules.stop.${capsule.kind}`)}
            </Button>
          </div>
        )
      }>
      <div className={styles.sheet}>
        {sheetLines(t, capsule).map((line) => (
          <section key={line.key} className={styles.sheetPart}>
            <h3 className={styles.sheetLabel}>{line.label}</h3>
            {line.code ? (
              <pre className={styles.sheetCode}>
                <PathText text={line.value} />
              </pre>
            ) : (
              <p className={styles.sheetText}>
                <PathText text={line.value} />
              </p>
            )}
          </section>
        ))}
        {capsule.fleet && <FleetList fleet={capsule.fleet} live now={now} onOpen={setOpenIndex} />}
      </div>
      {opened && (
        <FleetAgentSheet
          agent={opened}
          live
          now={now}
          reader={reader}
          onClose={() => setOpenIndex(null)}
        />
      )}
    </Modal>
  )
}
