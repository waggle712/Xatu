import { whileOrdering } from '../../../src/features/orders/OrderingGate';
import { EarningsScreen } from '../../../src/features/shop/EarningsScreen';

export default whileOrdering(EarningsScreen, { maker: true });
