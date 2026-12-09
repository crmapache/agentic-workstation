import type { SortedAliases } from '@shared/connector-aliases'
import type { ConnectorAvailability } from '@shared/connector-availability'
import { projectsIn, isAvailableIn } from '@shared/connector-availability'
import type {
  Connector,
  ToolAccess,
  ConnectorKind,
  ConnectorTool,
  ConnectorsState,
  ImportCandidate,
  ConnectorFailure,
  BrowserProfileView,
  AddConnectorRequest,
} from '@shared/connectors'
import type { ProjectRef, WorkspaceState } from '@shared/workspace'

import type { AddKind } from '../connectors.types'
import { baseName } from '../../../lib/path.utils'
import {
  APP_KINDS,
  ACCESS_ORDER,
  ONE_PER_IDE_KINDS,
  TOOL_DESCRIPTION_MAX,
} from './ConnectorsView.constants'
import type { FormKind, AliasProblem, AddFormFields, ProfileChoice } from './ConnectorsView.types'

/**
 * Приложения каталога нового: всё из APP_KINDS, кроме коннекторов «один на IDE», которые уже
 * добавлены, - их плитка стоит среди подключённых.
 */
export const catalogAppKinds = (connectors: readonly Pick<Connector, 'kind'>[]): AddKind[] =>
  APP_KINDS.filter(
    (kind) =>
      !ONE_PER_IDE_KINDS.includes(kind) || !connectors.some((connector) => connector.kind === kind),
  )

/** Инструменты по ступеням доступа, пустые группы не показываются. */
export const toolGroups = (
  tools: readonly ConnectorTool[],
): { access: ToolAccess; tools: ConnectorTool[] }[] =>
  ACCESS_ORDER.map((access) => ({
    access,
    tools: tools.filter((tool) => tool.access === access),
  })).filter((group) => group.tools.length > 0)

/** Первое предложение описания, не длиннее строки-двух: полное описание - для модели. */
export const shortDescription = (text: string): string => {
  const firstLine = text.trim().split('\n')[0] ?? ''
  const sentence = /^.*?[.!?](\s|$)/.exec(firstLine)?.[0].trim() ?? firstLine

  return sentence.length > TOOL_DESCRIPTION_MAX
    ? `${sentence.slice(0, TOOL_DESCRIPTION_MAX - 1).trimEnd()}…`
    : sentence
}

/** Просьба главному процессу из полей формы: каждому типу - только его поля. */
export const addRequest = (kind: FormKind, fields: AddFormFields): AddConnectorRequest => {
  const newType = { name: fields.name, multiple: fields.multiple, label: fields.label }

  if (kind === 'slack') {
    return {
      kind,
      label: fields.label,
      clientId: fields.clientId,
      clientSecret: fields.clientSecret,
    }
  }

  if (kind === 'todoist') return { kind, label: fields.label, token: fields.token }

  // Браузер для ИИ один на IDE: подпись и имя сервера ставит главный процесс.
  if (kind === 'browser' || kind === 'computer' || kind === 'walkthrough') return { kind }

  if (kind === 'playwright') {
    const { label, profile, profileDir, headless, version } = fields

    return { kind, label, profile, profileDir, headless, version }
  }

  if (kind === 'mcp') {
    return { kind, ...newType, url: fields.url, auth: fields.auth, token: fields.token }
  }

  if (kind === 'command') {
    return { kind, ...newType, commandLine: fields.commandLine, envLine: fields.envLine }
  }

  return { kind, label: fields.label }
}

/**
 * Где коннектор виден - ключ подписи, число и имя. Один проект - по имени («Only in
 * web-tanks»): так плитка говорит больше, чем «в одном проекте».
 */
export const availabilitySummary = (
  availability: ConnectorAvailability,
  projects: readonly ProjectRef[],
): { key: 'all' | 'only' | 'onlyOne' | 'none'; count: number; name: string } => {
  if (availability.mode === 'all') return { key: 'all', count: 0, name: '' }

  const [single] = availability.projects

  if (availability.projects.length === 1 && single !== undefined) {
    const known = projects.find((project) => project.rootPath === single)

    return { key: 'onlyOne', count: 1, name: known?.name ?? baseName(single) }
  }

  return availability.projects.length
    ? { key: 'only', count: availability.projects.length, name: '' }
    : { key: 'none', count: 0, name: '' }
}

/** Вход этого коннектора будет в браузере: кнопка «добавить и войти», а не просто «добавить». */
export const signsInWithBrowser = (kind: ConnectorKind, fields: AddFormFields): boolean => {
  if (
    ['command', 'playwright', 'todoist', 'http', 'browser', 'computer', 'walkthrough'].includes(
      kind,
    )
  )
    return false

  return kind !== 'mcp' || fields.auth === 'oauth'
}

/** Где сервер был настроен - ключ подписи и имя проекта (последняя часть пути). */
export const importScope = (
  candidate: ImportCandidate,
): { key: ImportCandidate['scope']; project: string } => ({
  key: candidate.scope,
  project: candidate.projectPath ? baseName(candidate.projectPath) : '',
})

/** Имя сервера в IDE другое: правила и хуки на mcp__<имя>__* с ним не совпадут. */
export const isRenamed = (candidate: ImportCandidate): boolean =>
  !candidate.blocked && candidate.serverName !== candidate.name

/** Проекты для выбора коннекторов: открытые, потом недавние, без повторов. */
export const knownProjects = (workspace: WorkspaceState | undefined): ProjectRef[] => {
  const all = [...(workspace?.projects ?? []), ...(workspace?.recentProjects ?? [])]

  return all.filter(
    (project, index) => all.findIndex((other) => other.rootPath === project.rootPath) === index,
  )
}

/** Хост адреса, куда ходит коннектор: его человек должен узнать с одного взгляда. */
export const hostOf = (url: string): string => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/**
 * Папки из списков «только в отмеченных» и из инструкций по проектам, которых нет среди
 * открытых и недавних проектов: переименованные, перенесённые, давно не открытые. Их видно в
 * выборе по проектам, иначе подпись «только в N» считала бы проекты, которых человек не видит,
 * а инструкции папки, которой больше нет, лежали бы невидимо.
 */
export const forgottenProjects = (
  connectors: readonly Pick<Connector, 'availability' | 'inProjects'>[],
  known: readonly Pick<ProjectRef, 'rootPath'>[],
): string[] => {
  const knownPaths = new Set(known.map((project) => project.rootPath))
  const paths = connectors.flatMap((connector) => [
    ...projectsIn(connector.availability),
    ...Object.keys(connector.inProjects),
  ])

  return [...new Set(paths)].filter((path) => !knownPaths.has(path))
}

/**
 * Проекты для инструкций коннектора: известные, где он виден, и с какого начать - с открытого,
 * если коннектор виден в нём, иначе с первого. Нигде не виден - null, раздела нет.
 */
export const instructionProjects = (
  projects: readonly ProjectRef[],
  availability: ConnectorAvailability,
  activePath: string | undefined,
): { projects: ProjectRef[]; initial: string } | null => {
  const visible = projects.filter((project) => isAvailableIn(availability, project.rootPath))
  const initial = visible.find((project) => project.rootPath === activePath) ?? visible[0]

  return initial ? { projects: visible, initial: initial.rootPath } : null
}

/**
 * Профили Chrome для выбора в проекте: все профили браузера человека (так их видно в Chrome) и
 * подключённые копии, которых среди них нет (своё имя, нет доступа к диску); без повторов.
 * У каждого - на связи ли он, а если нет - стоит ли в нём расширение. Выбранный, которого
 * нигде нет, остаётся в списке.
 */
export const profileChoices = (
  profiles: readonly Pick<BrowserProfileView, 'name' | 'chromeProfile'>[],
  chromeProfiles: readonly { name: string; hasExtension: boolean }[],
  chosen: string | null,
): ProfileChoice[] => {
  const same = (one: string, other: string | null) => other?.toLowerCase() === one.toLowerCase()
  const isConnected = (name: string) =>
    profiles.some((profile) => same(name, profile.name) || same(name, profile.chromeProfile))
  const names = [
    ...chromeProfiles.map((profile) => profile.name),
    ...profiles.map((profile) => profile.chromeProfile ?? profile.name),
    ...(chosen ? [chosen] : []),
  ].filter((name, index, all) => all.findIndex((other) => same(name, other)) === index)

  return names.map((name): ProfileChoice => {
    if (isConnected(name)) return { name, state: 'connected' }

    const installed = chromeProfiles.find((profile) => same(name, profile.name))

    return { name, state: installed && !installed.hasExtension ? 'missing' : 'offline' }
  })
}

/**
 * Имя коннектора и вторая строка к нему: сначала имя (Gmail, Playwright), под ним подпись
 * подключения (Main, 1), совпадающая с именем не повторяется. Имя встроенного - имя типа на
 * языке окна (kindName), своего - имя его типа (ADR 0034).
 */
export const connectorNames = (
  connector: Pick<Connector, 'name' | 'label'>,
  kindName: string,
): { title: string; second: string } => {
  const title = connector.name ?? kindName

  return {
    title,
    second: connector.label.toLowerCase() === title.toLowerCase() ? '' : connector.label,
  }
}

/**
 * Плитки вида: встроенный Extensions - только когда расширения дали ИИ инструменты (ADR 0091).
 * Пустой он ничего не умеет, а «Connected» без инструментов читается как непонятное расширение.
 * Сам коннектор остаётся у шлюза: первый инструмент расширения покажет плитку без перезапусков.
 */
export const shownConnectors = <T extends Pick<Connector, 'kind' | 'tools'>>(
  connectors: readonly T[],
): T[] =>
  connectors.filter((connector) => connector.kind !== 'extensions' || connector.tools.length > 0)

/** Сколько подключений у своего типа. */
export const connectionsOf = (state: Pick<ConnectorsState, 'connectors'>, typeId: string): number =>
  state.connectors.filter((connector) => connector.typeId === typeId).length

/** Имя одной строкой - для вопроса «удалить?»: Playwright · 1, Gmail · Main, Chatkepr. */
export const connectorTitle = (
  connector: Pick<Connector, 'name' | 'label'>,
  kindName: string,
): string => {
  const { title, second } = connectorNames(connector, kindName)

  return [title, second].filter(Boolean).join(' · ')
}

/**
 * Чей коннектор или куда он ходит - для второй строки плитки после подписи: почта или
 * рабочее пространство, хост адреса, команда. Сервис сюда не идёт - он в заголовке.
 */
export const connectorDetail = (
  connector: Pick<Connector, 'account' | 'url' | 'command'>,
): string =>
  connector.account ?? (connector.url ? hostOf(connector.url) : null) ?? connector.command ?? ''

/** Сбой клиента Google: его чинят в карточке клиента Google, а не входом коннектора. */
export const isGoogleAppFailure = (failure: ConnectorFailure | null): boolean =>
  failure === 'google-app-missing' || failure === 'google-app-rejected'

/** Что у коннектора есть из сведений - по порядку для листа. */
export const connectorFacts = (
  connector: Connector,
): { key: 'account' | 'service' | 'address' | 'command'; value: string }[] =>
  (
    [
      { key: 'account', value: connector.account },
      { key: 'service', value: connector.service },
      { key: 'address', value: connector.url },
      { key: 'command', value: connector.command },
    ] as const
  ).flatMap(({ key, value }) => (value ? [{ key, value }] : []))

/** Выбор переноса по умолчанию: всё, что можно взять, кроме серверов .mcp.json. */
export const defaultImportChoice = (candidates: readonly ImportCandidate[]): Set<string> =>
  new Set(
    candidates.filter((item) => !item.blocked && item.scope !== 'project').map((item) => item.key),
  )

/**
 * Что из набранных алиасов не запишется (ADR 0152) - первая беда для подписи под полем: имя уже у
 * другого коннектора (с ним самим, чтобы назвать его), длинное, сверх потолка. Всё годно - null.
 */
export const aliasProblem = (
  sorted: SortedAliases,
  connectors: readonly Connector[],
): AliasProblem | null => {
  const [taken] = sorted.taken
  const owner = taken && connectors.find((connector) => connector.id === taken.owner)

  if (taken && owner) return { key: 'taken', alias: taken.alias, owner }

  const [long] = sorted.tooLong

  if (long) return { key: 'tooLong', alias: long, owner: null }

  return sorted.tooMany ? { key: 'tooMany', alias: '', owner: null } : null
}
