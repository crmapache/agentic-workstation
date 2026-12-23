import type { Palette } from '@agentic-workstation/artifact-kit/schema/plain'

export type PalettePickerProps = { value: Palette; onPick: (palette: Palette) => void }
