/**
 * Ответ ИИ, прочитавшего календарь (ADR 0114). Все поля обязательны, пустое - null: строгий
 * режим Codex (OpenAI) не берёт необязательных полей. Время - как на странице, на её часах:
 * смещение пояса модель в дни перевода часов посчитала бы неверно, пересчёт делает IDE.
 */
const nullableText = { type: ['string', 'null'] }

const PERSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'email', 'url'],
  properties: {
    name: { type: 'string' },
    email: nullableText,
    url: { ...nullableText, description: 'Link to the person: profile or chat' },
  },
} as const

const LINK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['label', 'url'],
  properties: { label: { type: 'string' }, url: { type: 'string' } },
} as const

const EVENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title',
    'start',
    'end',
    'all_day',
    'status',
    'show_as',
    'my_response',
    'join_url',
    'location',
    'location_url',
    'format',
    'organizer',
    'organizer_email',
    'organizer_url',
    'attendees',
    'event_url',
    'links',
  ],
  properties: {
    title: { type: 'string' },
    start: {
      type: 'string',
      description: 'Local wall time as the page shows it, YYYY-MM-DDTHH:MM; all-day: YYYY-MM-DD',
    },
    end: {
      type: 'string',
      description: 'Same format; all-day: the day after the last day',
    },
    all_day: { type: 'boolean' },
    status: { type: 'string', enum: ['confirmed', 'tentative', 'cancelled', 'unknown'] },
    show_as: {
      type: 'string',
      enum: ['busy', 'free', 'tentative', 'out_of_office', 'unknown'],
    },
    my_response: {
      type: 'string',
      enum: ['accepted', 'tentative', 'declined', 'not_responded', 'organizer', 'unknown'],
    },
    join_url: { ...nullableText, description: 'Teams, Zoom or Meet link shown on the event' },
    location: nullableText,
    location_url: { ...nullableText, description: 'Link to the place: map, room, venue page' },
    format: {
      type: 'string',
      enum: ['call', 'in_person', 'unknown'],
      description:
        'call: online or by phone (join link, Teams, Zoom, Meet, dial-in); in_person: at a physical place (address, room, venue); unknown: the event does not say',
    },
    organizer: { ...nullableText, description: 'Organizer name' },
    organizer_email: nullableText,
    organizer_url: { ...nullableText, description: 'Link to the organizer: profile or chat' },
    attendees: { type: 'array', items: PERSON_SCHEMA, description: 'Guests, without me' },
    event_url: { ...nullableText, description: "Address of the event's own page" },
    links: {
      type: 'array',
      items: LINK_SCHEMA,
      description: 'Any other links on the event: agenda, documents, recordings',
    },
  },
} as const

export const CALENDAR_AI_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['status', 'time_zone', 'covered_from', 'covered_to', 'note', 'events'],
  properties: {
    status: {
      type: 'string',
      enum: ['ok', 'partial', 'login_required', 'sign_in_failed', 'not_found', 'failed'],
    },
    time_zone: {
      ...nullableText,
      description:
        'Zone the calendar shows times in: IANA name (Europe/Madrid) when it is named, the offset as shown (GMT-06) when only that is visible, null when the calendar shows neither',
    },
    covered_from: { type: 'string', description: 'First day you saw completely, YYYY-MM-DD' },
    covered_to: { type: 'string', description: 'Last day you saw completely, YYYY-MM-DD' },
    note: { type: 'string', description: 'One short sentence: what went wrong, if anything' },
    events: { type: 'array', items: EVENT_SCHEMA },
  },
} as const
