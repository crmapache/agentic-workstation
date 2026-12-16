/**
 * Снимок для модели: не длиннее и не крупнее того, что API Anthropic принимает без своего
 * уменьшения. Иначе API ужал бы картинку сам, и координаты модели уехали бы от наших.
 */
export const SHOT_MAX_SIDE = 1568
export const SHOT_MAX_PIXELS = 1_150_000

/** Снимок крупнее этого в base64 уходит JPEG: PNG рабочего стола с фото бывает в мегабайты. */
export const SHOT_MAX_PNG_BASE64 = 2_500_000
export const SHOT_JPEG_QUALITY = 82

/**
 * Сколько модель может попросить подождать перед снимком. Это потолок: экран поменялся и
 * успокоился раньше - снимок раньше (ADR 0216).
 */
export const WAIT_MAX_S = 10

/**
 * Насколько курсор может разойтись с тем местом, куда его поставила рука, и это ещё не
 * человек: система округляет точку до пикселя экрана и прижимает её к краю дисплея.
 */
export const HAND_DRIFT_PT = 3

/**
 * Человек двигал мышь или держит клавишу - рука ждёт, пока он отпустит: столько тишины,
 * не дольше потолка. Потом действие отказывается: человек работает сам.
 */
export const STILL_MS = 700
export const STILL_POLL_MS = 100
export const STILL_WAIT_MAX_MS = 20_000

/**
 * Время последнего ввода (ADR 0129) - разность «сейчас» и «сколько назад», дважды: у Windows
 * счётчик тиков грубый, до 16 мс. Сдвиг меньше этого - тот же самый последний ввод.
 */
export const INPUT_JITTER_MS = 50

/**
 * Ввод, датированный раньше снимка больше чем на столько, был до снимка - это рука ИИ: macOS
 * записывает её события с опозданием до 0,4 с и датирует раньше настоящего (ADR 0216).
 */
export const HAND_INPUT_SKEW_MS = 150

/** Модификатор нажат чуть раньше клавиши сочетания - как у руки, и приложение успевает его увидеть. */
export const MODIFIER_LEAD_MS = 30

/** Столько знаков текста печатается по клавише с ритмом руки; длиннее - пачками без пауз. */
export const TYPE_RHYTHM_MAX = 80

/**
 * Вставка текста на Windows (ADR 0058). Приложение берёт текст из буфера за миллисекунды после
 * нажатия; не взяло за PASTE_TAKE_MS - рука ждёт, пока окно в фокусе ответит (не дольше
 * PASTE_FOCUS_WAIT_MS), и ещё PASTE_LATE_MS. Взяло - буфер человека возвращается не раньше
 * PASTE_SETTLE_MS: приложение может прочесть его ещё раз.
 */
export const PASTE_TAKE_MS = 1000
export const PASTE_POLL_MS = 10
export const PASTE_FOCUS_WAIT_MS = 3000
export const PASTE_LATE_MS = 150
export const PASTE_SETTLE_MS = 250

/**
 * Буфер держит другое приложение: столько попыток открыть его, с такой паузой. Вернуть буфер
 * человеку - попыток больше: иначе у него остался бы текст агента.
 */
export const CLIP_OPEN_TRIES = 25
export const CLIP_RESTORE_TRIES = 150
export const CLIP_OPEN_GAP_MS = 20

/**
 * Больше этого буфер человека не запоминается (выделение в таблице на сотни тысяч ячеек): текст
 * тогда идёт клавишами, а буфер не трогается.
 */
export const CLIP_SAVED_MAX_BYTES = 64 * 1024 * 1024

/**
 * Разговор, который взял компьютер, держит его, пока работает: без вызовов столько - отпускает,
 * капсула гаснет, и компьютер может взять другой разговор.
 */
export const HOLD_IDLE_MS = 60_000

/** Пауза держит вызов, пока человек не продолжит, но не дольше этого. */
export const PAUSE_WAIT_MAX_MS = 10 * 60_000

/** Колесо: один «щелчок» в пикселях - как у мыши в macOS. */
export const WHEEL_NOTCH_PX = 80
export const WHEEL_NOTCHES_MAX = 30

/**
 * Капсула: размер окна (вся капсула - окно, без прозрачных полей) и отступ от низа. Ширина - под
 * строку о том, что ИИ делает: фраза модели в 340 резалась на третьем слове.
 */
export const CAPSULE_WIDTH = 420

/**
 * Сколько ждать после ответа человека на вопрос хранилища (ADR 0173), пока приложение снова выйдет
 * вперёд и его поле пароля опять спрячет набранное (iPhone Mirroring включает Secure Input не сразу),
 * и как часто смотреть.
 */
export const REFOCUS_MS = 1500
export const REFOCUS_STEP_MS = 100

/**
 * Капсула с вопросом хранилища (ADR 0173) шире: что подставить и три кнопки ответа словами - не
 * значками, подсказка у значка в окне ростом с капсулу не всплывёт.
 */
export const CAPSULE_SECRET_WIDTH = 640
export const CAPSULE_HEIGHT = 44
export const CAPSULE_BOTTOM_GAP = 16

/** Настройки macOS, где человек даёт IDE доступ к мыши и к экрану. */
export const ACCESSIBILITY_SETTINGS_URL =
  'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'
export const SCREEN_SETTINGS_URL =
  'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'

/**
 * Стрелка ИИ Computer Use (ADR 0079): окно стрелки - квадрат с острием в середине, с местом под
 * свечение и круг нажатия.
 */
export const POINTER_WINDOW_SIZE = 80

/**
 * Пока стрелка ИИ на экране, мышь проверяется так часто: двинул её человек - системная стрелка
 * возвращается сразу. Сразу после шага руки не проверяется: система догоняет курсор с задержкой.
 */
export const POINTER_WATCH_MS = 50
export const POINTER_MOTION_GRACE_MS = 150

/** Метка в папке состояния IDE: курсоры Windows подменены пустыми (win-cursor.ts). */
export const CURSOR_MARK_FILE = 'computer-cursor-hidden'
