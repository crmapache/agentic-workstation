import { it, expect, describe } from 'vitest'

import { kimiPrompts } from './kimi-replay'

/** Отчёт фоновой задачи, как его пишет Kimi 2.7 (renderNotificationXml). */
const notification = (type: string, body: string, child = outputFile) =>
  [
    `<notification id="task:bash-g6es4s16:${type}" category="task" type="task.${type}" source_kind="background_task" source_id="bash-g6es4s16">`,
    `Title: Background process ${type}`,
    'Severity: warning',
    body,
    ...(child ? [child] : []),
    '</notification>',
  ].join('\n')

const outputFile = [
  '<output-file path="/Users/dev/.kimi/tasks/bash-g6es4s16/output.log" bytes="38">',
  'Read the output file to retrieve the result: /Users/dev/.kimi/tasks/bash-g6es4s16/output.log',
  '</output-file>',
].join('\n')

describe('kimiPrompts: что Kimi повторил сообщением человека', () => {
  it('отчёт фоновой задачи - ход агента с отметкой: чем кончилась и что это', () => {
    const text = notification(
      'lost',
      'Wall time: 985.437 seconds\nСтудия ассетов на localhost:3028 lost.',
    )

    expect(kimiPrompts(text)).toEqual({
      kind: 'agent',
      report: { status: 'lost', what: 'Студия ассетов на localhost:3028' },
    })
  })

  it('описание в несколько строк и «timed out» словами', () => {
    const text = notification(
      'timed_out',
      'Wall time: 780.016 seconds\nBash: node --input-type=module -e \'\nimport assert from "node:asser… timed out.',
    )

    expect(kimiPrompts(text)).toEqual({
      kind: 'agent',
      report: {
        status: 'timed_out',
        what: 'Bash: node --input-type=module -e \' import assert from "node:asser…',
      },
    })
  })

  it('причина отказа и подсказка о субагенте в отметку не идут', () => {
    const failed = notification(
      'failed',
      'Wall time: 50.767 seconds\nСборка клипов failed. Reason: exit code 1',
    )
    const agent = notification(
      'killed',
      'Wall time: 12.000 seconds\nreview agent was stopped. Reason: restartTo recover or continue this subagent, call Agent(resume="a1", prompt="Pick up").\nUse agent_id ("a1")',
      '',
    )

    expect(kimiPrompts(failed)).toMatchObject({
      report: { status: 'failed', what: 'Сборка клипов' },
    })
    expect(kimiPrompts(agent)).toMatchObject({ report: { status: 'killed', what: 'review agent' } })
  })

  it('скилл, вызванный моделью, ленте не нужен: он уже стоит вызовом Skill', () => {
    // Как в настоящем журнале Kimi 2.7: между строкой и блоком скилла - пустая строка.
    const text =
      'Skill tool loaded instructions for this request. Follow them.\n\n<skill-loaded name="manual-frontend-check" trigger="model-tool">\n# Skill\n</skill-loaded>'

    expect(kimiPrompts(text)).toEqual({ kind: 'none' })
    expect(kimiPrompts(text.replace('\n\n', '\n'))).toEqual({ kind: 'none' })
  })

  it('скилл, позванный человеком через «/», - его команда, а не текст скилла', () => {
    const text =
      'User activated the skill "review". Follow the loaded skill instructions.\n\n<skill-loaded name="review" trigger="user-slash" source="user" dir="/Users/dev/skills/review" args="check &quot;main&quot; &amp; tests">\n# Review\n</skill-loaded>'
    const bare = text.replace(' args="check &quot;main&quot; &amp; tests"', ' args=""')

    expect(kimiPrompts(text)).toEqual({ kind: 'person', text: '/review check "main" & tests' })
    expect(kimiPrompts(bare)).toEqual({ kind: 'person', text: '/review' })
  })

  it('ход цели - ход агента без отметки', () => {
    const text =
      'Continue working toward the active goal.\nKeep the self-audit brief. Do not explore unrelated interpretations once the goal can be'

    expect(kimiPrompts(text)).toEqual({ kind: 'agent', report: null })
  })

  it('слова человека - как есть, даже если в них есть тег', () => {
    const text = 'Почему в ленте <notification id="x"> вместо текста?'

    expect(kimiPrompts(text)).toEqual({ kind: 'person', text })
    expect(kimiPrompts('Продолжай')).toEqual({ kind: 'person', text: 'Продолжай' })
  })
})
