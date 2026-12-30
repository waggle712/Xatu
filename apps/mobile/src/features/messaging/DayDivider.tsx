import { Text } from '@xatu/ui';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../store/session';
import { dayLabel, dayOffset } from '../fulfilment/format';

/** "Today", "Yesterday" or "Fri, 14 Nov" over the first message of a day. */
export function DayDivider({ day }: { day: Date }) {
  const { t } = useTranslation();
  const lang = useSession((s) => s.language);
  const now = new Date();
  return (
    <Text variant="caption" color="inkMuted" style={{ textAlign: 'center', paddingVertical: 4 }}>
      {dayOffset(day, now) === -1
        ? t('v.notifications.yesterday')
        : dayLabel(day, now, lang, {
            today: t('v.notifications.today'),
            tomorrow: t('fulfil.tomorrow'),
          })}
    </Text>
  );
}
