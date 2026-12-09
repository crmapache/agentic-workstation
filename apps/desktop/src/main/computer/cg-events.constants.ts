/**
 * Числа CoreGraphics для событий ввода (CGEventTypes.h, CGRemoteOperation.h). Значения - из
 * заголовков SDK macOS: они часть двоичного интерфейса и между версиями не меняются.
 */

/** ApplicationServices несёт и CoreGraphics (события), и HIServices. */
export const APPLICATION_SERVICES_PATH =
  '/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices'

/** libproc: путь программы процесса по pid (proc_pidpath) - чьё окно, не по локализованному имени. */
export const LIBPROC_PATH = '/usr/lib/libproc.dylib'

/** Сколько байт под путь программы (PROC_PIDPATHINFO_MAXSIZE = 4 * MAXPATHLEN). */
export const PROC_PATH_MAX = 4096

export const CORE_FOUNDATION_PATH =
  '/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation'

/** CGEventType. */
export const EVENT = {
  leftDown: 1,
  leftUp: 2,
  rightDown: 3,
  rightUp: 4,
  moved: 5,
  leftDragged: 6,
  rightDragged: 7,
  keyDown: 10,
  keyUp: 11,
  otherDown: 25,
  otherUp: 26,
  otherDragged: 27,
} as const

/** CGMouseButton. */
export const MOUSE_BUTTON = { left: 0, right: 1, middle: 2 } as const

/** kCGHIDEventTap: событие входит в систему там же, где входят события настоящей мыши. */
export const HID_EVENT_TAP = 0

/** kCGEventSourceStateHIDSystemState: что сейчас зажато на настоящих устройствах. */
export const HID_SYSTEM_STATE = 1

/** CGEventField: номер нажатия в серии (двойной клик - 2) и метка источника. */
export const FIELD_CLICK_STATE = 1

/** kCGScrollEventUnitPixel. */
export const SCROLL_UNIT_PIXEL = 0

/** CGEventFlags модификаторов. */
export const FLAG = {
  shift: 0x20000,
  control: 0x40000,
  option: 0x80000,
  command: 0x100000,
  fn: 0x800000,
} as const

/** Все флаги модификаторов разом: держит ли человек хоть один. */
export const MODIFIER_FLAGS = FLAG.shift | FLAG.control | FLAG.option | FLAG.command

/**
 * Сколько UTF-16 знаков macOS берёт в одно событие клавиатуры (CGEventKeyboardSetUnicodeString
 * молча режет длиннее).
 */
export const UNICODE_CHUNK = 20

/** CGError: вызов удался. */
export const CG_SUCCESS = 0

/** kCGNullDirectDisplay: скрытие стрелки действует на всех дисплеях, номер не важен. */
export const ANY_DISPLAY = 0

/**
 * Свойство соединения с оконным сервером (закрытое, ADR 0079): процесс может прятать стрелку и не
 * будучи на переднем плане. Без него macOS возвращает стрелку, как только она над чужим окном.
 */
export const CURSOR_IN_BACKGROUND = 'SetsCursorInBackground'

/** kCFStringEncodingUTF8. */
export const CF_STRING_UTF8 = 0x08000100

/**
 * Список окон (CGWindow.h, ADR 0129): только те, что сейчас на экране, без значков рабочего
 * стола, от самого верхнего; kCGNullWindowID - начиная не от окна, а со всех.
 */
export const WINDOW_LIST_ON_SCREEN = 1
export const WINDOW_LIST_NO_DESKTOP = 16
export const NULL_WINDOW = 0

/** kCGWindowSharingNone: окно закрыто от захвата экрана (капсула и стрелка ИИ). */
export const WINDOW_SHARING_NONE = 0

/** kCGAnyInputEventType: последний ввод любого вида - мышь, колесо, клавиши, модификаторы. */
export const ANY_INPUT_EVENT = 0xffffffff

/**
 * Ввод, который меняет экран (ADR 0138): нажатие любой кнопки мыши (kCGEventLeftMouseDown,
 * RightMouseDown, OtherMouseDown), клавиша (kCGEventKeyDown) и колесо (kCGEventScrollWheel).
 * Движение мыши сюда не входит: человек водит курсором, пока слушает показ, а экран стоит.
 */
export const ACTING_INPUT_EVENTS = [1, 3, 25, 10, 22] as const

/** kCFNumberDoubleType: числа словаря окна читаются в double - номера и координаты в нём точны. */
export const CF_NUMBER_DOUBLE = 13
