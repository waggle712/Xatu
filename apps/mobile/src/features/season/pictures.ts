import aadiPerukkuPicture from '../../../assets/season/aadi_perukku.webp';
import bakridPicture from '../../../assets/season/bakrid.webp';
import buddhaPurnimaPicture from '../../../assets/season/buddha_purnima.webp';
import chhathPicture from '../../../assets/season/chhath.webp';
import christmasPicture from '../../../assets/season/christmas.webp';
import deepavaliPicture from '../../../assets/season/deepavali.webp';
import easterPicture from '../../../assets/season/easter.webp';
import garlandJasminePicture from '../../../assets/season/garland-jasmine.webp';
import garlandLanternsPicture from '../../../assets/season/garland-lanterns.webp';
import garlandLightsPicture from '../../../assets/season/garland-lights.webp';
import garlandMarigoldPicture from '../../../assets/season/garland-marigold.webp';
import garlandStarsPicture from '../../../assets/season/garland-stars.webp';
import garlandTricolourPicture from '../../../assets/season/garland-tricolour.webp';
import guruNanakPicture from '../../../assets/season/guru_nanak.webp';
import holiPicture from '../../../assets/season/holi.webp';
import independenceDayPicture from '../../../assets/season/independence_day.webp';
import karthigaiPicture from '../../../assets/season/karthigai.webp';
import krishnaJayanthiPicture from '../../../assets/season/krishna_jayanthi.webp';
import mahavirJayantiPicture from '../../../assets/season/mahavir_jayanti.webp';
import miladPicture from '../../../assets/season/milad.webp';
import navaratriPicture from '../../../assets/season/navaratri.webp';
import newYearPicture from '../../../assets/season/new_year.webp';
import onamPicture from '../../../assets/season/onam.webp';
import pongalPicture from '../../../assets/season/pongal.webp';
import rakshaBandhanPicture from '../../../assets/season/raksha_bandhan.webp';
import ramNavamiPicture from '../../../assets/season/ram_navami.webp';
import ramzanPicture from '../../../assets/season/ramzan.webp';
import rathYatraPicture from '../../../assets/season/rath_yatra.webp';
import republicDayPicture from '../../../assets/season/republic_day.webp';
import shivaratriPicture from '../../../assets/season/shivaratri.webp';
import tamilNewYearPicture from '../../../assets/season/tamil_new_year.webp';
import thaiPoosamPicture from '../../../assets/season/thai_poosam.webp';
import ugadiPicture from '../../../assets/season/ugadi.webp';
import vasantPanchamiPicture from '../../../assets/season/vasant_panchami.webp';
import vinayagarPicture from '../../../assets/season/vinayagar.webp';

/**
 * The pictures of the festivals: real photos, and garlands put together from photos of real
 * flowers, lamps and lanterns (see assets/season/SOURCES.md). They are part of the app, so a
 * festival looks right without a network.
 */
export const PHOTO = {
  new_year: newYearPicture,
  pongal: pongalPicture,
  thai_poosam: thaiPoosamPicture,
  republic_day: republicDayPicture,
  vasant_panchami: vasantPanchamiPicture,
  shivaratri: shivaratriPicture,
  ramzan: ramzanPicture,
  holi: holiPicture,
  easter: easterPicture,
  ugadi: ugadiPicture,
  tamil_new_year: tamilNewYearPicture,
  ram_navami: ramNavamiPicture,
  mahavir_jayanti: mahavirJayantiPicture,
  bakrid: bakridPicture,
  buddha_purnima: buddhaPurnimaPicture,
  rath_yatra: rathYatraPicture,
  aadi_perukku: aadiPerukkuPicture,
  independence_day: independenceDayPicture,
  milad: miladPicture,
  raksha_bandhan: rakshaBandhanPicture,
  krishna_jayanthi: krishnaJayanthiPicture,
  vinayagar: vinayagarPicture,
  onam: onamPicture,
  navaratri: navaratriPicture,
  deepavali: deepavaliPicture,
  chhath: chhathPicture,
  guru_nanak: guruNanakPicture,
  karthigai: karthigaiPicture,
  christmas: christmasPicture,
};

/** One piece of a garland: 360 by 64, and its right edge goes on at its left edge. */
export const GARLAND = {
  marigold: garlandMarigoldPicture,
  tricolour: garlandTricolourPicture,
  jasmine: garlandJasminePicture,
  lights: garlandLightsPicture,
  stars: garlandStarsPicture,
  lanterns: garlandLanternsPicture,
};

export type Garland = keyof typeof GARLAND;
