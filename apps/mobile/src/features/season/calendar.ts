import type { FestiveInk } from '@xatu/ui';
import type { Garland, Scene } from './art';

export interface Festival {
  id: string;
  /** The theme shows from this day to `to`, both included (dates in India). */
  from: string;
  day: string;
  to: string;
  scene: Scene;
  garland: Garland;
  ground: FestiveInk;
  /** What people look for then, in this order; only one with something on sale nearby is offered. */
  shop: readonly string[];
  /** The day follows the moon and can still move by one. */
  moon?: true;
}

/**
 * India's festivals for 2027, each with its own look. The dates are from the Tamil Nadu list
 * (G.O.Ms. No. 613) and the central lists for 2027 (DoPT F. No. 12/2/2023-JCA); where both have a
 * day, Tamil Nadu's is used (Deepavali, 28 October). Aadi Perukku, the start of Navaratri and
 * Karthigai Deepam are in neither list: they are from the panchangam (drikpanchang.com).
 *
 * Good Friday and Muharram are days of mourning, so they have no festive look on purpose.
 *
 * Next year: add the 2028 lines when the lists for 2028 are out (usually October). After the last
 * line the app simply has no festival look.
 */
export const FESTIVALS = [
  f('new_year', '2026-12-31', '2027-01-01', '2027-01-03', 'sparkle', 'stars', 'groundNight', [
    'crafts',
    'terracotta',
  ]),
  f('pongal', '2027-01-07', '2027-01-15', '2027-01-17', 'pot', 'mango', 'groundEarth', [
    'terracotta',
    'food',
    'clothing',
  ]),
  f('thai_poosam', '2027-01-20', '2027-01-22', '2027-01-22', 'feathers', 'marigold', 'groundTeal', [
    'crafts',
    'terracotta',
  ]),
  f('republic_day', '2027-01-24', '2027-01-26', '2027-01-26', 'ribbons', 'bunting', 'groundNight', [
    'crafts',
    'clothing',
  ]),
  f(
    'vasant_panchami',
    '2027-02-09',
    '2027-02-11',
    '2027-02-11',
    'lotus',
    'marigold',
    'groundOchre',
    ['clothing', 'plants'],
  ),
  f('shivaratri', '2027-03-04', '2027-03-06', '2027-03-06', 'lamp', 'lamps', 'groundNight', [
    'terracotta',
    'crafts',
  ]),
  f(
    'ramzan',
    '2027-03-07',
    '2027-03-10',
    '2027-03-11',
    'lantern',
    'lanterns',
    'groundTeal',
    ['food', 'cakes', 'clothing', 'henna'],
    true,
  ),
  f('holi', '2027-03-20', '2027-03-23', '2027-03-23', 'colours', 'tassels', 'groundPlum', [
    'food',
    'clothing',
    'henna',
  ]),
  f('easter', '2027-03-28', '2027-03-28', '2027-03-28', 'eggs', 'petals', 'groundForest', [
    'cakes',
    'crafts',
  ]),
  f('ugadi', '2027-04-02', '2027-04-07', '2027-04-07', 'kalasam', 'mango', 'groundOchre', [
    'terracotta',
    'food',
    'plants',
  ]),
  f('tamil_new_year', '2027-04-09', '2027-04-14', '2027-04-14', 'fruits', 'mango', 'groundMaroon', [
    'food',
    'jewellery',
    'clothing',
  ]),
  f('ram_navami', '2027-04-15', '2027-04-15', '2027-04-15', 'kalasam', 'marigold', 'groundMaroon', [
    'terracotta',
    'crafts',
  ]),
  f('mahavir_jayanti', '2027-04-18', '2027-04-19', '2027-04-19', 'lotus', 'petals', 'groundTeal', [
    'crafts',
    'plants',
  ]),
  f(
    'bakrid',
    '2027-05-14',
    '2027-05-17',
    '2027-05-17',
    'lantern',
    'lanterns',
    'groundForest',
    ['food', 'clothing', 'henna'],
    true,
  ),
  f('buddha_purnima', '2027-05-19', '2027-05-20', '2027-05-20', 'lotus', 'petals', 'groundNight', [
    'plants',
    'crafts',
  ]),
  f('rath_yatra', '2027-07-04', '2027-07-05', '2027-07-05', 'chariot', 'marigold', 'groundMaroon', [
    'crafts',
    'food',
  ]),
  f('aadi_perukku', '2027-07-30', '2027-08-03', '2027-08-03', 'river', 'mango', 'groundTeal', [
    'food',
    'jewellery',
    'clothing',
  ]),
  f(
    'independence_day',
    '2027-08-12',
    '2027-08-15',
    '2027-08-15',
    'ribbons',
    'bunting',
    'groundNight',
    ['crafts', 'clothing'],
  ),
  f(
    'milad',
    '2027-08-15',
    '2027-08-15',
    '2027-08-15',
    'lantern',
    'lanterns',
    'groundForest',
    ['food', 'cakes'],
    true,
  ),
  f('raksha_bandhan', '2027-08-16', '2027-08-17', '2027-08-17', 'rakhi', 'tassels', 'groundPlum', [
    'jewellery',
    'crafts',
    'food',
  ]),
  f(
    'krishna_jayanthi',
    '2027-08-22',
    '2027-08-25',
    '2027-08-25',
    'feathers',
    'petals',
    'groundNight',
    ['food', 'terracotta', 'clothing'],
  ),
  f('vinayagar', '2027-08-30', '2027-09-04', '2027-09-04', 'kolukattai', 'mango', 'groundMaroon', [
    'terracotta',
    'food',
    'plants',
  ]),
  f('onam', '2027-09-07', '2027-09-12', '2027-09-12', 'pookalam', 'petals', 'groundForest', [
    'clothing',
    'food',
    'plants',
  ]),
  f('navaratri', '2027-09-28', '2027-10-08', '2027-10-09', 'golu', 'marigold', 'groundPlum', [
    'terracotta',
    'crafts',
    'jewellery',
  ]),
  f('deepavali', '2027-10-14', '2027-10-28', '2027-10-30', 'diyas', 'lamps', 'groundNight', [
    'food',
    'terracotta',
    'clothing',
    'jewellery',
  ]),
  f('chhath', '2027-11-02', '2027-11-04', '2027-11-04', 'river', 'marigold', 'groundEarth', [
    'food',
    'terracotta',
  ]),
  f('guru_nanak', '2027-11-13', '2027-11-14', '2027-11-14', 'diyas', 'marigold', 'groundTeal', [
    'food',
    'crafts',
  ]),
  f('karthigai', '2027-12-06', '2027-12-11', '2027-12-11', 'lamp', 'lamps', 'groundEarth', [
    'terracotta',
    'food',
  ]),
  f('christmas', '2027-12-16', '2027-12-25', '2027-12-26', 'tree', 'stars', 'groundForest', [
    'cakes',
    'crafts',
    'clothing',
  ]),
] as const;

export type FestivalId = (typeof FESTIVALS)[number]['id'];

function f<const Id extends string>(
  id: Id,
  from: string,
  day: string,
  to: string,
  scene: Scene,
  garland: Garland,
  ground: FestiveInk,
  shop: readonly string[],
  moon?: true,
): Festival & { id: Id } {
  return { id, from, day, to, scene, garland, ground, shop, ...(moon && { moon }) };
}

/** Today in India, wherever the phone is: "2027-01-14". */
export const todayInIndia = (now = Date.now()): string =>
  new Date(now + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** What is being celebrated on that day, the nearest one first. Usually one, sometimes two. */
export const festivalsOn = (today: string) =>
  FESTIVALS.filter((x) => x.from <= today && today <= x.to);

/** From today on, in the order of the year. */
export const festivalsFrom = (today: string) => FESTIVALS.filter((x) => x.to >= today);

export const daysUntil = (day: string, today: string): number =>
  Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
