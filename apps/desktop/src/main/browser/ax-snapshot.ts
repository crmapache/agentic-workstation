/**
 * Снимок страницы для модели (ADR 0040): дерево доступности Chrome
 * (`Accessibility.getFullAXTree`) текстом, как у Playwright MCP, - роль, имя, состояние и
 * короткая ссылка на элемент `[ref=e12]`. По ссылке инструменты кликают и печатают: она
 * указывает на узел DOM (backendDOMNodeId), а номер ей даёт книга ссылок вкладки (ref-book.ts).
 * Дерево доступности у каждого фрейма своё: содержимое iframe встаёт под его строкой
 * `- iframe "…" [frame=f2]`, а ссылки его элементов несут фрейм - `f2e7`. Кроме текста снимок
 * отдаёт свои строки по отдельности: по ним считается разница двух снимков (snapshot-diff.ts).
 * Чистая функция - держит тест.
 */

export type AxValue = { type?: string; value?: unknown }

export type AxNode = {
  nodeId: string
  ignored?: boolean
  role?: AxValue
  name?: AxValue
  value?: AxValue
  properties?: { name: string; value: AxValue }[]
  parentId?: string
  childIds?: string[]
  backendDOMNodeId?: number
}

/**
 * Фрейм без содержимого в снимке: unreadable - Chrome его не отдал (ушёл, закрыт для расширений,
 * не ответил), снимок помечает его строку; skipped - снимок его не читал (предел фреймов), строка
 * как есть.
 */
export type FrameGap = 'unreadable' | 'skipped'

/**
 * Дерево доступности одного документа. frames - деревья его iframe по backendDOMNodeId
 * элемента iframe, или почему дерева нет (FrameGap); записи нет - ещё не читали.
 */
export type AxTree = {
  /** f1, f2… - приставка ссылок фрейма; у главного - пусто. */
  id: string
  nodes: readonly AxNode[]
  frames: Map<number, AxTree | FrameGap>
}

/** Кто даёт узлу ссылку: книга ссылок вкладки. frame - id фрейма, у главного - пусто. */
export type RefSource = { refOf: (frame: string, node: number) => string }

/**
 * Строка снимка. key - кто это в любом снимке того же документа: ссылка элемента, у текста - его
 * узел; parent - key строки, под которой она стоит, у верхнего уровня - null. line - без отступа.
 */
export type SnapshotEntry = {
  key: string
  parent: string | null
  depth: number
  line: string
  ref: string | null
  /** iframe, чей документ в этот снимок не попал: что внутри, неизвестно, а не «пусто». */
  isUnread?: boolean
}

/** iframe, который встал в снимок, а его дерево ещё не прочитано: tree - где стоит элемент. */
export type PendingFrame = { tree: AxTree; owner: number }

export type AxSnapshot = {
  text: string
  entries: SnapshotEntry[]
  truncated: boolean
  /**
   * Фреймы, которые попали в снимок без содержимого, по порядку: их стоит прочесть и собрать
   * снимок заново. Не попавшие в предел объёма сюда не идут - читать их незачем.
   */
  pending: PendingFrame[]
}

/** Обёртки без смысла: их дети встают на их место. */
const WRAPPERS = new Set(['generic', 'none', 'presentation', 'Section', 'group', 'LayoutTable'])

/** Не печатаются вовсе: куски текста внутри строки и переносы. */
const SKIPPED = new Set(['InlineTextBox', 'LineBreak'])

const TEXT = 'StaticText'

/** Роли элемента iframe в дереве Chrome: в снимке он - `iframe`, под ним - его документ. */
const FRAME_ROLES = new Set(['Iframe', 'IframePresentational'])

/** У этих ролей значение - то, что набрано: его модель должна видеть. */
const VALUE_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton', 'slider'])

/** Состояния, которые показываются в квадратных скобках. */
const FLAGS = ['disabled', 'required', 'focused', 'selected', 'modal'] as const

const NAME_MAX = 160
const VALUE_MAX = 200
const URL_MAX = 120
/** Текст детей короче - встаёт в строку родителя: `- paragraph: текст`. */
const INLINE_MAX = 200

export const SNAPSHOT_MAX_CHARS = 40_000

/**
 * Глубже отступ не растёт - узлы ниже не печатаются, снимок помечается обрезанным. Обход
 * рекурсивный, а дерево страницы может быть вложено на тысячи уровней (сгенерированная
 * разметка): без предела стек кончился бы раньше, чем текст.
 */
export const SNAPSHOT_MAX_DEPTH = 60

const clip = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text

const stringOf = (value: AxValue | undefined): string =>
  typeof value?.value === 'string' || typeof value?.value === 'number'
    ? String(value.value).replace(/\s+/g, ' ').trim()
    : ''

const propertyOf = (node: AxNode, name: string): unknown =>
  node.properties?.find((property) => property.name === name)?.value.value

/** Состояния узла: [checked], [expanded], [level=2]… */
const attributesOf = (node: AxNode, role: string): string[] => {
  const attributes: string[] = []
  const checked = propertyOf(node, 'checked')
  const pressed = propertyOf(node, 'pressed')
  const expanded = propertyOf(node, 'expanded')
  const level = propertyOf(node, 'level')
  const url = propertyOf(node, 'url')

  if (checked === 'true' || checked === true) attributes.push('checked')

  if (checked === 'mixed') attributes.push('checked=mixed')

  if (pressed === 'true' || pressed === true) attributes.push('pressed')

  if (expanded === true) attributes.push('expanded')

  if (expanded === false) attributes.push('collapsed')

  if (typeof level === 'number' && role === 'heading') attributes.push(`level=${level}`)

  for (const flag of FLAGS) if (propertyOf(node, flag) === true) attributes.push(flag)

  if (typeof url === 'string' && role === 'link' && url)
    attributes.push(`url=${clip(url, URL_MAX)}`)

  return attributes
}

/** Общее на весь снимок: строки, ссылки, объём - один предел на все фреймы. */
type Output = {
  refs: RefSource
  entries: SnapshotEntry[]
  keys: Set<string>
  pending: PendingFrame[]
  chars: number
  truncated: boolean
  maxChars: number
  /** Текст поля, где лежит секрет хранилища, - на •••, остальной как есть (secret-fields.ts). */
  hide: (text: string) => string
}

/** Обход одного документа. */
type Walk = {
  tree: AxTree
  byId: Map<string, AxNode>
  /** Уже разобранные узлы: битое дерево с циклом не уводит обход по кругу. */
  visited: Set<string>
}

const walkOf = (tree: AxTree): Walk => ({
  tree,
  byId: new Map(tree.nodes.map((node) => [node.nodeId, node])),
  visited: new Set(),
})

/** Корень документа - узел без родителя в этом дереве. */
const rootOf = (walk: Walk): AxNode | undefined =>
  walk.tree.nodes.find((node) => !node.parentId || !walk.byId.has(node.parentId))

/**
 * Узлы, которые показываются вместо детей узла: сам ребёнок или дети пустой обёртки - по
 * порядку. Без рекурсии: цепочка из тысяч вложенных обёрток не должна съесть стек.
 */
const visibleChildren = (walk: Walk, node: AxNode): AxNode[] => {
  const shown: AxNode[] = []
  const stack = [...(node.childIds ?? [])].reverse()

  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    const child = walk.byId.get(id)

    if (!child || walk.visited.has(child.nodeId)) continue

    walk.visited.add(child.nodeId)

    const role = stringOf(child.role)

    if (SKIPPED.has(role)) continue

    if (child.ignored || (WRAPPERS.has(role) && !stringOf(child.name))) {
      stack.push(...[...(child.childIds ?? [])].reverse())
      continue
    }

    shown.push(child)
  }

  return shown
}

/** Подряд идущий текст: node - его первый узел, по нему строка узнаётся в следующем снимке. */
type TextRun = { text: string; node: number | undefined }

const isText = (run: AxNode | TextRun): run is TextRun => 'text' in run

/** Подряд идущий текст - одной строкой; текст, повторяющий имя родителя, - не нужен. */
const textRuns = (children: AxNode[], parentName: string): (AxNode | TextRun)[] => {
  const runs: (AxNode | TextRun)[] = []

  for (const child of children) {
    if (stringOf(child.role) !== TEXT) {
      runs.push(child)
      continue
    }

    const text = stringOf(child.name)
    const last = runs.at(-1)

    if (!text) continue

    if (last && isText(last)) last.text = `${last.text} ${text}`
    else runs.push({ text, node: child.backendDOMNodeId })
  }

  return runs.filter((run) => !isText(run) || run.text !== parentName)
}

const INDENT = '  '

/** Где печатается строка: под какой строкой (key) и на какой глубине. */
type Place = { parent: string | null; depth: number }

/** Строка снимка; не влезла в предел - снимок обрезан, ответ null. Иначе - её key. */
const push = (
  out: Output,
  { parent, depth }: Place,
  line: string,
  { ref, key, isUnread }: Pick<SnapshotEntry, 'ref' | 'key' | 'isUnread'>,
): string | null => {
  const size = INDENT.length * depth + line.length + 1

  if (out.chars + size > out.maxChars) {
    out.truncated = true

    return null
  }

  // Два узла с одним key - битое дерево; разница снимков опирается на то, что он один.
  const own = out.keys.has(key) ? `${key}#${out.entries.length}` : key

  out.keys.add(own)
  out.entries.push({ key: own, parent, depth, line, ref, ...(isUnread ? { isUnread } : {}) })
  out.chars += size

  return own
}

/** key строки без ссылки: её узел, а нет его - место среди строк. */
const plainKey = (out: Output, walk: Walk, node: number | undefined): string =>
  node === undefined ? `#${out.entries.length}` : `${walk.tree.id}t${node}`

const pushText = (out: Output, walk: Walk, place: Place, run: TextRun): boolean =>
  push(out, place, `- text: ${clip(out.hide(run.text), VALUE_MAX * 2)}`, {
    ref: null,
    key: plainKey(out, walk, run.node),
  }) !== null

/** Имя документа фрейма - его заголовок: iframe без title подписывается им. */
const titleOf = (tree: AxTree): string => {
  const walk = walkOf(tree)

  return stringOf(rootOf(walk)?.name)
}

const printNode = (out: Output, walk: Walk, node: AxNode, place: Place): void => {
  if (out.truncated) return

  if (place.depth > SNAPSHOT_MAX_DEPTH) {
    out.truncated = true

    return
  }

  const backend = node.backendDOMNodeId
  const isFrame = FRAME_ROLES.has(stringOf(node.role))
  // undefined - фрейм ещё не читали, строка - почему его дерева нет.
  const read = isFrame && backend !== undefined ? walk.tree.frames.get(backend) : null
  const frame = typeof read === 'object' ? read : null
  const role = isFrame ? 'iframe' : stringOf(node.role) || 'generic'
  const name = stringOf(node.name) || (frame ? titleOf(frame) : '')
  const runs = textRuns(visibleChildren(walk, node), name)
  const ref = backend === undefined ? null : out.refs.refOf(walk.tree.id, backend)
  let line = `- ${role}`

  if (name) line += ` "${clip(name, NAME_MAX)}"`

  for (const attribute of attributesOf(node, role)) line += ` [${attribute}]`

  if (ref) line += ` [ref=${ref}]`

  if (frame) line += ` [frame=${frame.id}]`

  if (read === 'unreadable') line += ' [unreadable]'

  const value = VALUE_ROLES.has(role) ? out.hide(stringOf(node.value)) : ''
  const [only] = runs
  const own = { ref, key: ref ?? plainKey(out, walk, undefined), isUnread: isFrame && !frame }

  if (value) {
    line += `: "${clip(value, VALUE_MAX)}"`
  } else if (
    !isFrame &&
    runs.length === 1 &&
    only &&
    isText(only) &&
    only.text.length <= INLINE_MAX
  ) {
    push(out, place, `${line}: ${out.hide(only.text)}`, own)

    return
  }

  const key = push(out, place, line, own)

  if (key === null) return

  const inside = { parent: key, depth: place.depth + 1 }

  if (isFrame && read === undefined && backend !== undefined) {
    out.pending.push({ tree: walk.tree, owner: backend })
  }

  for (const run of runs) {
    if (out.truncated) return

    if (isText(run)) {
      if (!pushText(out, walk, inside, run)) return
    } else {
      printNode(out, walk, run, inside)
    }
  }

  if (frame) printDocument(out, walkOf(frame), inside)
}

/**
 * Документ - его содержимое на своём месте (place). Корень (документ) не печатается: у страницы его
 * имя - заголовок, он и так в шапке ответа, у фрейма - имя строки iframe.
 */
const printDocument = (out: Output, walk: Walk, place: Place): void => {
  const root = rootOf(walk)

  if (!root) return

  walk.visited.add(root.nodeId)

  for (const run of textRuns(visibleChildren(walk, root), stringOf(root.name))) {
    if (out.truncated) return

    if (isText(run)) pushText(out, walk, place, run)
    else printNode(out, walk, run, place)
  }
}

/** Строка снимка с отступом - как её видит модель. */
export const entryText = ({ depth, line }: SnapshotEntry): string => INDENT.repeat(depth) + line

/**
 * Дерево доступности - текстом, с прочитанными фреймами на местах их iframe. Длиннее предела
 * (один на все фреймы) - обрезается с пометкой.
 */
export const formatAxSnapshot = (
  tree: AxTree,
  refs: RefSource,
  maxChars = SNAPSHOT_MAX_CHARS,
  hide: Output['hide'] = (text) => text,
): AxSnapshot => {
  const out: Output = {
    refs,
    entries: [],
    keys: new Set(),
    pending: [],
    chars: 0,
    truncated: false,
    maxChars,
    hide,
  }

  printDocument(out, walkOf(tree), { parent: null, depth: 0 })

  return {
    text: out.entries.map(entryText).join('\n'),
    entries: out.entries,
    truncated: out.truncated,
    pending: out.pending,
  }
}
