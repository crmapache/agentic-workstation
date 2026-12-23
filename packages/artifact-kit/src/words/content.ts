import type { Kind, Lang } from '../schema/plain.ts'

/**
 * Слова, которые кит пишет в содержание сам: «всего», «сегодня», «было». Они на языке страницы, а не
 * того, кто её открыл: иначе в испанском отчёте посреди графика стояло бы английское слово.
 * Порядок слов в строке - как в KEYS, «{n}» - число.
 */
const KEYS = [
  'total', 'today', 'milestone', 'dates', 'done', 'goal', 'share', 'value', 'count', 'ofFirst',
  'goOn', 'change', 'size', 'amount', 'before', 'after', 'pros', 'cons', 'contents', 'short',
  'minRead', 'yes', 'no', 'copy', 'copied', 'download', 'openBig', 'nothing', 'less', 'more',
  'required', 'play', 'pause', 'position', 'full', 'close', 'prev', 'next', 'note', 'back',
  'report', 'plan', 'explainer', 'article', 'notes', 'design', 'trip', 'reference',
] as const // prettier-ignore

export type ContentWords = Record<(typeof KEYS)[number], string>

// prettier-ignore
const TEXTS: Record<Lang, readonly string[]> = {
  en: ['total', 'today', 'milestone', 'dates', 'done', 'goal', 'share', 'value', 'count', 'of the first', '{n} go on', 'change', 'size', 'amount', 'Before', 'After', 'For', 'Against', 'Contents', 'In short', '{n} min read', 'yes', 'no', 'Copy', 'Copied', 'Download', 'Open large', 'Nothing like that here', 'fewer', 'more', 'required', 'Play', 'Pause', 'Position', 'Full screen', 'Close', 'Previous', 'Next', 'Note', 'Back to the text', 'Report', 'Plan', 'Explainer', 'Article', 'Notes', 'Design', 'Trip', 'Reference'],
  es: ['total', 'hoy', 'hito', 'fechas', 'hecho', 'meta', 'parte', 'valor', 'cantidad', 'del primero', 'sigue el {n}', 'cambio', 'tamaño', 'cantidad', 'Antes', 'Después', 'A favor', 'En contra', 'Contenido', 'En resumen', '{n} min de lectura', 'sí', 'no', 'Copiar', 'Copiado', 'Descargar', 'Ampliar', 'No hay nada así', 'menos', 'más', 'obligatorio', 'Reproducir', 'Pausa', 'Posición', 'Pantalla completa', 'Cerrar', 'Anterior', 'Siguiente', 'Nota', 'Volver al texto', 'Informe', 'Plan', 'Explicación', 'Artículo', 'Notas', 'Diseño', 'Viaje', 'Referencia'],
  pt: ['total', 'hoje', 'marco', 'datas', 'feito', 'meta', 'parte', 'valor', 'quantidade', 'do primeiro', '{n} seguem', 'mudança', 'tamanho', 'quantidade', 'Antes', 'Depois', 'A favor', 'Contra', 'Conteúdo', 'Em resumo', '{n} min de leitura', 'sim', 'não', 'Copiar', 'Copiado', 'Baixar', 'Ampliar', 'Nada assim por aqui', 'menos', 'mais', 'obrigatório', 'Reproduzir', 'Pausar', 'Posição', 'Tela cheia', 'Fechar', 'Anterior', 'Próxima', 'Nota', 'Voltar ao texto', 'Relatório', 'Plano', 'Explicação', 'Artigo', 'Notas', 'Design', 'Viagem', 'Referência'],
  fr: ['total', 'aujourd’hui', 'jalon', 'dates', 'fait', 'objectif', 'part', 'valeur', 'nombre', 'du premier', '{n} continuent', 'évolution', 'taille', 'quantité', 'Avant', 'Après', 'Pour', 'Contre', 'Sommaire', 'En bref', '{n} min de lecture', 'oui', 'non', 'Copier', 'Copié', 'Télécharger', 'Agrandir', 'Rien de tel ici', 'moins', 'plus', 'obligatoire', 'Lire', 'Pause', 'Position', 'Plein écran', 'Fermer', 'Précédente', 'Suivante', 'Note', 'Retour au texte', 'Rapport', 'Plan', 'Explication', 'Article', 'Notes', 'Design', 'Voyage', 'Référence'],
  de: ['gesamt', 'heute', 'Meilenstein', 'Termine', 'erledigt', 'Ziel', 'Anteil', 'Wert', 'Anzahl', 'vom ersten', '{n} gehen weiter', 'Änderung', 'Größe', 'Menge', 'Vorher', 'Nachher', 'Dafür', 'Dagegen', 'Inhalt', 'Kurz gesagt', '{n} Min. Lesezeit', 'ja', 'nein', 'Kopieren', 'Kopiert', 'Herunterladen', 'Groß öffnen', 'Nichts dergleichen hier', 'weniger', 'mehr', 'erforderlich', 'Abspielen', 'Pause', 'Position', 'Vollbild', 'Schließen', 'Vorheriges', 'Nächstes', 'Anmerkung', 'Zurück zum Text', 'Bericht', 'Plan', 'Erklärung', 'Artikel', 'Notizen', 'Design', 'Reise', 'Referenz'],
  it: ['totale', 'oggi', 'traguardo', 'date', 'fatto', 'obiettivo', 'quota', 'valore', 'numero', 'del primo', 'prosegue il {n}', 'variazione', 'dimensione', 'quantità', 'Prima', 'Dopo', 'A favore', 'Contro', 'Indice', 'In breve', '{n} min di lettura', 'sì', 'no', 'Copia', 'Copiato', 'Scarica', 'Ingrandisci', 'Qui non c’è niente del genere', 'meno', 'più', 'obbligatorio', 'Riproduci', 'Pausa', 'Posizione', 'Schermo intero', 'Chiudi', 'Precedente', 'Successiva', 'Nota', 'Torna al testo', 'Rapporto', 'Piano', 'Spiegazione', 'Articolo', 'Note', 'Design', 'Viaggio', 'Riferimento'],
  pl: ['razem', 'dziś', 'kamień milowy', 'terminy', 'gotowe', 'cel', 'udział', 'wartość', 'liczba', 'z pierwszego', '{n} idzie dalej', 'zmiana', 'rozmiar', 'ilość', 'Przed', 'Po', 'Za', 'Przeciw', 'Spis treści', 'W skrócie', '{n} min czytania', 'tak', 'nie', 'Kopiuj', 'Skopiowano', 'Pobierz', 'Powiększ', 'Nic takiego tu nie ma', 'mniej', 'więcej', 'wymagane', 'Odtwórz', 'Pauza', 'Pozycja', 'Pełny ekran', 'Zamknij', 'Poprzednie', 'Następne', 'Przypis', 'Wróć do tekstu', 'Raport', 'Plan', 'Wyjaśnienie', 'Artykuł', 'Notatki', 'Projekt', 'Podróż', 'Informator'],
  uk: ['усього', 'сьогодні', 'віха', 'дати', 'готово', 'ціль', 'частка', 'значення', 'кількість', 'від першого', '{n} іде далі', 'зміна', 'розмір', 'кількість', 'Було', 'Стало', 'За', 'Проти', 'Зміст', 'Коротко', '{n} хв читання', 'так', 'ні', 'Копіювати', 'Скопійовано', 'Завантажити', 'Відкрити більше', 'Нічого такого тут немає', 'менше', 'більше', 'обовʼязково', 'Відтворити', 'Пауза', 'Позиція', 'На весь екран', 'Закрити', 'Попередня', 'Наступна', 'Примітка', 'Назад до тексту', 'Звіт', 'План', 'Пояснення', 'Стаття', 'Нотатки', 'Дизайн', 'Поїздка', 'Довідник'],
  ru: ['всего', 'сегодня', 'веха', 'даты', 'готово', 'цель', 'доля', 'значение', 'количество', 'от первого', '{n} идут дальше', 'изменение', 'размер', 'количество', 'Было', 'Стало', 'За', 'Против', 'Содержание', 'Коротко', '{n} мин чтения', 'да', 'нет', 'Копировать', 'Скопировано', 'Скачать', 'Открыть крупно', 'Ничего похожего нет', 'меньше', 'больше', 'обязательно', 'Включить', 'Пауза', 'Позиция', 'На весь экран', 'Закрыть', 'Предыдущая', 'Следующая', 'Сноска', 'Назад к тексту', 'Отчёт', 'План', 'Объяснение', 'Статья', 'Заметки', 'Дизайн', 'Поездка', 'Справочник'],
  tr: ['toplam', 'bugün', 'kilometre taşı', 'tarihler', 'bitti', 'hedef', 'pay', 'değer', 'sayı', 'ilkine göre', '{n} devam ediyor', 'değişim', 'boyut', 'miktar', 'Önce', 'Sonra', 'Artılar', 'Eksiler', 'İçindekiler', 'Kısaca', '{n} dk okuma', 'evet', 'hayır', 'Kopyala', 'Kopyalandı', 'İndir', 'Büyüt', 'Burada böyle bir şey yok', 'daha az', 'daha çok', 'gerekli', 'Oynat', 'Duraklat', 'Konum', 'Tam ekran', 'Kapat', 'Önceki', 'Sonraki', 'Not', 'Metne dön', 'Rapor', 'Plan', 'Açıklama', 'Makale', 'Notlar', 'Tasarım', 'Gezi', 'Başvuru'],
  ar: ['المجموع', 'اليوم', 'محطة', 'التواريخ', 'تم', 'الهدف', 'الحصة', 'القيمة', 'العدد', 'من الأول', '{n} يواصلون', 'التغيّر', 'الحجم', 'الكمية', 'قبل', 'بعد', 'مع', 'ضد', 'المحتويات', 'باختصار', '{n} دقائق قراءة', 'نعم', 'لا', 'نسخ', 'تم النسخ', 'تنزيل', 'تكبير', 'لا يوجد شيء كهذا هنا', 'أقل', 'أكثر', 'مطلوب', 'تشغيل', 'إيقاف مؤقت', 'الموضع', 'ملء الشاشة', 'إغلاق', 'السابق', 'التالي', 'ملاحظة', 'العودة إلى النص', 'تقرير', 'خطة', 'شرح', 'مقال', 'ملاحظات', 'تصميم', 'رحلة', 'مرجع'],
  hi: ['कुल', 'आज', 'पड़ाव', 'तारीखें', 'पूरा', 'लक्ष्य', 'हिस्सा', 'मान', 'संख्या', 'पहले का', '{n} आगे बढ़े', 'बदलाव', 'आकार', 'मात्रा', 'पहले', 'बाद में', 'पक्ष में', 'विपक्ष में', 'विषय-सूची', 'संक्षेप में', '{n} मिनट का पाठ', 'हाँ', 'नहीं', 'कॉपी करें', 'कॉपी हो गया', 'डाउनलोड करें', 'बड़ा खोलें', 'यहाँ ऐसा कुछ नहीं है', 'कम', 'ज़्यादा', 'ज़रूरी', 'चलाएँ', 'रोकें', 'स्थिति', 'पूरी स्क्रीन', 'बंद करें', 'पिछला', 'अगला', 'टिप्पणी', 'पाठ पर वापस', 'रिपोर्ट', 'योजना', 'व्याख्या', 'लेख', 'नोट्स', 'डिज़ाइन', 'यात्रा', 'संदर्भ'],
  id: ['total', 'hari ini', 'tonggak', 'tanggal', 'selesai', 'target', 'bagian', 'nilai', 'jumlah', 'dari yang pertama', '{n} lanjut', 'perubahan', 'ukuran', 'jumlah', 'Sebelum', 'Sesudah', 'Setuju', 'Menolak', 'Isi', 'Singkatnya', '{n} menit baca', 'ya', 'tidak', 'Salin', 'Tersalin', 'Unduh', 'Perbesar', 'Tidak ada yang seperti itu', 'lebih sedikit', 'lebih banyak', 'wajib', 'Putar', 'Jeda', 'Posisi', 'Layar penuh', 'Tutup', 'Sebelumnya', 'Berikutnya', 'Catatan', 'Kembali ke teks', 'Laporan', 'Rencana', 'Penjelasan', 'Artikel', 'Catatan', 'Desain', 'Perjalanan', 'Referensi'],
  ja: ['合計', '今日', '節目', '期間', '完了', '目標', '割合', '値', '件数', '最初に対して', '{n} が次へ', '変化', '大きさ', '量', '前', '後', '賛成', '反対', '目次', '要点', '{n} 分で読めます', 'はい', 'いいえ', 'コピー', 'コピーしました', 'ダウンロード', '大きく表示', '該当するものはありません', '少ない', '多い', '必須', '再生', '一時停止', '位置', '全画面', '閉じる', '前へ', '次へ', '注', '本文に戻る', 'レポート', '計画', '解説', '記事', 'メモ', 'デザイン', '旅', 'リファレンス'],
  ko: ['합계', '오늘', '이정표', '기간', '완료', '목표', '비중', '값', '개수', '처음 대비', '{n} 진행', '변화', '크기', '양', '이전', '이후', '찬성', '반대', '목차', '요약', '읽는 데 {n}분', '예', '아니요', '복사', '복사됨', '다운로드', '크게 보기', '해당하는 항목이 없습니다', '적음', '많음', '필수', '재생', '일시정지', '위치', '전체 화면', '닫기', '이전', '다음', '각주', '본문으로', '보고서', '계획', '설명', '글', '메모', '디자인', '여행', '참고 자료'],
  zh: ['总计', '今天', '里程碑', '日期', '已完成', '目标', '占比', '数值', '数量', '占第一步', '{n} 继续', '变化', '大小', '数量', '之前', '之后', '赞成', '反对', '目录', '要点', '阅读约 {n} 分钟', '是', '否', '复制', '已复制', '下载', '放大查看', '没有找到类似内容', '少', '多', '必填', '播放', '暂停', '位置', '全屏', '关闭', '上一张', '下一张', '注释', '回到正文', '报告', '计划', '说明', '文章', '笔记', '设计', '行程', '参考'],
}

const cache = new Map<Lang, ContentWords>()

export const contentWords = (lang: Lang): ContentWords => {
  const known = cache.get(lang)
  if (known) return known
  const words = Object.fromEntries(
    KEYS.map((key, i) => [key, TEXTS[lang][i] ?? TEXTS.en[i] ?? key]),
  ) as ContentWords
  cache.set(lang, words)

  return words
}

export const kindName = (kind: Kind, lang: Lang) => contentWords(lang)[kind]

/** Для теста полноты: у каждого языка столько же слов, сколько ключей. */
export const contentWordCounts = () =>
  Object.entries(TEXTS).map(([lang, words]) => ({ lang, count: words.length, want: KEYS.length }))
