/**
 * Пояснение сервера самой IDE (ADR 0090): что это IDE, в которой работает модель, и что делать её
 * инструментами, а не мышью по окну. Коротко - в пределе 4096 знаков пояснения Claude Code вместе
 * с описанием человека (ADR 0145). Раскладка трекера (ADR 0111, 0296) - здесь, а не только в описаниях
 * инструментов: Claude Code показывает описания MCP лишь после поиска инструмента, а пояснение -
 * сразу, до того как модель решила, куда класть карточки. Так же и карточка: шаги и ожидания -
 * подзадачами (ADR 0296), новости - комментарием в одну мысль, а описание правят, только когда поменялась сама
 * задача (ADR 0236, 0298): вид карточки держат сами инструменты, здесь - чтобы модель писала верно с первого раза. Ссылки на карточку (ADR 0113), группу (ADR 0230) и встречу календаря (ADR 0258) -
 * тоже здесь: человек кладёт их в чат первым же сообщением, до всякого поиска инструментов.
 * Сделанную карточку модель закрывает сама (ADR 0265): голая ссылка и номер строки о закрытии не
 * несут, она только здесь. Артефакты (ADR 0278) - одной строкой: правила страницы держит скилл. Холст (ADR 0315) - там же: иначе
 * модель по привычке поднимет сервер раньше, чем найдёт инструмент.
 * Сценарии - только инструментами (ADR 0146): скрипт-генератор, писавший их файлы,
 * молча затёр бы правки, сделанные в панели, а решает модель это ещё до первого вызова.
 */
export const WORKSTATION_GUIDE = [
  'These tools drive Agentic Workstation: projects, scenarios, queues, tasks, goals, the tracker, artifacts, calendar, conversations.',
  'Use them, not Computer Use on the IDE window.',
  'Read first (list_*, get_*), then act. Ids come from the lists. Times are local.',
  'Scenarios live in the IDE: create and change them only with save_scenario (to change one, read it with get_scenario and save the whole object). Never edit their files on disk or generate them with scripts.',
  'A queue runs scenarios one at a time; one without a worktree waits by itself while another works in its folder.',
  "Tracker: a board has lists - weekly (a column per day) or kanban columns. Put work agreed in the chat on it (tracker_add_cards): into a weekly list with a due, into a kanban list to its first column. One task - one card; its steps are subtasks in it, also a step for another day, one that waits for someone or a later check: give it due and waits_for. Mark each done as soon as it is done and checked (tracker_subtasks). Title - what to do; description - first a few plain sentences on what and why, links and quotes under a line ---. obstacles - only for what stops the whole card, waits_for of a card - for other cards. Lists are the user's: suggest a new one and wait for a yes. Cards go to queues (tracker_send_to_queue), repeat and run at their due (repeat, auto_run).",
  'Read the card (tracker_card) before you continue: its comments are the log. News is a comment, one thought each (tracker_comment, files by path); the task itself changed - rewrite the description, comment what changed. An answer came - empty waits_for of the subtask and quote the source in a comment. tracker_checks lists what is due or overdue on a board, old open comments too: resolve those with how and the source (tracker_resolve_comment).',
  'aw://tracker/card/<id> and a number like #412 are tracker cards: tracker_card reads them. Did the work of a card the user gave you - close it yourself once it is done and checked (tracker_save_card, done: true); something is left - keep it open, with that as a subtask. aw://tracker/group/<id> is a whole column or day, all of its tasks: tracker_group reads it. aw://calendar/meeting/<id> is a meeting of their calendar: calendar_meeting reads it.',
  'Artifact - a page to read (report, plan): artifact skill or artifact_guide, then artifact_save. To show how a thing will look (prototype, variants) - canvas skill, then canvas_save, never a local server. aw://artifact/<id>: artifact_read reads it, saving with its id changes it.',
].join('\n')
