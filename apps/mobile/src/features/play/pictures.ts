import barkPicture from '../../../assets/play/bark.webp';
import boardPicture from '../../../assets/play/board.webp';
import cardDyePicture from '../../../assets/play/card-dye.webp';
import cardGarlandPicture from '../../../assets/play/card-garland.webp';
import cardKolamPicture from '../../../assets/play/card-kolam.webp';
import cardLampsPicture from '../../../assets/play/card-lamps.webp';
import cardShellsPicture from '../../../assets/play/card-shells.webp';
import cardWeavePicture from '../../../assets/play/card-weave.webp';
import cardWheelPicture from '../../../assets/play/card-wheel.webp';
import clothPicture from '../../../assets/play/cloth.webp';
import earthPicture from '../../../assets/play/earth.webp';
import indigoPicture from '../../../assets/play/indigo.webp';
import jasminePicture from '../../../assets/play/jasmine.webp';
import lampOffPicture from '../../../assets/play/lamp-off.webp';
import lampOnPicture from '../../../assets/play/lamp-on.webp';
import leafPicture from '../../../assets/play/leaf.webp';
import madderPicture from '../../../assets/play/madder.webp';
import marigoldPicture from '../../../assets/play/marigold.webp';
import mumPicture from '../../../assets/play/mum.webp';
import rosePicture from '../../../assets/play/rose.webp';
import seedPicture from '../../../assets/play/seed.webp';
import silkPicture from '../../../assets/play/silk.webp';
import turmericPicture from '../../../assets/play/turmeric.webp';
import woodPicture from '../../../assets/play/wood.webp';
import yellowPicture from '../../../assets/play/yellow.webp';
import zariPicture from '../../../assets/play/zari.webp';

/** What the games are made of: photos of real lamps, flowers and wood (assets/season/SOURCES.md). */
export const PLAY = {
  earth: earthPicture,
  board: boardPicture,
  seed: seedPicture,
  lampOn: lampOnPicture,
  lampOff: lampOffPicture,
  /** Only light and shade: they lie over any colour. */
  cloth: clothPicture,
  silk: silkPicture,
  wood: woodPicture,
  zari: zariPicture,
};

export const FLOWER = {
  marigold: marigoldPicture,
  yellow: yellowPicture,
  rose: rosePicture,
  mum: mumPicture,
  jasmine: jasminePicture,
  leaf: leafPicture,
};

export const BOWL = {
  turmeric: turmericPicture,
  madder: madderPicture,
  indigo: indigoPicture,
  bark: barkPicture,
};

/** Each game as it looks when it is nearly done, for the cards that lead to it. */
export const CARD = {
  kolam: cardKolamPicture,
  lamps: cardLampsPicture,
  shells: cardShellsPicture,
  dye: cardDyePicture,
  garland: cardGarlandPicture,
  weave: cardWeavePicture,
  wheel: cardWheelPicture,
};
