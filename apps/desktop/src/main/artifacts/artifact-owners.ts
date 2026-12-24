import { existsSync } from 'node:fs'

import type { WorkspaceState } from '@shared/workspace'

import { isFolderPlace } from '../workspace/project-places'
import type { ProjectPlaces } from '../workspace/project-places'
import type { ArtifactRow, ArtifactBook } from './artifact-records'
import { artifactsIn } from './artifact-shelf'

type Owned = Pick<ArtifactRow, 'place' | 'projectPath'>

/** Чья страница: имя и папка проекта здесь и его место на всех компьютерах. */
export type Owner = Pick<ArtifactRow, 'project' | 'projectPath' | 'place'>

/** Папка проекта на этом компьютере и его место - одно на все компьютеры. */
type Spot = { rootPath: string; place: string }

export type ArtifactOwnersSetup = {
  book: ArtifactBook
  places: Pick<ProjectPlaces, 'keyOf'>
  projects: () => Pick<WorkspaceState, 'projects' | 'recentProjects'>
  exists?: (path: string) => boolean
}

/**
 * Чья страница (ADR 0282): у артефакта один проект, и полка показывает только его. На компьютере, где
 * её сделали, проект узнаётся по пути папки, на другом - по месту (workspace/project-places.ts).
 * Место открытых проектов держится в памяти: полка собирается сразу, а git отвечает не мгновенно.
 */
export class ArtifactOwners {
  private open: Spot[] = []
  private turn = 0

  constructor(private readonly setup: ArtifactOwnersSetup) {}

  /** Чья будет новая страница. Ничьих не бывает: проект обязан назвать тот, кто её сохраняет. */
  async ownerOf(project: { name: string; path: string } | null): Promise<Owner> {
    if (!project) throw new Error('У новой страницы должен быть проект')
    const { place } = await this.spotOf(project.path)

    return { project: project.name, projectPath: project.path, place }
  }

  /** Открытые проекты поменялись или приехали чужие записи; true - полки могли стать другими. */
  async refresh(): Promise<boolean> {
    const turn = ++this.turn
    const open = await Promise.all(
      this.setup.projects().projects.map(({ rootPath }) => this.spotOf(rootPath)),
    )
    // Пока git отвечал, проекты поменялись ещё раз: верен ответ на последний вопрос.
    if (turn !== this.turn) return false
    const isChanged = JSON.stringify(open) !== JSON.stringify(this.open)
    this.open = open
    this.settle()

    return isChanged
  }

  /** Открытые проекты, на чьей полке стоит страница: у клонов одного репозитория она общая. */
  openPathsOf(row: Owned): string[] {
    return this.open.filter((spot) => this.owns(row, spot)).map((spot) => spot.rootPath)
  }

  /** Папка проекта страницы без вопросов к git: среди открытых, иначе та, где её сделали. */
  knownPathOf(row: Owned): string | null {
    return this.openPathsOf(row)[0] ?? row.projectPath
  }

  /** Папка проекта страницы, которую можно открыть; null - на этом компьютере проекта нет. */
  async pathOf(row: Owned): Promise<string | null> {
    const known = this.knownPathOf(row)
    if (known && this.exists(known)) return known

    for (const { rootPath } of this.setup.projects().recentProjects)
      if (this.owns(row, await this.spotOf(rootPath))) return rootPath

    return null
  }

  /** Страницы проекта, открыт он или нет. */
  async ofProject(rootPath: string): Promise<ReadonlySet<string>> {
    const spot = await this.spotOf(rootPath)

    return new Set(
      artifactsIn(this.setup.book).flatMap((row) => (this.owns(row, spot) ? [row.id] : [])),
    )
  }

  private async spotOf(rootPath: string): Promise<Spot> {
    return { rootPath, place: await this.setup.places.keyOf(rootPath) }
  }

  private owns({ place, projectPath }: Owned, spot: Spot): boolean {
    if (projectPath === spot.rootPath) return true
    if (place !== spot.place) return false

    // Одинаковое имя папки - ещё не тот же проект: папка страницы на месте, значит, это соседняя.
    return !(isFolderPlace(place) && projectPath !== null && this.exists(projectPath))
  }

  /**
   * Место - страницам, у которых его ещё нет (сделаны до ADR 0282) или оно было по имени папки, а у
   * проекта появился origin. Обратно место не меняется: два компьютера с разными проектами по одному
   * пути иначе переписывали бы его друг за другом без конца.
   */
  private settle() {
    const { book } = this.setup
    const changes = artifactsIn(book).map((row) => {
      const spot = this.open.find((one) => one.rootPath === row.projectPath)
      const isBetter =
        spot &&
        spot.place !== row.place &&
        (row.place === '' || (isFolderPlace(row.place) && !isFolderPlace(spot.place)))

      return isBetter && book.write(row.id, { place: spot.place }, true)
    })
    if (changes.some(Boolean)) book.commit()
  }

  private exists(path: string): boolean {
    return (this.setup.exists ?? existsSync)(path)
  }
}
