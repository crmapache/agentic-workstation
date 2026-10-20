import { Heart, ArrowUpRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Card } from '@amazing-ide/ui/Card'

import { openFeedbackLink } from '../feedback.queries'
import { AUTHOR_SHOT, AUTHOR_PRODUCT, AUTHOR_ICON_SIZE } from './AuthorCard.constants'
import styles from './AuthorCard.module.scss'

/**
 * Другой продукт автора - карточкой внизу корня бокового меню, как в ACC. Нарочно не
 * строкой меню: каждая строка выше ведёт внутрь панели, а реклама, переодетая строкой,
 * притворялась бы частью IDE. Картинка - чтобы решить до нажатия; адрес открывает
 * браузер через главный процесс, а не сама панель.
 */
export const AuthorCard = () => {
  const { t } = useTranslation()

  return (
    <div className={styles.authorCard}>
      <Card>
        <div className={styles.content}>
          <div className={styles.words}>
            <span className={styles.title}>{t('claudeCode.author.title')}</span>
            <span className={styles.body}>
              {t('claudeCode.author.body')}
              <Heart className={styles.heart} size={AUTHOR_ICON_SIZE} aria-hidden />
            </span>
          </div>
          <button type="button" className={styles.site} onClick={() => openFeedbackLink('author')}>
            {/* Украшение: имя и что это - написаны прямо под картинкой, скринридер сказал
                бы одно и то же дважды. */}
            <img
              className={styles.shot}
              src={AUTHOR_SHOT.src}
              alt=""
              width={AUTHOR_SHOT.width}
              height={AUTHOR_SHOT.height}
              decoding="async"
            />
            <span className={styles.foot}>
              <span className={styles.names}>
                <span className={styles.name}>{AUTHOR_PRODUCT}</span>
                <span className={styles.tagline}>{t('claudeCode.author.tagline')}</span>
              </span>
              <ArrowUpRight className={styles.arrow} size={AUTHOR_ICON_SIZE} aria-hidden />
            </span>
          </button>
        </div>
      </Card>
    </div>
  )
}
