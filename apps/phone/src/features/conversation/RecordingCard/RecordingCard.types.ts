import type { RecordingWire } from '@agentic-workstation/remote-protocol/live-wire-types'

export type RecordingCardProps = { agentId: string; recording: RecordingWire }

export type RecordingPlayerProps = RecordingCardProps & { caption: string; onClose: () => void }
