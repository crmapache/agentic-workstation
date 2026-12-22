/**
 * Пояса больших городов и слова, которых нет в имени пояса, а человек их набирает: город того же
 * пояса (San Francisco - Los Angeles), сокращение часов (CET), короткое имя (NYC). Они же стоят в
 * выборе, пока ничего не набрано, и первыми среди равных: «Spain» - сначала Madrid, потом Ceuta.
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
  UTC: 'GMT Zulu Coordinated Universal Time',
  'Europe/London': 'England Manchester Birmingham Edinburgh UK',
  'Europe/Lisbon': 'Porto',
  'Europe/Madrid': 'CET CEST Barcelona Valencia Seville Malaga',
  'Europe/Paris': 'CET CEST Lyon Marseille Nice',
  'Europe/Berlin': 'CET CEST Munich Frankfurt Hamburg Cologne',
  'Europe/Kiev': 'EET EEST Kiev Lviv Odesa Kharkiv Dnipro',
  'Europe/Istanbul': 'Ankara Izmir Antalya',
  'Europe/Moscow': 'MSK Saint Petersburg Kazan Sochi',
  'Asia/Dubai': 'Abu Dhabi UAE',
  'Asia/Calcutta': 'IST Calcutta Mumbai Delhi Bangalore Bengaluru Chennai Hyderabad Pune',
  'Asia/Singapore': 'SGT',
  'Asia/Shanghai': 'Beijing Shenzhen Guangzhou Hangzhou',
  'Asia/Tokyo': 'JST Osaka Kyoto Yokohama',
  'Australia/Sydney': 'AEST AEDT Canberra Melbourne',
}

/** Строк в выборе пояса: дальше человек уточняет запрос, а не листает. */
export const ZONE_OPTIONS_MAX = 40
