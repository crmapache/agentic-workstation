import type { ArtifactCard, ArtifactsState, ArtifactWriting } from '@shared/artifacts'

/** Страницы одного проекта: на полке, в корзине и те, что ИИ пишет сейчас. */
export const projectArtifacts = (
  state: ArtifactsState | undefined,
  projectPath: string,
): { items: ArtifactCard[]; trash: ArtifactCard[]; writings: ArtifactWriting[] } => {
  const own = state?.items.filter((card) => card.projects.includes(projectPath)) ?? []

  return {
    items: own.filter((card) => card.trashedAt === null),
    trash: own.filter((card) => card.trashedAt !== null),
    writings: state?.writings.filter((writing) => writing.projectPath === projectPath) ?? [],
  }
}
