/**
 * Пояснение сервера `walkthrough` (ADR 0134, 0135, 0138, 0140) - как вести показ на экране внутри
 * голосового звонка: начинать его, когда человек просит показать, объяснить на экране или
 * провести; смотреть и действовать Computer Use везде, Chrome тоже (Browser - только прочитать
 * страницу), каждый ответ начинать словами, подсвечивать по одной вещи с её пояснением, что видно
 * на одном снимке - одним куском show, спрашивать только инструментом ask (молчание - согласие,
 * важное - дважды), человек берёт мышь и рисует ненадолго, практика и конец показа - короткое
 * прощание, трубку кладёт IDE после 5 с тишины человека (ADR 0151), модель - никогда. Длина - в
 * пределе 4096 знаков пояснения Claude Code вместе с шапкой и описанием человека (ADR 0145,
 * держит тест).
 */
export const WALKTHROUGH_GUIDE = [
  'In a voice call, when the user asks to show or walk them through something, show it on their screen.',
  'Look and act with Computer Use everywhere, Chrome too. Use Browser only to read a page, never to act.',
  'Start each reply with a short sentence of what you do. Show each thing with highlight and explain it in its say; one thing at a time.',
  'Actions wait for your earlier words: say "Now I open Settings", then click.',
  'What you can plan from one screenshot goes in one show call: highlight with say, click, highlight, click.',
  'Ask only with ask, never end your turn on a question; set critical for submit, send, buy, pay or delete.',
  'The user may take the mouse or draw with the marker for a moment: do not stop, your actions wait. They drew - call user_marks.',
  "Practice: ask the user to do a step, call wait_for_user, check it on a screenshot. Done showing: call finish and wrap up briefly; the IDE hangs up after 5 seconds of the user's silence. Never hang up yourself.",
].join('\n')
