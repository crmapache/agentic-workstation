# Жёлтые метки BACKGROUND в панели Claude Code

Скриншот: `1980.png`.

## Где это

Панель Claude Code, служебные строки в ленте разговора после перезапуска Claude Code:
«Claude Code was restarted here, and this background command stopped with it: ...» и такая же
про monitor. Слева у каждой строки стоит метка BACKGROUND капсом, жёлтым цветом.

## Что не нравится

Жёлтые буквы BACKGROUND занимают слишком много места. Метка длинная, моноширинная и капсом,
поэтому слева получается широкая колонка. Текст сообщения сдвигается вправо, переносится на
вторую строку, и под меткой остаётся пустое место с большим отступом.

Выглядит некрасиво. Две такие строки подряд дают тяжёлый жёлтый столбец, который тянет на себя
внимание сильнее, чем заслуживает обычное служебное сообщение о том, что фоновая команда
остановилась.

## Что хочется

Метка не должна съедать ширину строки и не должна так бросаться в глаза. Сообщение должно
читаться как короткая служебная пометка, а не как предупреждение на полэкрана.

## Где в коде

- `apps/desktop/src/renderer/src/features/agent-panel/NoticeRow/parts/NoticeLabelRow.tsx` -
  какие служебные строки получают метку BACKGROUND (command-lost, monitor-lost, wakeup-lost,
  background-report).
- `apps/desktop/src/renderer/src/features/agent-panel/NoticeRow/parts/LabelRow.tsx` и
  `NoticeRow.module.scss` (классы `.labelRow`, `.label`) - сама строка: метка капсом слева,
  текст справа.
- Текст метки - ключ `agentPanel.notice.commandLost.label` в `locales/en.json`.

Та же строка с меткой используется и для SESSION, FAST, SETTINGS, CONNECTORS и VOICE, так что
правку стоит проверить на всех них, а не только на BACKGROUND.
