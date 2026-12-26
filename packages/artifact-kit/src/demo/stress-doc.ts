import { BLOCKS, isBlockType } from '../schema/registry.ts'
import type { BlockType } from '../schema/registry.ts'
import { group, example, section } from './make.ts'
import type { Loose } from './make.ts'

/**
 * Самое тесное, что бывает на странице: каждый блок в половине ряда, в паре и во вкладке, русские
 * слова подлиннее, схемы и таблицы на пределе схемы. По ней ширины меряет scripts/check-widths.mjs.
 */
const node = (name: string, text: string, icon = 'bell') => ({ name, text, icon })
const CRAMPED: Loose = {
  type: 'diagram',
  title: 'Путь сообщения сейчас',
  path: [
    node('Сторож', 'каждые 5 минут читает Teams, почту, календарь и доску', 'eye'),
    node('Сортировщик', 'решает: шум, в базу, банк, нужно тебе', 'funnel'),
    node('Разборщик', 'копает причину, ведёт кейс, пишет готовый ответ', 'brain'),
  ],
  lanes: [
    {
      name: 'Тебе',
      tone: 'warn',
      icon: 'bell',
      nodes: [
        node('Проверяющие', 'один для коллеги, двое для банка', 'shield-check'),
        node('Уведомление', 'весь текст и кнопка «Отправить»'),
        node('Отправка', 'по нажатию, если в чате нет нового', 'send'),
      ],
    },
    {
      name: 'На доску',
      tone: 'info',
      icon: 'layout-grid',
      nodes: [
        node('Входящие', 'новое, решить тебе, ждём ответа', 'inbox'),
        node('Кейсы банка', 'одна карточка на проблему', 'briefcase'),
        node('Дела по дням', 'недельный поток', 'calendar'),
      ],
    },
    {
      name: 'В базу',
      tone: 'good',
      icon: 'library',
      nodes: [
        node('Библиотекарь', 'в 12:00 и 16:30', 'library'),
        node('Перепроверка', 'ищет ошибки сортировщика', 'search'),
      ],
    },
  ],
}
const LONG_PATH: Loose = {
  type: 'diagram',
  title: 'Шесть шагов подряд',
  path: ['Заявка', 'Проверка', 'Согласование', 'Производство', 'Доставка', 'Сопровождение'].map(
    (name) => node(name, 'что происходит на этом шаге', 'package'),
  ),
}
const WIDE_LANES: Loose = {
  type: 'diagram',
  title: 'Две дорожки по четыре',
  path: [node('Запрос', 'приходит из чата'), node('Маршрут', 'решает, кому он')],
  lanes: ['Быстрая дорожка', 'Медленная дорожка'].map((name, i) => ({
    name,
    tone: i ? 'info' : 'good',
    nodes: ['Приём', 'Обработка', 'Согласование', 'Публикация'].map((step) => ({ name: step })),
  })),
}
const TABLE: Loose = {
  type: 'table',
  title: 'Кто что делает',
  head: ['Часть', 'Что делает', 'Когда', 'Запусков за 3 дня', 'Ошибок', 'Ответственный'],
  rows: ['Сторож', 'Сортировщик', 'Разборщик', 'Библиотекарь'].map((name) => [
    name,
    'Обычная программа без ИИ. Забирает новое и помнит, где остановилась',
    'Каждые 5 минут',
    'постоянно',
    12,
    'Александра Константинопольская',
  ]),
}

/** Две точки на весь ряд: полоса под курсор у каждой - шириной с рисунок. */
const TWO_POINTS: Loose[] = ['lines', 'areas'].map((type) => ({
  type,
  title: 'Было и стало',
  cats: ['Ноябрь', 'Декабрь'],
  series: [{ name: 'Обращения', values: [120, 340] }],
}))

const LAYOUT: readonly BlockType[] = ['section', 'group', 'pair', 'tabs', 'stats', 'notes']
export const INNER = Object.keys(BLOCKS)
  .filter(isBlockType)
  .filter((type) => !LAYOUT.includes(type) && BLOCKS[type].place !== 'top')
/** Файлы примеров - выдуманные пути: на их место встают файлы витрины. */
const FILES: Record<string, string> = {
  png: 'after.svg',
  jpg: 'lake.svg',
  mp4: 'demo.mp4',
  m4a: 'note.m4a',
  pdf: 'note.json',
}
export const shown = (type: BlockType): Loose =>
  JSON.parse(
    JSON.stringify(example(type)).replace(
      /\/path\/to\/\w+\.(\w+)/g,
      (path, kind: string) => `demo:${FILES[kind] ?? path}`,
    ),
  ) as Loose
export const pairsOf = (types: readonly BlockType[]) =>
  Array.from({ length: Math.ceil(types.length / 2) }, (_, i) => types.slice(i * 2, i * 2 + 2))

export const stressDoc = {
  title: 'Самостоятельность и взаимоответственность',
  lead: 'Страница, на которой тесно: всё, что агент может поставить рядом, стоит рядом.',
  kind: 'report',
  lang: 'ru',
  blocks: [
    section('Схема на три дорожки', 'full', CRAMPED, TABLE),
    section('Та же схема в широкой', 'main', CRAMPED),
    section('И в узкой', 'side', CRAMPED),
    section('Длинный путь', 'full', LONG_PATH, WIDE_LANES),
    ...TWO_POINTS.map((block) => section('Две точки', 'full', block)),
    section('Половина', 'half', LONG_PATH),
    section('Половина с таблицей', 'half', TABLE),
    {
      type: 'stats',
      items: Array.from({ length: 5 }, (_, i) => ({
        label: 'Продолжительность согласования',
        value: 1284 * (i + 1),
        unit: ' мин',
        note: 'на 12% больше прошлой недели',
        tone: 'good',
        dir: 'up',
      })),
    },
    group('По два в ряд', 'Каждый блок в паре - уже, чем он привык.'),
    ...pairsOf(INNER).map((types) =>
      section(types.join(' и '), 'full', {
        type: 'pair',
        blocks: types.map(shown),
      }),
    ),
    group('В узкой плитке', 'Каждый блок в плитке 5 из 12.'),
    ...pairsOf(INNER).flatMap(([left, right]) =>
      left && right
        ? [section(right, 'main', shown(right)), section(left, 'side', shown(left))]
        : [],
    ),
  ],
}
