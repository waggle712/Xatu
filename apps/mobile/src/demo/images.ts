/* Demo images (cut from the Varor reference screens). Bundled, so demo mode works offline. */
import iLocation from '../../assets/demo/i-location.jpg';
import iShopStall from '../../assets/demo/i-shop-stall.jpg';
import iShoppingBags from '../../assets/demo/i-shopping-bags.jpg';
import iSkylineGreen from '../../assets/demo/i-skyline-green.jpg';
import iSkylineLine from '../../assets/demo/i-skyline-line.jpg';
import iStillLife1 from '../../assets/demo/i-still-life-1.jpg';
import iStillLife2 from '../../assets/demo/i-still-life-2.jpg';
import iStillLife3 from '../../assets/demo/i-still-life-3.jpg';
import iSupportMakers from '../../assets/demo/i-support-makers.jpg';
import mKalaLogo from '../../assets/demo/m-kala-logo.jpg';
import mKalaPortrait from '../../assets/demo/m-kala-portrait.jpg';
import mPriyaCover from '../../assets/demo/m-priya-cover.jpg';
import mPriyaLogo from '../../assets/demo/m-priya-logo.jpg';
import mPriyaPortrait from '../../assets/demo/m-priya-portrait.jpg';
import pBlueberryCupcakes from '../../assets/demo/p-blueberry-cupcakes.jpg';
import pButterCookies from '../../assets/demo/p-butter-cookies.jpg';
import pChocoChipCookies from '../../assets/demo/p-choco-chip-cookies.jpg';
import pChocoTruffleCake from '../../assets/demo/p-choco-truffle-cake.jpg';
import pCrochetBag from '../../assets/demo/p-crochet-bag.jpg';
import pFudgyBrownies from '../../assets/demo/p-fudgy-brownies.jpg';
import pLavenderSoap from '../../assets/demo/p-lavender-soap.jpg';
import pMangoJam from '../../assets/demo/p-mango-jam.jpg';
import pMoneyPlant from '../../assets/demo/p-money-plant.jpg';
import pPlumCake from '../../assets/demo/p-plum-cake.jpg';
import pStrawberryCreamCake from '../../assets/demo/p-strawberry-cream-cake.jpg';
import pStrawberryCupcake from '../../assets/demo/p-strawberry-cupcake.jpg';
import pStrawberryJam from '../../assets/demo/p-strawberry-jam.jpg';
import pStrawberryVanillaCake from '../../assets/demo/p-strawberry-vanilla-cake.jpg';
import pTempleJhumkas from '../../assets/demo/p-temple-jhumkas.jpg';
import pTerracottaPot from '../../assets/demo/p-terracotta-pot.jpg';
import pWalnutBrownies from '../../assets/demo/p-walnut-brownies.jpg';
import pZariCottonSaree from '../../assets/demo/p-zari-cotton-saree.jpg';

export const DEMO_IMAGES = {
  'i-location': iLocation,
  'i-shop-stall': iShopStall,
  'i-shopping-bags': iShoppingBags,
  'i-skyline-green': iSkylineGreen,
  'i-skyline-line': iSkylineLine,
  'i-still-life-1': iStillLife1,
  'i-still-life-2': iStillLife2,
  'i-still-life-3': iStillLife3,
  'i-support-makers': iSupportMakers,
  'm-kala-logo': mKalaLogo,
  'm-kala-portrait': mKalaPortrait,
  'm-priya-cover': mPriyaCover,
  'm-priya-logo': mPriyaLogo,
  'm-priya-portrait': mPriyaPortrait,
  'p-blueberry-cupcakes': pBlueberryCupcakes,
  'p-butter-cookies': pButterCookies,
  'p-choco-chip-cookies': pChocoChipCookies,
  'p-choco-truffle-cake': pChocoTruffleCake,
  'p-crochet-bag': pCrochetBag,
  'p-fudgy-brownies': pFudgyBrownies,
  'p-lavender-soap': pLavenderSoap,
  'p-mango-jam': pMangoJam,
  'p-money-plant': pMoneyPlant,
  'p-plum-cake': pPlumCake,
  'p-strawberry-cream-cake': pStrawberryCreamCake,
  'p-strawberry-cupcake': pStrawberryCupcake,
  'p-strawberry-jam': pStrawberryJam,
  'p-strawberry-vanilla-cake': pStrawberryVanillaCake,
  'p-temple-jhumkas': pTempleJhumkas,
  'p-terracotta-pot': pTerracottaPot,
  'p-walnut-brownies': pWalnutBrownies,
  'p-zari-cotton-saree': pZariCottonSaree,
} as const;
export type DemoImageKey = keyof typeof DEMO_IMAGES;
