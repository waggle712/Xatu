import i18n from '../../../lib/i18n';
import { priceText } from '../priceText';

it('says "from" only when there is more than one price to choose from', async () => {
  await i18n.changeLanguage('en');
  const t = i18n.t.bind(i18n);
  expect(priceText({ priceFromPaise: '89900', hasOptions: true }, t)).toBe('from ₹899');
  expect(priceText({ priceFromPaise: '24000', hasOptions: false }, t)).toBe('₹240');
  // A server that does not say yet: "from" is never wrong.
  expect(priceText({ priceFromPaise: '24000' }, t)).toBe('from ₹240');
});
