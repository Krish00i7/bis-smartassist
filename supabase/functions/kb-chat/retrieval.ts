/**
 * Topic matching and query normalization for the existing pgvector search.
 *
 * Original BIS SmartAssist guides are English. A question in another language or
 * with a transliterated term can still name a clear topic. We detect that
 * topic with simple keyword rules, append English topic terms to the embedding
 * query, and limit vector search to the matching guide paths. No extra AI
 * service or model call is used.
 */

export type GuideSlug =
  | 'introduction-to-bis'
  | 'product-certification'
  | 'isi-mark'
  | 'hallmarking'
  | 'compulsory-registration-scheme'
  | 'fmcs'
  | 'consumer-complaints'
  | 'testing-and-laboratory-services'
  | 'indian-standards';

export interface RetrievalTopic {
  slug: GuideSlug;
  path: string;
  expansion: string;
  patterns: RegExp[];
}

const TOPIC_DEFINITIONS: RetrievalTopic[] = [
  {
    slug: 'consumer-complaints',
    path: '/guides/consumer-complaints',
    expansion: 'BIS consumer complaints complaint channels grievance redressal consumer protection BIS CARE',
    patterns: [
      /complain/,
      /grievance/,
      /consumer protection/,
      /consumer complaint/,
      /bis care/,
      /शिकायत/,
      /उपभोक्ता संरक्षण/,
      /उपभोक्ता शिकायत/,
      /புகார்/,
      /நுகர்வோர்/,
      /অভিযোগ/,
      /ફરિયાદ/,
      /ದೂರು/,
      /പരാതി/,
      /ਸ਼ਿਕਾਇਤ/,
      /ଅଭିଯୋଗ/,
      /شکایت/,
    ],
  },
  {
    slug: 'compulsory-registration-scheme',
    path: '/guides/compulsory-registration-scheme',
    expansion: 'Compulsory Registration Scheme CRS Scheme II electronics IT goods registration BIS',
    patterns: [
      /\bcrs\b/,
      /compulsory registration/,
      /scheme ii\b/,
      /scheme 2\b/,
      /கட்டாய.*பதிவு/,
      /अनिवार्य\s+(?:पंजीकरण|रजिस्ट्रेशन)/,
      /सीआरएस/,
      /बाध्यकारी\s+पंजीकरण/,
      /বাধ্যতামূলক\s+নিবন্ধন/,
      /ફરજિયાત\s+નોંધણી/,
      /ಕಡ್ಡಾಯ\s+ನೋಂದಣಿ/,
      /നിർബന്ധിത\s+രജിസ്ട്രേഷൻ/,
      /ਅਨਿਵਾਰਯ\s+ਰਜਿਸਟ੍ਰੇਸ਼ਨ/,
      /ବାଧ୍ୟତାମୂଳକ\s+ପଞ୍ଜୀକରଣ/,
      /لازمی\s+رجسٹریشن/,
    ],
  },
  {
    slug: 'fmcs',
    path: '/guides/fmcs',
    expansion:
      'Foreign Manufacturers Certification Scheme FMCS overseas foreign manufacturer BIS licence certification',
    patterns: [
      /foreign manufacturers?/,
      /\bfmcs\b/,
      /विदेशी\s+(?:निर्माता|निर्माताओं|विनिर्माता)/,
      /एफ\s*एम\s*सी\s*एस/,
      /வெளிநாட்டு\s+உற்பத்தியாளர்/,
    ],
  },
  {
    slug: 'hallmarking',
    path: '/guides/hallmarking',
    expansion: 'BIS Hallmarking scheme gold silver jewellery hallmark purity assaying hallmarking centres',
    patterns: [
      /\bhallmark/,
      /\bhall mark/,
      /\bgold\b/,
      /\bsilver\b/,
      /jewell?ery/,
      /jewelry/,
      /precious metal/,
      /\bassay/,
      /ஹால்மார்க்/,
      /தங்கம்/,
      /நகை/,
      /வெள்ளி/,
      /हॉलमार्क/,
      /हालमार्क/,
      /सोना/,
      /चांदी/,
      /आभूषण/,
      /জহরত|গয়না|সোনা|রুপো/,
      /હોલમાર્ક|સોનું|ચાંદી|દાગીના/,
      /ಹಾಲ್\s*ಮಾರ್ಕ್|ಚಿನ್ನ|ಬೆಳ್ಳಿ|ಆಭರಣ/,
      /ഹാൾമാർക്ക്|സ്വർണ്ണ|വെള്ളി|ആഭരണ/,
      /ਹਾਲਮਾਰਕ|ਸੋਨਾ|ਚਾਂਦੀ|ਗਹਿਣੇ/,
      /ହଲମାର୍କ|ସୁନା|ରୂପା|ଗହଣା/,
      /ہال\s*مارک|سون|چاندی|زیور/,
    ],
  },
  {
    slug: 'isi-mark',
    path: '/guides/isi-mark',
    expansion: 'ISI mark BIS Standard Mark product certification licence application',
    patterns: [
      /\bisi\b/,
      /standard mark/,
      /ஐ\s*எஸ்\s*ஐ/,
      /आई\s*एस\s*आई/,
      /आईएसआई/,
      /আইএসআই/,
      /આઈએસઆઈ/,
      /ಐಎಸ್ಐ/,
      /ഐഎസ്ഐ/,
      /ਆਈਐਸਆਈ/,
      /ଆଇଏସଆଇ/,
      /آئی\s*ایس\s*آئی/,
    ],
  },
  {
    slug: 'testing-and-laboratory-services',
    path: '/guides/testing-and-laboratory-services',
    expansion: 'BIS testing laboratory services recognised empanelled laboratories test facilities',
    patterns: [
      /\blabs?\b/,
      /laborator/,
      /\btesting\b/,
      /test facilit/,
      /\bempanel/,
      /ஆய்வக/,
      /சோதனை/,
      /प्रयोगशाला/,
      /परीक्षण/,
      /পরীক্ষাগার/,
      /લેબોરેટરી/,
      /પરીક્ષણ/,
      /ಪ್ರಯೋಗಾಲಯ/,
      /ಪರೀಕ್ಷ/,
      /ലബോറട്ടറി/,
      /പരീക്ഷ/,
      /ਪ੍ਰਯੋਗਸ਼ਾਲਾ/,
      /ପରୀକ୍ଷାଗାର/,
      /لیبارٹری/,
      /تجربہ\s*گاہ/,
    ],
  },
  {
    slug: 'indian-standards',
    path: '/guides/indian-standards',
    expansion: 'Indian Standards BIS standards formulation technical committee standards portal',
    patterns: [
      /indian standards?/,
      /standards? formulation/,
      /technical committee/,
      /standards portal/,
      /भारतीय मानक/,
      /मानक निर्माण/,
      /मानकीकरण/,
      /इंडियन स्टैंडर्ड/,
      /இந்திய தரநிலை/,
      /தரநிலை/,
      /ভারতীয় মানদণ্ড/,
      /ભારતીય ધોરણ/,
      /ಭಾರತೀಯ ಮಾನಕ/,
      /ഇന്ത്യൻ സ്റ്റാൻഡേർഡ്/,
      /ਭਾਰਤੀ ਮਾਨਕ/,
      /ଭାରତୀୟ ମାନକ/,
      /ہندوستانی معیار/,
    ],
  },
  {
    slug: 'product-certification',
    path: '/guides/product-certification',
    expansion: 'BIS product certification scheme licence conformity assessment Quality Control Order',
    patterns: [
      /product certification/,
      /certification (?:process|scheme)/,
      /bis certification/,
      /certificate of conformity/,
      /quality control order/,
      /\bqco\b/,
      /product licen[cs]e/,
      /उत्पाद प्रमाणन/,
      /उत्पाद प्रमाणीकरण/,
      /தயாரிப்பு சான்றிதழ்/,
      /தயாரிப்பு சான்றிதழ்/,
      /சான்றிதழ்/,
      /পণ্য সার্টিফিকেশন/,
      /সার্টিফিকেশন/,
      /ઉત્પાદન પ્રમાણન/,
      /પ્રમાણન/,
      /ಉತ್ಪನ್ನ ಪ್ರಮಾಣೀಕರಣ/,
      /ಪ್ರಮಾಣೀಕರಣ/,
      /ഉൽപ്പന്ന സർട്ടിഫിക്കേഷൻ/,
      /സർട്ടിഫിക്കേഷൻ/,
      /ਉਤਪਾਦ ਪ੍ਰਮਾਣੀਕਰਣ/,
      /ਪ੍ਰਮਾਣੀਕਰਣ/,
      /ଉତ୍ପାଦ ପ୍ରମାଣୀକରଣ/,
      /ପ୍ରମାଣୀକରଣ/,
      /مصنوعات کی تصدیق/,
      /سرٹیفیکیشن/,
    ],
  },
];

const INTRODUCTION_TOPIC: RetrievalTopic = {
  slug: 'introduction-to-bis',
  path: '/guides/introduction-to-bis',
  expansion: 'Bureau of Indian Standards BIS introduction about BIS functions activities',
  patterns: [],
};

/**
 * Approved official BIS website paths for each guide topic. They are combined
 * with the matching original guide path so retrieval uses both BIS SmartAssist
 * original guides and official BIS content for the same topic.
 */
const OFFICIAL_PATHS_BY_TOPIC: Record<GuideSlug, string[]> = {
  'introduction-to-bis': ['/the-bureau/about-bis/'],
  'indian-standards': ['/standards/standardization-products-methods/'],
  'product-certification': [
    '/product-certification/product-certification-overview/',
    '/product-certification/product-certification-process/',
    '/product-certification/products-under-compulsory-certification/',
    '/product-certification/product-certification-faq/',
  ],
  'isi-mark': [
    '/product-certification/product-certification-overview/',
    '/product-certification/product-certification-process/',
    '/product-certification/product-certification-faq/',
  ],
  'compulsory-registration-scheme': [
    '/product-certification/products-under-compulsory-certification/',
    '/product-certification/products-under-compulsory-certification/scheme-ii-registration-scheme/',
  ],
  fmcs: ['/fmcs/fmcs-overview/', '/fmcs/fmcs-faqs/'],
  hallmarking: [
    '/hallmarking-overview/',
    '/hallmarking-overview/hallmarking-faqs/hallmarking-faq/',
    '/hallmarking-jewellers/',
  ],
  'consumer-complaints': [
    '/consumer-overview/',
    '/consumer-overview/consumer-protection/',
    '/consumer-overview/for-consumers-faq/',
  ],
  'testing-and-laboratory-services': [
    '/laboratorys/laboratory-services-overview/',
    '/laboratorys/testing-overview/',
    '/laboratorys/how-to-apply-for-bis-recognition/',
  ],
};

/**
 * Lowercases and normalizes text for keyword matching while keeping letters,
 * combining marks (needed for Indic scripts), and numbers.
 */
export function normalizeRetrievalText(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Finds the guide topics named in a question. A question can name more than
 * one topic. If no specific topic matches and BIS is mentioned, the question
 * falls back to the Introduction to BIS guide.
 */
export function detectRetrievalTopics(input: string): RetrievalTopic[] {
  const normalized = normalizeRetrievalText(input);
  if (normalized.length === 0) return [];

  let matched = TOPIC_DEFINITIONS.filter((topic) =>
    topic.patterns.some((pattern) => pattern.test(normalized)),
  );
  // A Foreign Manufacturers Certification Scheme question contains the generic
  // words "certification scheme". Keep it focused on FMCS unless the question
  // also explicitly asks about product certification or BIS certification.
  if (matched.some((topic) => topic.slug === 'fmcs')) {
    matched = matched.filter(
      (topic) =>
        topic.slug !== 'product-certification' || /product certification|bis certification/.test(normalized),
    );
  }
  if (matched.length > 0) return matched;

  if (/\bbis\b/.test(normalized) || /bureau of indian standards/.test(normalized)) {
    return [INTRODUCTION_TOPIC];
  }
  return [];
}

/**
 * Adds English topic terms to the retrieval query so an English knowledge base
 * matches questions written in another language or with local terms.
 */
export function buildEmbeddingQuery(queryText: string, topics: RetrievalTopic[]): string {
  const trimmed = queryText.trim();
  if (trimmed.length === 0 || topics.length === 0) return trimmed;
  const label = topics.length === 1 ? 'Topic' : 'Topics';
  const expansions = Array.from(new Set(topics.map((topic) => topic.expansion))).join(' ');
  return `${trimmed}\n${label}: ${expansions}`;
}

export function topicPaths(topics: RetrievalTopic[]): string[] {
  const paths: string[] = [];
  for (const topic of topics) {
    for (const path of [topic.path, ...OFFICIAL_PATHS_BY_TOPIC[topic.slug]]) {
      if (!paths.includes(path)) paths.push(path);
    }
  }
  return paths;
}
