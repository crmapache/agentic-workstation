/**
 * Поясы больших городов и слова, которых нет в имени пояса, а человек их набирает: другой город того же
 * пояса (San Francisco - Los Angeles) и короткое имя (NYC). Они же стоят в выборе, пока ничего не
 * набрано, и первыми среди равных: «Spain» - сначала Madrid, потом Ceuta.
 */
export const MAJOR_ZONES: Readonly<Record<string, string>> = {
  'America/Los_Angeles':
    'LA San Francisco SF Seattle San Diego San Jose Las Vegas Portland Sacramento California',
  'America/Denver': 'Salt Lake City Colorado Utah',
  'America/Chicago': 'Austin Dallas Houston San Antonio Minneapolis New Orleans Texas',
  'America/New_York':
    'NYC Boston Washington DC Miami Atlanta Philadelphia Charlotte Orlando Tampa Florida',
  'America/Toronto': 'Ottawa Montreal Quebec',
  'America/Mexico_City': 'CDMX Guadalajara Puebla',
  'America/Bogota': 'Medellin Cali Cartagena',
  'America/Sao_Paulo': 'Rio de Janeiro Brasilia Curitiba',
  'America/Buenos_Aires': 'Cordoba Rosario',
  UTC: 'GMT Zulu',
  'Europe/London': 'England Manchester Birmingham Edinburgh UK',
  'Europe/Lisbon': 'Porto',
  'Europe/Madrid': 'Barcelona Valencia Seville Malaga',
  'Europe/Paris': 'Lyon Marseille Nice',
  'Europe/Berlin': 'Munich Frankfurt Hamburg Cologne',
  'Europe/Kiev': 'Kiev Lviv Odesa Kharkiv Dnipro',
  'Europe/Istanbul': 'Ankara Izmir Antalya',
  'Europe/Moscow': 'Saint Petersburg Kazan Sochi',
  'Asia/Dubai': 'Abu Dhabi UAE',
  'Asia/Calcutta': 'Calcutta Mumbai Delhi Bangalore Bengaluru Chennai Hyderabad Pune',
  'Asia/Singapore': '',
  'Asia/Shanghai': 'Beijing Shenzhen Guangzhou Hangzhou',
  'Asia/Tokyo': 'Osaka Kyoto Yokohama',
  'Australia/Sydney': 'Canberra Melbourne',
}

/**
 * Пояса, которые называют вслух («three o'clock Central», CST), и чей пояс IANA за каждым стоит. По
 * порядку: одно сокращение бывает у нескольких, и CST чаще всего - центральное время США, а уже потом
 * Китай и Куба.
 */
export const NAMED_ZONES: readonly string[] = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'UTC',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Kiev',
  'Europe/Lisbon',
  'Europe/Moscow',
  'Asia/Calcutta',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Australia/Sydney',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Halifax',
  'America/St_Johns',
  'America/Havana',
  'America/Sao_Paulo',
  'America/Buenos_Aires',
  'America/Santiago',
  'America/Bogota',
  'America/Lima',
  'Europe/Dublin',
  'Asia/Jerusalem',
  'Africa/Lagos',
  'Africa/Johannesburg',
  'Africa/Nairobi',
  'Asia/Riyadh',
  'Asia/Karachi',
  'Asia/Dhaka',
  'Asia/Bangkok',
  'Asia/Jakarta',
  'Asia/Hong_Kong',
  'Asia/Manila',
  'Asia/Seoul',
  'Australia/Perth',
  'Australia/Adelaide',
  'Pacific/Auckland',
]

/** Строк в выборе пояса: дальше человек уточняет запрос, а не листает. */
export const ZONE_OPTIONS_MAX = 40
