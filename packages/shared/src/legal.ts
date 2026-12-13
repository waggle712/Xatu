import { DELETION_COOLING_OFF_DAYS, LEGAL_VERSIONS } from './privacy.ts';

/**
 * Privacy policy, terms and the account-deletion page (prompt 21), in English and Tamil.
 * DRAFTS written from what the app actually does, awaiting the lawyer's review: every page
 * shows `draftNotice` until `LEGAL_TEXTS_FINAL` is true. Placeholders: {app}, {entity},
 * {address}, {years}, {days}. Never write the app name here; it is passed in as {app}.
 * The mobile app and the web pages render the same text.
 */
export const LEGAL_TEXTS_FINAL = false;

export type LegalPage = 'privacy' | 'terms' | 'account_deletion';
export type LegalLanguage = 'en' | 'ta';

export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

export interface LegalText {
  title: string;
  draftNotice: string;
  sections: LegalSection[];
}

export interface LegalValues {
  app: string;
  /** Legal entity name and registered address; blank until set (shows a placeholder). */
  entity: string;
  address: string;
  /** Retention period for order and tax records, in years. */
  years: number;
}

const EN_DRAFT = 'Draft awaiting legal review. It describes how the app works today.';
const TA_DRAFT =
  'சட்ட ஆய்வுக்குக் காத்திருக்கும் வரைவு. ஆப் இன்று எப்படி வேலை செய்கிறது என்பதை விவரிக்கிறது.';

const TEXTS: Record<LegalPage, Record<LegalLanguage, LegalText>> = {
  privacy: {
    en: {
      title: 'Privacy policy',
      draftNotice: EN_DRAFT,
      sections: [
        {
          heading: 'Who we are',
          paragraphs: [
            '{app} is a marketplace where people in Tamil Nadu buy from home makers. It is run by {entity}, {address}. Questions and complaints go to our grievance officer (details below).',
          ],
        },
        {
          heading: 'What we collect',
          paragraphs: [
            'Your phone number, to sign you in (the code is sent by Google Firebase). Your name if you add one, your language and city.',
            'Addresses you save for delivery (name, phone, address). Your orders, payments and refunds. We never see your card, UPI PIN or bank password: payments go through Razorpay, which tells us the payment result and may share the payer phone, email or UPI id with us.',
            'What you write or upload: order chat (phone numbers and UPI ids in chat are hidden automatically), reviews, photos (location data is removed from photos), reports, disputes and grievances.',
            'If you sell: your shop details, your pickup point (the exact point is private; buyers see an area of about 1 km), and for verification your legal name, PAN (we keep only the last 4 characters and whether it was verified), bank account (held as a token by the payment provider; we keep the last 4 digits) and FSSAI number for food.',
            'Technical data: your signed-in devices (device name, IP address), a push notification token, crash reports and app usage events under a random id (never your phone number or name).',
          ],
        },
        {
          heading: 'Why we use it',
          paragraphs: [
            'To run the marketplace: sign-in, orders, payments, pickup and delivery, refunds, disputes and payouts to makers.',
            'To keep everyone safe: preventing fraud and abuse, and acting on reports.',
            'Because the law requires it: tax, consumer protection and IT rules.',
            'Only with your permission, which you can turn off at any time in Settings: offers and news by push notification, messages on WhatsApp, and using your location to show makers near you.',
          ],
        },
        {
          heading: 'Who sees it',
          paragraphs: [
            'The other side of your order sees what the order needs: a maker sees your first name, and your delivery address for delivery orders; you see the maker’s shop and pickup point.',
            'Service providers who work for us: Google Firebase (sign-in), Razorpay (payments), Cloudflare (photos), Amazon Web Services (servers), Sentry (crash reports), PostHog (usage events) and Expo (push notifications).',
            'Authorities, when the law requires it. We do not sell your data.',
          ],
        },
        {
          heading: 'How long we keep it',
          paragraphs: [
            'Until you delete your account. When you ask, you are signed out at once and your shop is hidden; {days} days later your data is removed. Signing in again within those {days} days cancels the deletion.',
            'Some records must be kept by law: orders, payments, tax and verification records, disputes and grievances are kept apart for {years} years and then removed. Your reviews stay without your name, and the record of what you agreed to stays as proof.',
          ],
        },
        {
          heading: 'Your rights',
          paragraphs: [
            'Under the Digital Personal Data Protection Act, 2023 you can: download your data (Settings → Download my data), correct it, delete your account (Settings → Delete account), withdraw permissions (Settings → Privacy choices), nominate someone to act for you, and complain to our grievance officer and then to the Data Protection Board of India.',
          ],
        },
        {
          heading: 'Children',
          paragraphs: ['{app} is for people aged 18 and over.'],
        },
        {
          heading: 'Security',
          paragraphs: [
            'Data is encrypted in transit. Sign-in tokens are stored only as hashes. Staff access needs a second step (an authenticator code), depends on their role, and every staff action is logged.',
          ],
        },
        {
          heading: 'Changes',
          paragraphs: [
            'When this policy changes, the app asks you to read and accept the new version. This version: {version}.',
          ],
        },
      ],
    },
    ta: {
      title: 'தனியுரிமைக் கொள்கை',
      draftNotice: TA_DRAFT,
      sections: [
        {
          heading: 'நாங்கள் யார்',
          paragraphs: [
            '{app} என்பது தமிழ்நாட்டில் உள்ளவர்கள் வீட்டுத் தயாரிப்பாளர்களிடம் வாங்கும் சந்தை. இதை {entity}, {address} நடத்துகிறது. கேள்விகளும் புகார்களும் எங்கள் குறைதீர்ப்பு அலுவலருக்கு (விவரங்கள் கீழே).',
          ],
        },
        {
          heading: 'நாங்கள் சேகரிப்பவை',
          paragraphs: [
            'உங்களை உள்நுழைய வைக்க உங்கள் தொலைபேசி எண் (குறியீட்டை Google Firebase அனுப்புகிறது). நீங்கள் சேர்த்தால் உங்கள் பெயர், மொழி மற்றும் நகரம்.',
            'டெலிவரிக்காக நீங்கள் சேமிக்கும் முகவரிகள் (பெயர், தொலைபேசி, முகவரி). உங்கள் ஆர்டர்கள், பணம் செலுத்தல்கள், பணத்திருப்பங்கள். உங்கள் கார்டு, UPI PIN அல்லது வங்கிக் கடவுச்சொல்லை நாங்கள் ஒருபோதும் பார்ப்பதில்லை: பணம் Razorpay வழியாகச் செல்கிறது; அது பணம் செலுத்திய முடிவைத் தெரிவிக்கிறது, செலுத்தியவரின் தொலைபேசி, மின்னஞ்சல் அல்லது UPI id-ஐயும் பகிரலாம்.',
            'நீங்கள் எழுதுவது அல்லது பதிவேற்றுவது: ஆர்டர் அரட்டை (அரட்டையில் உள்ள தொலைபேசி எண்களும் UPI id-களும் தானாக மறைக்கப்படும்), மதிப்புரைகள், புகைப்படங்கள் (புகைப்படங்களிலிருந்து இருப்பிடத் தகவல் நீக்கப்படும்), புகார்கள், தகராறுகள், குறைகள்.',
            'நீங்கள் விற்பவர் என்றால்: உங்கள் கடை விவரங்கள், பிக்அப் இடம் (சரியான இடம் தனிப்பட்டது; வாங்குபவர்கள் சுமார் 1 கி.மீ. பகுதியைப் பார்ப்பார்கள்), சரிபார்ப்புக்கு உங்கள் சட்டப் பெயர், PAN (கடைசி 4 எழுத்துகளும் சரிபார்க்கப்பட்டதா என்பதும் மட்டும்), வங்கிக் கணக்கு (பணம் செலுத்தும் நிறுவனத்திடம் டோக்கனாக; கடைசி 4 எண்கள் மட்டும்), உணவுக்கு FSSAI எண்.',
            'தொழில்நுட்பத் தகவல்: உள்நுழைந்த சாதனங்கள் (சாதனப் பெயர், IP முகவரி), அறிவிப்பு டோக்கன், கிராஷ் அறிக்கைகள், ஒரு சீரற்ற id-இன் கீழ் ஆப் பயன்பாட்டு நிகழ்வுகள் (உங்கள் தொலைபேசி எண்ணோ பெயரோ ஒருபோதும் இல்லை).',
          ],
        },
        {
          heading: 'ஏன் பயன்படுத்துகிறோம்',
          paragraphs: [
            'சந்தையை நடத்த: உள்நுழைவு, ஆர்டர்கள், பணம் செலுத்தல், பிக்அப் மற்றும் டெலிவரி, பணத்திருப்பம், தகராறுகள், தயாரிப்பாளர்களுக்கான பணம்.',
            'அனைவரையும் பாதுகாக்க: மோசடி மற்றும் தவறான பயன்பாட்டைத் தடுக்க, புகார்கள் மீது நடவடிக்கை எடுக்க.',
            'சட்டம் கோருவதால்: வரி, நுகர்வோர் பாதுகாப்பு மற்றும் தகவல் தொழில்நுட்ப விதிகள்.',
            'உங்கள் அனுமதியுடன் மட்டும் (அமைப்புகளில் எப்போது வேண்டுமானாலும் நிறுத்தலாம்): அறிவிப்பு மூலம் சலுகைகளும் செய்திகளும், WhatsApp செய்திகள், அருகிலுள்ள தயாரிப்பாளர்களைக் காட்ட உங்கள் இருப்பிடம்.',
          ],
        },
        {
          heading: 'யார் பார்ப்பார்கள்',
          paragraphs: [
            'உங்கள் ஆர்டரின் மறுபக்கம் ஆர்டருக்குத் தேவையானதைப் பார்க்கும்: தயாரிப்பாளர் உங்கள் முதல் பெயரையும், டெலிவரி ஆர்டர்களுக்கு உங்கள் முகவரியையும் பார்ப்பார்; நீங்கள் தயாரிப்பாளரின் கடையையும் பிக்அப் இடத்தையும் பார்ப்பீர்கள்.',
            'எங்களுக்காக வேலை செய்யும் சேவை வழங்குநர்கள்: Google Firebase (உள்நுழைவு), Razorpay (பணம்), Cloudflare (புகைப்படங்கள்), Amazon Web Services (சர்வர்கள்), Sentry (கிராஷ் அறிக்கைகள்), PostHog (பயன்பாட்டு நிகழ்வுகள்), Expo (அறிவிப்புகள்).',
            'சட்டம் கோரும்போது அதிகாரிகள். உங்கள் தகவலை நாங்கள் விற்பதில்லை.',
          ],
        },
        {
          heading: 'எவ்வளவு காலம் வைத்திருப்போம்',
          paragraphs: [
            'உங்கள் கணக்கை நீக்கும் வரை. நீங்கள் கேட்டவுடன் எல்லா இடங்களிலும் வெளியேற்றப்படுவீர்கள், உங்கள் கடை மறைக்கப்படும்; {days} நாட்களுக்குப் பிறகு உங்கள் தகவல் நீக்கப்படும். அந்த {days} நாட்களுக்குள் மீண்டும் உள்நுழைந்தால் நீக்கம் ரத்தாகும்.',
            'சில பதிவுகளைச் சட்டப்படி வைத்திருக்க வேண்டும்: ஆர்டர்கள், பணம் செலுத்தல்கள், வரி மற்றும் சரிபார்ப்புப் பதிவுகள், தகராறுகள், குறைகள் தனியாக {years} ஆண்டுகள் வைக்கப்பட்டுப் பின்னர் நீக்கப்படும். உங்கள் மதிப்புரைகள் உங்கள் பெயர் இல்லாமல் இருக்கும்; நீங்கள் ஒப்புக்கொண்டதன் பதிவு சான்றாக இருக்கும்.',
          ],
        },
        {
          heading: 'உங்கள் உரிமைகள்',
          paragraphs: [
            'டிஜிட்டல் தனிநபர் தரவுப் பாதுகாப்புச் சட்டம், 2023-இன் கீழ் நீங்கள்: உங்கள் தகவலைப் பதிவிறக்கலாம் (அமைப்புகள் → என் தகவலைப் பதிவிறக்கு), திருத்தலாம், கணக்கை நீக்கலாம் (அமைப்புகள் → கணக்கை நீக்கு), அனுமதிகளைத் திரும்பப் பெறலாம் (அமைப்புகள் → தனியுரிமைத் தேர்வுகள்), உங்கள் சார்பாகச் செயல்பட ஒருவரை நியமிக்கலாம், எங்கள் குறைதீர்ப்பு அலுவலரிடமும் பின்னர் இந்தியத் தரவுப் பாதுகாப்பு வாரியத்திடமும் புகார் செய்யலாம்.',
          ],
        },
        {
          heading: 'குழந்தைகள்',
          paragraphs: ['{app} 18 வயதும் அதற்கு மேற்பட்டவர்களுக்கானது.'],
        },
        {
          heading: 'பாதுகாப்பு',
          paragraphs: [
            'பரிமாற்றத்தின்போது தகவல் குறியாக்கம் செய்யப்படுகிறது. உள்நுழைவு டோக்கன்கள் ஹாஷ் வடிவில் மட்டும் சேமிக்கப்படுகின்றன. ஊழியர் அணுகலுக்கு இரண்டாம் படி (அங்கீகாரக் குறியீடு) தேவை, அது அவர்களின் பணிப்பொறுப்பைப் பொறுத்தது, ஒவ்வொரு ஊழியர் செயலும் பதிவு செய்யப்படுகிறது.',
          ],
        },
        {
          heading: 'மாற்றங்கள்',
          paragraphs: [
            'இந்தக் கொள்கை மாறும்போது, புதிய பதிப்பைப் படித்து ஏற்கும்படி ஆப் கேட்கும். இந்தப் பதிப்பு: {version}.',
          ],
        },
      ],
    },
  },
  terms: {
    en: {
      title: 'Terms of use',
      draftNotice: EN_DRAFT,
      sections: [
        {
          heading: 'About {app}',
          paragraphs: [
            '{app} is an online marketplace run by {entity}, {address}. Home makers sell their own products to buyers; {app} is not the seller of those products. By using {app} you agree to these terms and to the privacy policy.',
          ],
        },
        {
          heading: 'Your account',
          paragraphs: [
            'You must be 18 or older. You sign in with your phone number and are responsible for what happens on your account. One account per person. Tell us at once if your phone is lost.',
          ],
        },
        {
          heading: 'Buying',
          paragraphs: [
            'Prices, including taxes and any delivery fee, are set by the maker and shown before you pay. You pay through Razorpay. A maker accepts or declines your order; if they do not reply in time, the order is cancelled and refunded. You can cancel until the maker accepts.',
            'For pickup, show your pickup code only when you collect the order. For delivery, the maker delivers to the address you chose.',
          ],
        },
        {
          heading: 'Refunds and problems with an order',
          paragraphs: [
            'If something is wrong, raise a dispute within 48 hours of receiving the order. The maker can respond; if you do not agree, our team decides. Refunds go back to the way you paid.',
          ],
        },
        {
          heading: 'Selling',
          paragraphs: [
            'Makers must complete verification, follow the law (including FSSAI rules for food), describe products truthfully, and fulfil the orders they accept. Payouts are made to the verified bank account after an order is completed and the time to raise a dispute has passed. Fees and commission are shown in the app before they apply.',
          ],
        },
        {
          heading: 'Not allowed',
          paragraphs: [
            'Illegal, fake, unsafe or prohibited items; misleading listings or reviews; harassment or abuse; trying to take payments outside the app; misusing other people’s data. We may remove content and suspend accounts that break these rules.',
          ],
        },
        {
          heading: 'Your content',
          paragraphs: [
            'You keep ownership of what you post. You let {app} show it in the app and on shared links for as long as it is live. Reviews must be honest and about your own order.',
          ],
        },
        {
          heading: 'Ending your account',
          paragraphs: [
            'You can delete your account at any time once your orders, disputes, refunds and payouts are finished (Settings → Delete account). We may suspend or close accounts that break these terms, and tell you why.',
          ],
        },
        {
          heading: 'Responsibility',
          paragraphs: [
            'Makers are responsible for their products. As far as the law allows, {entity} is responsible only for running the marketplace with reasonable care. Nothing here limits your rights as a consumer.',
          ],
        },
        {
          heading: 'Complaints and law',
          paragraphs: [
            'Complaints go to our grievance officer: we acknowledge within 48 hours and resolve within one month. These terms follow Indian law.',
          ],
        },
        {
          heading: 'Changes',
          paragraphs: [
            'When these terms change, the app asks you to accept the new version. This version: {version}.',
          ],
        },
      ],
    },
    ta: {
      title: 'பயன்பாட்டு விதிமுறைகள்',
      draftNotice: TA_DRAFT,
      sections: [
        {
          heading: '{app} பற்றி',
          paragraphs: [
            '{app} என்பது {entity}, {address} நடத்தும் இணையச் சந்தை. வீட்டுத் தயாரிப்பாளர்கள் தங்கள் சொந்தப் பொருட்களை வாங்குபவர்களுக்கு விற்கிறார்கள்; அந்தப் பொருட்களை விற்பது {app} அல்ல. {app}-ஐப் பயன்படுத்துவதன் மூலம் இந்த விதிமுறைகளையும் தனியுரிமைக் கொள்கையையும் ஏற்கிறீர்கள்.',
          ],
        },
        {
          heading: 'உங்கள் கணக்கு',
          paragraphs: [
            'உங்களுக்கு 18 வயது அல்லது அதற்கு மேல் இருக்க வேண்டும். உங்கள் தொலைபேசி எண்ணுடன் உள்நுழைகிறீர்கள்; உங்கள் கணக்கில் நடப்பவற்றுக்கு நீங்களே பொறுப்பு. ஒருவருக்கு ஒரு கணக்கு. உங்கள் தொலைபேசி தொலைந்தால் உடனே எங்களிடம் சொல்லுங்கள்.',
          ],
        },
        {
          heading: 'வாங்குதல்',
          paragraphs: [
            'வரிகள் மற்றும் டெலிவரிக் கட்டணம் உட்பட விலைகளைத் தயாரிப்பாளர் நிர்ணயிக்கிறார்; பணம் செலுத்தும் முன் காட்டப்படும். Razorpay வழியாகப் பணம் செலுத்துகிறீர்கள். தயாரிப்பாளர் உங்கள் ஆர்டரை ஏற்கிறார் அல்லது மறுக்கிறார்; நேரத்தில் பதில் இல்லையென்றால் ஆர்டர் ரத்தாகிப் பணம் திருப்பப்படும். தயாரிப்பாளர் ஏற்கும் வரை நீங்கள் ரத்து செய்யலாம்.',
            'பிக்அப்புக்கு, ஆர்டரைப் பெறும்போது மட்டும் உங்கள் பிக்அப் குறியீட்டைக் காட்டுங்கள். டெலிவரிக்கு, நீங்கள் தேர்ந்தெடுத்த முகவரிக்குத் தயாரிப்பாளர் கொண்டு வருவார்.',
          ],
        },
        {
          heading: 'பணத்திருப்பமும் ஆர்டர் பிரச்சினைகளும்',
          paragraphs: [
            'ஏதாவது தவறாக இருந்தால், ஆர்டரைப் பெற்ற 48 மணி நேரத்துக்குள் தகராறு எழுப்புங்கள். தயாரிப்பாளர் பதிலளிக்கலாம்; நீங்கள் ஏற்கவில்லை என்றால் எங்கள் குழு முடிவு செய்யும். பணம் நீங்கள் செலுத்திய வழியிலேயே திரும்பும்.',
          ],
        },
        {
          heading: 'விற்பனை',
          paragraphs: [
            'தயாரிப்பாளர்கள் சரிபார்ப்பை முடிக்க வேண்டும், சட்டத்தைப் பின்பற்ற வேண்டும் (உணவுக்கு FSSAI விதிகள் உட்பட), பொருட்களை உண்மையாக விவரிக்க வேண்டும், ஏற்ற ஆர்டர்களை நிறைவேற்ற வேண்டும். ஆர்டர் முடிந்து, தகராறு எழுப்பும் நேரம் கடந்த பின் சரிபார்க்கப்பட்ட வங்கிக் கணக்குக்குப் பணம் அனுப்பப்படும். கட்டணங்களும் கமிஷனும் பொருந்தும் முன் ஆப்பில் காட்டப்படும்.',
          ],
        },
        {
          heading: 'அனுமதி இல்லாதவை',
          paragraphs: [
            'சட்டவிரோத, போலி, பாதுகாப்பற்ற அல்லது தடைசெய்யப்பட்ட பொருட்கள்; தவறான விளக்கங்கள் அல்லது மதிப்புரைகள்; துன்புறுத்தல் அல்லது அவதூறு; ஆப்புக்கு வெளியே பணம் வாங்க முயல்வது; பிறரின் தகவலைத் தவறாகப் பயன்படுத்துவது. இந்த விதிகளை மீறும் உள்ளடக்கத்தை நீக்கவும் கணக்குகளை இடைநிறுத்தவும் செய்யலாம்.',
          ],
        },
        {
          heading: 'உங்கள் உள்ளடக்கம்',
          paragraphs: [
            'நீங்கள் பதிவிடுவது உங்களுடையதே. அது இருக்கும் வரை ஆப்பிலும் பகிரப்பட்ட இணைப்புகளிலும் காட்ட {app}-க்கு அனுமதி அளிக்கிறீர்கள். மதிப்புரைகள் உண்மையாகவும் உங்கள் சொந்த ஆர்டரைப் பற்றியதாகவும் இருக்க வேண்டும்.',
          ],
        },
        {
          heading: 'கணக்கை முடித்தல்',
          paragraphs: [
            'உங்கள் ஆர்டர்கள், தகராறுகள், பணத்திருப்பங்கள், பணப் பரிமாற்றங்கள் முடிந்ததும் எப்போது வேண்டுமானாலும் கணக்கை நீக்கலாம் (அமைப்புகள் → கணக்கை நீக்கு). இந்த விதிமுறைகளை மீறும் கணக்குகளைக் காரணம் சொல்லி இடைநிறுத்தலாம் அல்லது மூடலாம்.',
          ],
        },
        {
          heading: 'பொறுப்பு',
          paragraphs: [
            'தயாரிப்பாளர்கள் தங்கள் பொருட்களுக்குப் பொறுப்பு. சட்டம் அனுமதிக்கும் அளவில், சந்தையை நியாயமான கவனத்துடன் நடத்துவதற்கு மட்டுமே {entity} பொறுப்பு. இங்குள்ள எதுவும் நுகர்வோராக உங்கள் உரிமைகளைக் குறைக்காது.',
          ],
        },
        {
          heading: 'புகார்களும் சட்டமும்',
          paragraphs: [
            'புகார்கள் எங்கள் குறைதீர்ப்பு அலுவலருக்கு: 48 மணி நேரத்துக்குள் ஒப்புகை, ஒரு மாதத்துக்குள் தீர்வு. இந்த விதிமுறைகள் இந்தியச் சட்டத்தைப் பின்பற்றுகின்றன.',
          ],
        },
        {
          heading: 'மாற்றங்கள்',
          paragraphs: [
            'இந்த விதிமுறைகள் மாறும்போது, புதிய பதிப்பை ஏற்கும்படி ஆப் கேட்கும். இந்தப் பதிப்பு: {version}.',
          ],
        },
      ],
    },
  },
  account_deletion: {
    en: {
      title: 'Delete your {app} account',
      draftNotice: EN_DRAFT,
      sections: [
        {
          heading: 'In the app',
          paragraphs: [
            'Open {app} → Profile → Settings → Delete account, then confirm with a code sent to your phone. First finish any open orders, disputes, refunds and payouts: the app lists what is left.',
          ],
        },
        {
          heading: 'What happens',
          paragraphs: [
            'You are signed out on every device at once and your shop is hidden. After {days} days your personal data is removed: profile, addresses, saved items, chat messages, photos and notifications. Signing in again within the {days} days cancels the deletion.',
            'Kept by law for {years} years, apart from live data: orders, payments, tax and verification records, disputes and grievances. Reviews stay without your name.',
          ],
        },
        {
          heading: 'Can’t open the app?',
          paragraphs: [
            'Write to our grievance officer from the phone number of the account (details below) and we will help you delete it.',
          ],
        },
      ],
    },
    ta: {
      title: 'உங்கள் {app} கணக்கை நீக்குங்கள்',
      draftNotice: TA_DRAFT,
      sections: [
        {
          heading: 'ஆப்பில்',
          paragraphs: [
            '{app}-ஐத் திறந்து → சுயவிவரம் → அமைப்புகள் → கணக்கை நீக்கு, பின்னர் உங்கள் தொலைபேசிக்கு வரும் குறியீட்டுடன் உறுதிப்படுத்துங்கள். முதலில் திறந்திருக்கும் ஆர்டர்கள், தகராறுகள், பணத்திருப்பங்கள், பணப் பரிமாற்றங்களை முடியுங்கள்: மீதமுள்ளவற்றை ஆப் பட்டியலிடும்.',
          ],
        },
        {
          heading: 'என்ன நடக்கும்',
          paragraphs: [
            'எல்லாச் சாதனங்களிலும் உடனே வெளியேற்றப்படுவீர்கள், உங்கள் கடை மறைக்கப்படும். {days} நாட்களுக்குப் பிறகு உங்கள் தனிப்பட்ட தகவல் நீக்கப்படும்: சுயவிவரம், முகவரிகள், சேமித்தவை, அரட்டைச் செய்திகள், புகைப்படங்கள், அறிவிப்புகள். அந்த {days} நாட்களுக்குள் மீண்டும் உள்நுழைந்தால் நீக்கம் ரத்தாகும்.',
            'சட்டப்படி {years} ஆண்டுகள் தனியாக வைக்கப்படுபவை: ஆர்டர்கள், பணம் செலுத்தல்கள், வரி மற்றும் சரிபார்ப்புப் பதிவுகள், தகராறுகள், குறைகள். மதிப்புரைகள் உங்கள் பெயர் இல்லாமல் இருக்கும்.',
          ],
        },
        {
          heading: 'ஆப்பைத் திறக்க முடியவில்லையா?',
          paragraphs: [
            'கணக்கின் தொலைபேசி எண்ணிலிருந்து எங்கள் குறைதீர்ப்பு அலுவலருக்கு எழுதுங்கள் (விவரங்கள் கீழே); கணக்கை நீக்க உதவுவோம்.',
          ],
        },
      ],
    },
  },
};

/** The page with every placeholder filled in. */
export function legalText(page: LegalPage, lang: LegalLanguage, values: LegalValues): LegalText {
  const version = page === 'terms' ? LEGAL_VERSIONS.terms : LEGAL_VERSIONS.privacy;
  const fill = (s: string) =>
    s
      .replaceAll('{app}', values.app)
      .replaceAll(
        '{entity}',
        values.entity || (lang === 'ta' ? '[நிறுவனப் பெயர்]' : '[company name]'),
      )
      .replaceAll(
        '{address}',
        values.address || (lang === 'ta' ? '[பதிவு முகவரி]' : '[registered address]'),
      )
      .replaceAll('{years}', String(values.years))
      .replaceAll('{days}', String(DELETION_COOLING_OFF_DAYS))
      .replaceAll('{version}', version);
  const t = TEXTS[page][lang];
  return {
    title: fill(t.title),
    draftNotice: LEGAL_TEXTS_FINAL ? '' : fill(t.draftNotice),
    sections: t.sections.map((s) => ({
      heading: fill(s.heading),
      paragraphs: s.paragraphs.map(fill),
    })),
  };
}

/** Public legal settings the app needs to fill in the texts (GET /legal/info). */
export interface LegalInfo {
  entity: string;
  address: string;
  retentionYears: number;
}
