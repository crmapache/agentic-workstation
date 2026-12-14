import { Section } from '@agentic-workstation/ui/Section'

import styles from '../FleetAgentView.module.scss'
import type { FleetSectionProps } from '../FleetAgentView.types'

/** Раздел окна агента флота: подпись капсом и текст как есть, с переносами. */
export const FleetSection = ({ caption, text }: FleetSectionProps) => (
  <Section size="sm" title={caption}>
    <div className={styles.text}>{text}</div>
  </Section>
)
