import { SEND_RULE } from '../browser/browser-guide'
import { IS_WINDOWS } from '../../../platform'

/**
 * Пояснение сервера `computer` (ADR 0057, 0058, 0139) - как работать на компьютере человека
 * настоящими мышью и клавиатурой (на маке - своей стрелкой ИИ, курсор человека остаётся у него), и где граница с коннектором Browser: страницы сайтов - его, всё вокруг них
 * и всё на странице, чего не могут его инструменты (ADR 0162), - здесь, потом обратно. На Windows - строка о том, что приложения от имени администратора ввод не принимают
 * (cmd - это Ctrl, говорят описания key и click). Сообщения людям (ADR 0095): абзацами, перевод
 * строки - Shift+Return, поле - глазами по снимку; людям отправляет только send (ADR 0240, 0247, SEND_RULE). Клик по кнопке и пункту меню - с expect
 * (ADR 0119): инструмент не нажмёт, если под точкой другое. Цепочка по одному снимку - одним
 * вызовом steps, и за краем окна список продолжается (ADR 0216). Экран занят как можно меньше
 * (ADR 0253): сначала подумать, потом действовать одним заходом, последний вызов - с done. Первое
 * действие просит экран у человека (ADR 0322): его intent - вся работа, а не первый клик; клик человека
 * посреди работы - не отказ. Длина - в пределе 4096 знаков пояснения
 * Claude Code вместе с описанием человека (ADR 0145, держит тест), поэтому повторы описаний
 * инструментов отсюда убраны.
 */
export const computerGuide = (isWindows: boolean): string =>
  [
    isWindows
      ? "You work on the user's computer by screenshots; the user can't use the mouse meanwhile. Start with screenshot; each action returns a new one: check it. Coordinates are pixels of the latest one; zoom for small text."
      : "You work on the user's computer by screenshots with your own blue pointer; the user keeps theirs and may move it. Start with screenshot; each action returns a new one: check it. Coordinates are pixels of the latest one; zoom for small text.",
    "The screen is the user's: hold it as little as you can. A screenshot takes nothing from them, an action does. So look, decide every step, look up and write all you need - and only then act, in one go, with no other work in between. done: true on your last call gives the screen back at once, and the window the user was in comes to the front: open your app again if you need it.",
    'Your first action of a turn asks the user for the screen and waits for their Start; its intent is the reason they read. Say the whole job there, under 60 characters: "attach the December report to PROJ-214", not the first click. Not now - leave the computer alone, do the rest without it and say what is left.',
    'Click buttons, menu items, links and fields with expect (their label); check the answer is what you meant.',
    "Web pages: the Browser connector (server browser-chrome) if you have it, it works in the background. Here: Chrome itself (chrome:// pages, extensions menu, dialogs, file pickers), whatever Browser can't do on a page, and other apps; then back to Browser.",
    `After Start the work is agreed: if the user ${isWindows ? 'moves the mouse' : 'clicks or types'} or has another app open, do not stop, wait or give up - your action waits until they let go, then you go on from the new screenshot. Pause and Stop are theirs. Leave private things alone; ask in chat before anything that sends to people, buys or deletes.`,
    'Messages to people: write paragraphs (type makes line breaks Shift+Return); check text, breaks and chat on the screenshot.',
    SEND_RULE,
    'Several actions you can plan from one screenshot (click a field, type, press Tab) - one steps call. Lists and pages go on past the window edge: scroll before you decide something is missing.',
    isWindows ? 'Windows: apps run as admin ignore your input, leave those steps to the user.' : '',
  ]
    .filter(Boolean)
    .join('\n')

export const COMPUTER_GUIDE = computerGuide(IS_WINDOWS)
