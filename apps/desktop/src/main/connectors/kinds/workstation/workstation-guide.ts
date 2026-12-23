/**
 * Пояснение сервера самой IDE (ADR 0090): что это IDE, в которой работает модель, и что делать её
 * инструментами, а не мышью по окну. Коротко - в пределе 4096 знаков пояснения Claude Code вместе
 * с описанием человека (ADR 0145). Раскладка трекера (ADR 0111) - здесь, а не только в описаниях
 * инструментов: Claude Code показывает описания MCP лишь после поиска инструмента, а пояснение -
 * сразу, до того как модель решила, куда класть карточки. Так же и лог карточки (ADR 0236, 0237):
 * новости по работе - комментарием, а не правкой описания, ожидание к сроку - открытым комментарием,
 * а не карточкой. Ссылки на карточку (ADR 0113), группу (ADR 0230) и встречу календаря (ADR 0258) -
 * тоже здесь: человек кладёт их в чат первым же сообщением, до всякого поиска инструментов.
 * Сделанную карточку модель закрывает сама (ADR 0265): голая ссылка и номер строки о закрытии не
 * несут, она только здесь. Артефакты (ADR 0278) - одной строкой: правила страницы держит скилл.
 * Сценарии - только инструментами (ADR 0146): скрипт-генератор, писавший их файлы,
 * молча затёр бы правки, сделанные в панели, а решает модель это ещё до первого вызова.
 */
export const WORKSTATION_GUIDE = [
  'These tools drive Agentic Workstation itself: its projects, scenarios and queues, scheduled tasks and goals, the task tracker, artifacts, calendar and provider panel conversations.',
  'Use them, not Computer Use on the IDE window.',
  'Read first (list_*, get_*), then act. Ids come from the lists. Times are local to this computer.',
  'Scenarios live in the IDE: create and change them only with save_scenario (to change one, read it with get_scenario and save the whole object). Never edit their files on disk or generate them with scripts.',
  'A queue runs scenarios one at a time; one without a worktree waits by itself while another works in its folder.',
  "Tracker: put work agreed in the chat on the board (tracker_add_cards). Steps of one job are tasks of one group, in order; a task that can start only after others waits for them (waits_for, any group), like a later check that a task worked; one that can't go on until something outside the board happens (a reply, a release) names it in obstacles - mark it done there when it happens. Flows and tracker projects are the user's: suggest a new flow and wait for a yes, a tracker project only for a very weighty reason. A group for one day gets its day: a card moved there takes it as due. Cards go to queues (tracker_send_to_queue), repeat and run at their due (repeat, auto_run).",
  "A card's description is its original task: never rewrite it. Anything new on the card is a comment (tracker_comment, files by path), so the card keeps a log; read it (tracker_card) before you continue. What to check by a date (waiting for an answer, a promise, a check) is an open comment with due on that card, not a new card; answered or done - resolve it with how and the source (tracker_resolve_comment). tracker_checks lists open ones.",
  'aw://tracker/card/<id> and a number like #412 are tracker cards: tracker_card reads them. Did the work of a card the user gave you - close it yourself once it is done and checked (tracker_save_card, done: true); something is left - keep it open and comment what. aw://tracker/group/<id> is a whole group, all of its tasks: tracker_group reads it. aw://calendar/meeting/<id> is a meeting of their calendar: calendar_meeting reads it.',
  'Artifact - a page for the user (report, plan, comparison): artifact skill or artifact_guide, then artifact_save. aw://artifact/<id> is such a page: artifact_read reads it, saving with its id changes it.',
].join('\n')
