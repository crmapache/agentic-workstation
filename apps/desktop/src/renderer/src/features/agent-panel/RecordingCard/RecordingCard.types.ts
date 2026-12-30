import type { Recording } from '@shared/recordings'

export type RecordingCardProps = { recording: Recording }

export type RecordingPlayerProps = { recording: Recording; caption: string; onClose: () => void }
