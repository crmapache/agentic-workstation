import { resolve } from 'node:path'

import prettier from 'eslint-config-prettier'
import boundaries from 'eslint-plugin-boundaries'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import { defineConfig } from 'eslint/config'

import js from '@eslint/js'

const RENDERER = 'apps/desktop/src/renderer/src'

const RENDERER_FILES = [`${RENDERER}/**/*.{ts,tsx}`, 'packages/ui/src/**/*.{ts,tsx}']

/**
 * Части приложения, между которыми линтер держит границы. Карта и смысл каждой -
 * в docs/architecture.md, правило «кто кого может импортировать» - ниже в
 * boundaries/dependencies. Новая папка верхнего уровня в рендерере без записи
 * здесь не попадёт ни в одну часть, и импорт из неё упадёт.
 */
const ELEMENTS = [
  { type: 'ui', pattern: 'packages/ui/src/**', partialMatch: false },
  { type: 'shared', pattern: 'apps/desktop/src/shared/**', partialMatch: false },
  { type: 'main', pattern: 'apps/desktop/src/main/**', partialMatch: false },
  { type: 'preload', pattern: 'apps/desktop/src/preload/**', partialMatch: false },
  { type: 'app', pattern: `${RENDERER}/app/**`, partialMatch: false },
  { type: 'workbench', pattern: `${RENDERER}/workbench/**`, partialMatch: false },
  {
    type: 'feature',
    pattern: `${RENDERER}/features/*/**`,
    partialMatch: false,
    capture: ['feature'],
  },
  { type: 'state', pattern: `${RENDERER}/state/**`, partialMatch: false },
  { type: 'lib', pattern: `${RENDERER}/lib/**`, partialMatch: false },
  { type: 'locales', pattern: `${RENDERER}/locales/**`, partialMatch: false },
  // Браузер для ИИ (ADR 0040): протокол - общий пакет, расширение Chrome и native host -
  // свои части. Host исполняется бинарником IDE как чистый Node и в главный процесс не ходит.
  {
    type: 'browser-protocol',
    pattern: 'packages/browser-protocol/src/**',
    partialMatch: false,
  },
  {
    type: 'browser-extension',
    pattern: 'apps/browser-extension/src/**',
    partialMatch: false,
  },
  { type: 'native-host', pattern: 'apps/desktop/src/native-host/**', partialMatch: false },
  // Remote Control (ADR 0041): протокол - общий пакет IDE и телефона, релей - свой сервер.
  {
    type: 'remote-protocol',
    pattern: 'packages/remote-protocol/src/**',
    partialMatch: false,
  },
  { type: 'relay', pattern: 'apps/relay/src/**', partialMatch: false },
  // Телефонный клиент Remote Control: своё приложение в браузере телефона. Из общего - только
  // протокол и дизайн-система; IDE он знает лишь по протоколу. Сквозные проверки (e2e/)
  // поднимают настоящий релей и RemoteService главного процесса с подделками сервисов IDE.
  { type: 'phone', pattern: 'apps/phone/src/**', partialMatch: false },
  // Звук голосового звонка в браузере (ADR 0104): микрофон и проигрыватель ответа - общие у окна
  // IDE и телефона. Только Web Audio, ни IDE, ни протокола он не знает.
  { type: 'voice-audio', pattern: 'packages/voice-audio/src/**', partialMatch: false },
  // Живая картинка работы ИИ и её запись (ADR 0310): кадр, файл записи и часы проигрывателя - одни у
  // главного процесса, окна и телефона. Чистый: ни Node, ни React.
  { type: 'live-view', pattern: 'packages/live-view/src/**', partialMatch: false },
  // Чистые правила ленты (ADR 0207): разбор Markdown с заборами и формулами, копирование,
  // формулы KaTeX, пресеты, команды на «/», часы прогона - одни у окна IDE и телефона. Без
  // React: компоненты у каждой стороны свои.
  { type: 'feed-rules', pattern: 'packages/feed-rules/src/**', partialMatch: false },
  // Кит артефактов (ADR 0278): схема и проверка - IDE и облаку, отрисовка и поведение - странице,
  // обложка и палитры - окну. React и Electron не знает.
  { type: 'artifact-kit', pattern: 'packages/artifact-kit/src/**', partialMatch: false },
  { type: 'phone-e2e', pattern: 'apps/phone/e2e/**', partialMatch: false },
  // Сайт продукта (ADR 0068): статическая страница. Из общего - только стили дизайн-системы.
  { type: 'site', pattern: 'apps/site/src/**', partialMatch: false },
  // Облако IDE (ADR 0102): протокол - общий пакет IDE и сервера, сервер - свой.
  { type: 'cloud-protocol', pattern: 'packages/cloud-protocol/src/**', partialMatch: false },
  { type: 'cloud', pattern: 'apps/cloud/src/**', partialMatch: false },
]

/** Тесты: им можно больше, чем коду (сквозная проверка поднимает настоящий релей). */
const FILE_CATEGORIES = [{ category: 'test', pattern: '**/*.test.ts' }]

const allowTo = (...types) => ({ to: { element: { types: { anyOf: types } } } })

const NO_BARREL = {
  group: ['**/index', '**/index.ts', '**/index.tsx'],
  message: 'Без barrel-файлов: импортируй файл компонента напрямую.',
}

const NO_REACT_FC = {
  name: 'react',
  importNames: ['FC', 'FunctionComponent'],
  message: 'Без React.FC: тип props - на параметре функции.',
}

/**
 * Intl запоминает пояс в миг создания: готовый форматтер после перелёта пишет старое время, а новый
 * в постоянной застынет так же (ADR 0293).
 */
const ZONE_SYNTAX = ['NewExpression', 'CallExpression'].map((call) => ({
  selector: `${call}[callee.object.name='Intl'][callee.property.name='DateTimeFormat']:not(:has(Property[key.name='timeZone']))`,
  message:
    'Intl.DateTimeFormat без пояса застывает в том, где его создали: момент - localFormat (shared/local-format.ts), дата без часов - timeZone: UTC, имя пояса - machineTimeZone (ADR 0293).',
}))

/**
 * Разметка интерфейса - окна IDE, дизайн-системы и телефона: стили только в .module.scss, иконки -
 * lucide, подсказка - Tooltip, текст - через i18n, без React.FC.
 */
const INTERFACE_SYNTAX = [
  {
    selector: "JSXAttribute[name.name='style']",
    message:
      'Inline style запрещён: стили в .module.scss. Исключение - по-настоящему динамическое значение (ширина при перетаскивании и т.п.) с eslint-disable и причиной.',
  },
  {
    selector: "JSXOpeningElement[name.name='svg']",
    message: 'Inline <svg> запрещён: иконки из lucide-react.',
  },
  {
    // Только у элементов разметки: у компонентов (Dialog, Card, Toast) title - свой проп.
    selector: "JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name='title']",
    message:
      'Системный title выглядит чужим: подсказка - Tooltip из дизайн-системы (@agentic-workstation/ui/Tooltip).',
  },
  {
    selector: 'JSXText[value=/\\S/]',
    message: 'Текст интерфейса - только через i18n (t(...)), без строк прямо в JSX.',
  },
  {
    selector: "TSQualifiedName[left.name='React'][right.name=/^(FC|FunctionComponent)$/]",
    message: 'Без React.FC: тип props - на параметре функции.',
  },
]

/**
 * ESLint по всему репозиторию одним процессом не кончается: после пары тысяч файлов служба TypeScript на каждый
 * новый перебирает все открытые (ADR 0281). Проще отказать сразу, чем ждать час. Части нарезает `pnpm lint`.
 */
const WHOLE = ['.', 'apps', 'apps/desktop', 'apps/desktop/src']

if (process.argv[1]?.endsWith('eslint.js') || process.argv[1]?.endsWith('eslint')) {
  const targets = process.argv.slice(2).filter((arg) => !arg.startsWith('-'))
  const isWhole = targets.some((target) =>
    WHOLE.some((path) => resolve(target) === resolve(import.meta.dirname, path)),
  )

  if (isWhole || targets.length === 0)
    throw new Error('Не так: `pnpm lint` - затронутые файлы, `pnpm lint --all` - весь репозиторий.')
}

export default defineConfig(
  {
    // bench/ - отдельные стенды со своими зависимостями, вне workspace и вне tsconfig.
    ignores: [
      '**/node_modules/**',
      '**/out/**',
      '**/dist/**',
      '**/coverage/**',
      'bench/**',
      // Собранная страница артефакта (apps/cloud/scripts/build-page.sh).
      'apps/cloud/page/**',
    ],
  },

  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,

  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  {
    rules: {
      // Неиспользуемый аргумент с подчёркиванием - намеренный, а не забытый.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      // Обработчики событий в JSX возвращают промис, и это нормально: ошибки
      // ловит сам обработчик. Остальные «потерянные» промисы - ошибка.
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
    },
  },

  // Конфиги и скрипты на чистом JS: вне tsconfig, типовые правила к ним не применимы.
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
    rules: { '@typescript-eslint/no-misused-promises': 'off' },
  },
  {
    files: ['**/*.cjs'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },

  // Размер файла - главный сигнал, что пора делить. Лимит жёсткий намеренно:
  // в прошлой попытке IDE файлы доросли до 3-7 тысяч строк, и разобрать их потом
  // не получилось. Как делить - .claude/rules/renderer-components.md.
  {
    files: ['**/*.tsx'],
    rules: {
      'max-lines': ['error', { max: 200, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ['**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
    },
  },

  // Границы между частями приложения (см. ELEMENTS выше).
  {
    files: [
      'apps/desktop/src/**/*.{ts,tsx}',
      'packages/ui/src/**/*.{ts,tsx}',
      'packages/browser-protocol/src/**/*.ts',
      'apps/browser-extension/src/**/*.ts',
      'packages/remote-protocol/src/**/*.ts',
      'apps/relay/src/**/*.ts',
      'apps/phone/src/**/*.{ts,tsx}',
      'apps/phone/e2e/**/*.ts',
      'packages/voice-audio/src/**/*.ts',
      'packages/live-view/src/**/*.ts',
      'packages/feed-rules/src/**/*.ts',
      'packages/artifact-kit/src/**/*.ts',
      'apps/site/src/**/*.ts',
      'packages/cloud-protocol/src/**/*.ts',
      'apps/cloud/src/**/*.ts',
    ],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': ELEMENTS,
      'boundaries/files': FILE_CATEGORIES,
      'boundaries/include': [
        'apps/desktop/src/**/*',
        'packages/ui/src/**/*',
        'packages/browser-protocol/src/**/*',
        'apps/browser-extension/src/**/*',
        'packages/remote-protocol/src/**/*',
        'apps/relay/src/**/*',
        'apps/phone/src/**/*',
        'apps/phone/e2e/**/*',
        'packages/voice-audio/src/**/*',
        'packages/live-view/src/**/*',
        'packages/feed-rules/src/**/*',
        'packages/artifact-kit/src/**/*',
        'apps/site/src/**/*',
        'packages/cloud-protocol/src/**/*',
        'apps/cloud/src/**/*',
      ],
      'import/resolver': {
        typescript: {
          noWarnOnMultipleProjects: true,
          project: [
            'apps/desktop/tsconfig.node.json',
            'apps/desktop/tsconfig.web.json',
            'packages/ui/tsconfig.json',
            'packages/browser-protocol/tsconfig.json',
            'apps/browser-extension/tsconfig.app.json',
            'packages/remote-protocol/tsconfig.json',
            'apps/relay/tsconfig.json',
            'apps/phone/tsconfig.app.json',
            'apps/phone/tsconfig.node.json',
            'packages/voice-audio/tsconfig.json',
            'packages/live-view/tsconfig.json',
            'packages/feed-rules/tsconfig.json',
            'packages/artifact-kit/tsconfig.json',
            'apps/site/tsconfig.json',
            'packages/cloud-protocol/tsconfig.json',
            'apps/cloud/tsconfig.json',
          ],
        },
      },
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          message:
            'Граница частей приложения: {{from.element.type}} не может импортировать {{to.element.type}}. Карта - docs/architecture.md.',
          policies: [
            // Внешние пакеты и встроенные модули ограничиваются отдельно (no-restricted-imports).
            { allow: { to: { module: { origin: 'external' } } } },
            { allow: { to: { module: { origin: 'core' } } } },
            // Внутри своей части - всегда можно.
            { allow: { dependency: { relationship: { to: 'internal' } } } },

            { from: { element: { type: 'ui' } }, allow: allowTo('ui') },
            { from: { element: { type: 'locales' } }, allow: allowTo('locales') },
            { from: { element: { type: 'shared' } }, allow: allowTo('shared', 'live-view') },
            {
              from: { element: { type: 'main' } },
              allow: allowTo(
                'main',
                'shared',
                'browser-protocol',
                'remote-protocol',
                'cloud-protocol',
                'artifact-kit',
                'live-view',
              ),
            },
            { from: { element: { type: 'cloud-protocol' } }, allow: allowTo('cloud-protocol') },
            {
              from: { element: { type: 'cloud' } },
              allow: allowTo('cloud', 'cloud-protocol', 'artifact-kit'),
            },
            { from: { element: { type: 'remote-protocol' } }, allow: allowTo('remote-protocol') },
            { from: { element: { type: 'relay' } }, allow: allowTo('relay') },
            // Релей своё содержимое не читает и протокола не знает; тесты сверяют его конверт с
            // протоколом, а сквозная проверка IDE поднимает его настоящим.
            {
              from: { element: { type: 'relay' }, file: { categories: 'test' } },
              allow: allowTo('remote-protocol'),
            },
            {
              from: { element: { type: 'main' }, file: { categories: 'test' } },
              allow: allowTo('relay', 'cloud'),
            },
            // Телефон не видит ни IDE, ни релея: только протокол, дизайн-систему и звук звонка.
            {
              from: { element: { type: 'phone' } },
              allow: allowTo(
                'phone',
                'ui',
                'remote-protocol',
                'voice-audio',
                'feed-rules',
                'live-view',
              ),
            },
            { from: { element: { type: 'voice-audio' } }, allow: allowTo('voice-audio') },
            { from: { element: { type: 'live-view' } }, allow: allowTo('live-view') },
            { from: { element: { type: 'feed-rules' } }, allow: allowTo('feed-rules') },
            { from: { element: { type: 'artifact-kit' } }, allow: allowTo('artifact-kit') },
            // Сквозная проверка телефона: настоящий релей, RemoteService главного процесса с
            // подделками сервисов IDE (их общий контракт - shared) и ядро телефона.
            // Сайт: себя и стили дизайн-системы (токены), к IDE и её частям - ничего.
            { from: { element: { type: 'site' } }, allow: allowTo('site', 'ui') },
            {
              from: { element: { type: 'phone-e2e' } },
              allow: allowTo(
                'phone-e2e',
                'phone',
                'main',
                'shared',
                'relay',
                'remote-protocol',
                'live-view',
              ),
            },
            { from: { element: { type: 'browser-protocol' } }, allow: allowTo('browser-protocol') },
            // Расширение рисует стрелку ИИ тем же силуэтом, что и IDE (AgentPointer): из дизайн-
            // системы берёт только постоянные, React в страницу не идёт.
            {
              from: { element: { type: 'browser-extension' } },
              allow: allowTo('browser-extension', 'browser-protocol', 'ui'),
            },
            {
              from: { element: { type: 'native-host' } },
              allow: allowTo('native-host', 'browser-protocol'),
            },
            { from: { element: { type: 'preload' } }, allow: allowTo('preload', 'shared') },
            // Общие правила ленты (чистые, без React) - и библиотеке окна: прокрутка журналов
            // держится у низа по тому же правилу, что лента панели и телефона.
            { from: { element: { type: 'lib' } }, allow: allowTo('lib', 'shared', 'feed-rules') },
            {
              from: { element: { type: 'state' } },
              allow: allowTo('state', 'lib', 'shared'),
            },
            // Фича видит только себя и общие слои. Соседнюю фичу - никогда: связывает
            // фичи workbench, общие данные лежат в state.
            {
              from: { element: { type: 'feature' } },
              allow: allowTo(
                'state',
                'lib',
                'shared',
                'ui',
                'locales',
                'voice-audio',
                'feed-rules',
                'artifact-kit',
                'live-view',
              ),
            },
            {
              from: { element: { type: 'feature' } },
              allow: {
                to: {
                  element: {
                    type: 'feature',
                    captured: { feature: '{{from.element.captured.feature}}' },
                  },
                },
              },
            },
            {
              from: { element: { type: 'workbench' } },
              allow: allowTo('workbench', 'feature', 'state', 'lib', 'shared', 'ui', 'locales'),
            },
            {
              from: { element: { type: 'app' } },
              allow: allowTo(
                'app',
                'workbench',
                'feature',
                'state',
                'lib',
                'shared',
                'ui',
                'locales',
              ),
            },
          ],
        },
      ],
    },
  },

  // Главный процесс не знает про React и дизайн-систему.
  {
    files: ['apps/desktop/src/main/**/*.ts', 'apps/desktop/src/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react-dom',
                'react/*',
                '@agentic-workstation/ui',
                '@agentic-workstation/ui/*',
              ],
              message: 'Главный процесс и общий контракт не зависят от интерфейса.',
            },
          ],
        },
      ],
    },
  },

  // Время на часах компьютера: форматтер не должен пережить смену пояса.
  {
    files: ['apps/desktop/src/main/**/*.ts', 'apps/desktop/src/shared/**/*.ts'],
    rules: { 'no-restricted-syntax': ['error', ...ZONE_SYNTAX] },
  },

  // Общий контракт импортируют все три процесса - в нём только типы и чистые данные.
  {
    files: ['apps/desktop/src/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'node:*', 'react', 'react/*', '@agentic-workstation/ui/*'],
              message:
                'shared едет во все процессы: только типы и чистые данные, без Electron и Node.',
            },
          ],
        },
      ],
    },
  },

  // Native host исполняет бинарник IDE с ELECTRON_RUN_AS_NODE=1 - это чистый Node, Electron
  // в нём нет. Протокол едет и в расширение: без Node и Electron.
  {
    files: ['apps/desktop/src/native-host/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'electron/*'],
              message: 'Native host - чистый Node (ELECTRON_RUN_AS_NODE=1), Electron в нём нет.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/browser-protocol/src/**/*.ts', 'apps/browser-extension/src/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'electron/*', 'node:*'],
              message: 'Протокол и расширение работают в браузере: без Node и Electron.',
            },
          ],
        },
      ],
    },
  },
  // Правила ленты (ADR 0207) едут в окно и в телефон: без React, Node и Electron - отрисовка у
  // каждой стороны своя, а правила одни. Кит артефактов (ADR 0278) - в окно, на сервер и в браузер
  // гостя: рисует сам, без React.
  {
    files: [
      'packages/feed-rules/src/**/*.ts',
      'packages/artifact-kit/src/**/*.ts',
      'packages/live-view/src/**/*.ts',
    ],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'electron',
                'electron/*',
                'node:*',
                'react',
                'react/*',
                'react-dom',
                'react-dom/*',
              ],
              message:
                'Правила ленты - без React, Node и Electron: рисует каждая сторона сама (ADR 0207).',
            },
          ],
        },
      ],
    },
  },
  // Протокол Remote Control едет и в главный процесс, и в телефон: общий только язык (ES,
  // TextEncoder, DataView). Ни Node, ни DOM, ни Electron.
  {
    files: ['packages/remote-protocol/src/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'electron/*', 'node:*', 'react', 'react/*'],
              message: 'Протокол Remote Control - чистый TypeScript для IDE и телефона.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...['Buffer', 'process', 'window', 'document', 'atob', 'btoa'].map((name) => ({
          name,
          message: 'Протокол Remote Control - чистый TypeScript: без Node и DOM.',
        })),
      ],
    },
  },
  // Релей - Node и ws, к IDE отношения не имеет.
  {
    files: ['apps/relay/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'electron/*', 'react', 'react/*', '@agentic-workstation/ui/*'],
              message: 'Релей - отдельный сервер на Node: без Electron и интерфейса.',
            },
          ],
        },
      ],
    },
  },

  // Облако и его протокол - Node (IDE и сервер), без Electron и интерфейса.
  {
    files: ['apps/cloud/src/**/*.ts', 'packages/cloud-protocol/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'electron/*', 'react', 'react/*', '@agentic-workstation/ui/*'],
              message: 'Облако и его протокол - Node: без Electron и интерфейса.',
            },
          ],
        },
      ],
    },
  },

  // Окно не трогает Node и Electron напрямую: всё через мост preload (lib/ipc.ts).
  {
    files: RENDERER_FILES,
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'electron/*', 'node:*'],
              message: 'Окно ходит в главный процесс только через lib/ipc.ts.',
            },
            NO_BARREL,
          ],
          paths: [NO_REACT_FC],
        },
      ],
      'no-restricted-syntax': ['error', ...INTERFACE_SYNTAX, ...ZONE_SYNTAX],
    },
  },

  // Телефон - страница в браузере телефона: ни Node, ни Electron, к IDE - только по протоколу.
  {
    files: ['apps/phone/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'electron/*', 'node:*'],
              message:
                'Телефон - страница в браузере: без Node и Electron, к IDE - через протокол.',
            },
            NO_BARREL,
          ],
          paths: [NO_REACT_FC],
        },
      ],
      'no-restricted-syntax': ['error', ...INTERFACE_SYNTAX, ...ZONE_SYNTAX],
    },
  },

  // Тесты лежат рядом с кодом. Лимит размера на них не действует (см. выше), а
  // промисы describe/it дожидается сам vitest.
  {
    files: ['**/*.test.ts'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'off',
    },
  },

  prettier,
)
