import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { SimplePage } from '../../components/SimplePage';
import { EmptyState, LoadingState } from '../../components/States';
import { useServerFlags } from '../flags/api';
import { useFulfilmentEnabled } from '../fulfilment/api';
import { useCheckoutEnabled } from './api';

/**
 * The one lock on pages that only make sense with orders: money, addresses, reviews, problems.
 * No button leads to them while ordering is off; this also stops an old notification or a typed
 * link. `maker`: opened together with the maker's order list.
 */
export function whileOrdering<P extends object>(
  Page: ComponentType<P>,
  { maker = false }: { maker?: boolean } = {},
) {
  return function OrderingGate(props: P) {
    const { t } = useTranslation();
    const flags = useServerFlags();
    const buyers = useCheckoutEnabled();
    const makers = useFulfilmentEnabled();
    if (maker ? makers : buyers) return <Page {...props} />;
    return (
      <SimplePage title="">
        {flags.isPending ? (
          <LoadingState />
        ) : (
          <EmptyState
            art="orders"
            title={t('states.notOpenTitle')}
            body={t('states.orderingOffBody')}
          />
        )}
      </SimplePage>
    );
  };
}
