/**
 * Deterministic certification guidance for the Milestone 7B wizard.
 *
 * Every rule below is tied to BIS SmartAssist original guides in
 * content/original-guides.json. The engine never decides legal compliance,
 * fees, timelines, or mandatory applicability. Catalogue standards are shown
 * as records to review, not as a decision that a standard applies.
 */

export type ProductCategoryId =
  | 'electronics-it'
  | 'electrical-equipment'
  | 'construction-materials'
  | 'food-products'
  | 'consumer-products'
  | 'jewellery-precious-metals'
  | 'other-unsure';

export type EntityRole = 'manufacturer' | 'foreign-manufacturer' | 'importer' | 'retailer';
export type IntendedMarket = 'india' | 'outside-india' | 'unsure';
export type CertificationStatus = 'not-started' | 'testing-done' | 'licence-or-registration' | 'unsure';
export type GuidanceNeed = 'schemes' | 'standards' | 'steps' | 'documents' | 'links';

export type CatalogueCategory =
  | 'Electronics & IT'
  | 'Construction & Materials'
  | 'Food Products'
  | 'Electrical Equipment'
  | 'Consumer Products';

export interface GuidanceInput {
  productName: string;
  productCategory: ProductCategoryId;
  entityRole: EntityRole;
  intendedMarket: IntendedMarket;
  certificationStatus: CertificationStatus;
  guidanceNeeds: GuidanceNeed[];
}

export interface CatalogueStandardLike {
  id: string;
  is_number: string;
  title: string;
  publication_year: number;
  category: string;
  description: string;
  standard_status: 'published' | 'withdrawn' | 'superseded';
  official_reference_url: string;
  last_verified_at: string | null;
  review_status: string;
}

export type SchemeId = 'product-certification' | 'crs' | 'hallmarking' | 'fmcs';

export interface GuidanceScheme {
  id: SchemeId;
  name: string;
  shortName: string;
  why: string;
  guideTitle: string;
  guideReferenceUrl: string;
}

export interface GuidanceStandard {
  standard: CatalogueStandardLike;
  reason: string;
}

export interface GuidanceStep {
  id: string;
  schemeId: SchemeId;
  schemeName: string;
  title: string;
  detail: string;
  sourceGuide: string;
}

export interface GuidanceChecklistItem {
  id: string;
  label: string;
  detail: string;
  schemeId?: SchemeId;
}

export interface GuidanceLink {
  label: string;
  url: string;
  note: string;
}

export interface GuidanceGuideReference {
  slug: string;
  title: string;
  url: string;
}

export interface GuidanceResult {
  sufficient: boolean;
  insufficientReasons: string[];
  summary: string;
  schemes: GuidanceScheme[];
  standards: GuidanceStandard[];
  standardsNotice: string;
  steps: GuidanceStep[];
  checklist: GuidanceChecklistItem[];
  links: GuidanceLink[];
  limitations: string[];
  confirmationItems: string[];
  guideReferences: GuidanceGuideReference[];
}

export const PRODUCT_CATEGORY_OPTIONS: {
  id: ProductCategoryId;
  label: string;
  catalogueCategory: CatalogueCategory | null;
  helper: string;
}[] = [
  {
    id: 'electronics-it',
    label: 'Electronics & IT goods',
    catalogueCategory: 'Electronics & IT',
    helper: 'For example, audio/video equipment, IT equipment, or lithium batteries.',
  },
  {
    id: 'electrical-equipment',
    label: 'Electrical equipment',
    catalogueCategory: 'Electrical Equipment',
    helper: 'For example, household appliances, cables, or cords.',
  },
  {
    id: 'construction-materials',
    label: 'Construction & materials',
    catalogueCategory: 'Construction & Materials',
    helper: 'For example, cement, concrete, or steel reinforcement.',
  },
  {
    id: 'food-products',
    label: 'Food products',
    catalogueCategory: 'Food Products',
    helper: 'For example, drinking water or packaged drinking water.',
  },
  {
    id: 'consumer-products',
    label: 'Consumer products',
    catalogueCategory: 'Consumer Products',
    helper: 'For example, toys or other consumer goods. Choose the jewellery option for gold or silver articles.',
  },
  {
    id: 'jewellery-precious-metals',
    label: 'Jewellery, gold or silver articles',
    catalogueCategory: 'Consumer Products',
    helper: 'For gold or silver jewellery and artefacts where hallmarking may be relevant.',
  },
  {
    id: 'other-unsure',
    label: 'Other / not sure',
    catalogueCategory: null,
    helper: 'Use this when you cannot choose a broad product area. The wizard will not guess a scheme.',
  },
];

export const ENTITY_ROLE_OPTIONS: { id: EntityRole; label: string; helper: string }[] = [
  { id: 'manufacturer', label: 'Manufacturer in India', helper: 'You make the product in India.' },
  { id: 'foreign-manufacturer', label: 'Manufacturer outside India', helper: 'The manufacturing location is outside India.' },
  { id: 'importer', label: 'Importer', helper: 'You bring the product into India.' },
  { id: 'retailer', label: 'Retailer or seller', helper: 'You sell the product to buyers or consumers.' },
];

export const INTENDED_MARKET_OPTIONS: { id: IntendedMarket; label: string; helper: string }[] = [
  { id: 'india', label: 'India', helper: 'The product is intended for the Indian market.' },
  { id: 'outside-india', label: 'Outside India', helper: 'The product is intended for another country.' },
  { id: 'unsure', label: 'Not sure yet', helper: 'You have not decided the market.' },
];

export const CERTIFICATION_STATUS_OPTIONS: { id: CertificationStatus; label: string; helper: string }[] = [
  { id: 'not-started', label: 'Not started', helper: 'No BIS licence, registration, or testing yet.' },
  { id: 'testing-done', label: 'Testing already done', helper: 'You already have a product test report.' },
  {
    id: 'licence-or-registration',
    label: 'Licence or registration already held',
    helper: 'You already hold a BIS licence, CRS registration, or similar approval.',
  },
  { id: 'unsure', label: 'Not sure', helper: 'You are not sure what you already hold.' },
];

export const GUIDANCE_NEED_OPTIONS: { id: GuidanceNeed; label: string; helper: string }[] = [
  { id: 'schemes', label: 'Potentially applicable schemes', helper: 'Routes that may be relevant for review.' },
  { id: 'standards', label: 'Catalogue standards to review', helper: 'Records from the limited verified catalogue.' },
  { id: 'steps', label: 'General application steps', helper: 'General steps from the original guides.' },
  { id: 'documents', label: 'Document preparation checklist', helper: 'A preparation checklist, not an official document list.' },
  { id: 'links', label: 'Official BIS portals and links', helper: 'Official pages for current requirements.' },
];

export const ALL_GUIDANCE_NEEDS: GuidanceNeed[] = GUIDANCE_NEED_OPTIONS.map((item) => item.id);

export const LIMITED_CATALOGUE_GUIDANCE_NOTICE =
  'These records come from the limited verified catalogue. A category match does not show that a standard applies. Check the official BIS link for current text, status, and amendments.';

export const GUIDANCE_LIMITATIONS: string[] = [
  'This is general educational guidance from BIS SmartAssist original guides and the limited catalogue. It is not legal advice or an official BIS decision.',
  'The wizard does not decide compliance, mandatory applicability, fees, or timelines. Check current Quality Control Orders, notifications, rules, and fees on official BIS pages.',
  'Catalogue publication only shows visibility in this limited subset. Lifecycle status is the status recorded on the BIS portal at the last verification date. Check the BIS portal for the current version, amendments, or replacement.',
  'Verified guides cover Product Certification, CRS, Hallmarking, and limited FMCS guidance. Management Systems Certification and Eco Mark are not covered.',
];

export const GUIDANCE_CONFIRMATION_ITEMS: string[] = [
  'Whether your exact product is covered by a Quality Control Order, CRS notification, or a mandatory hallmarking rule.',
  'The exact Indian Standard, its current version, amendments, and lifecycle status.',
  'The laboratory accepted for your specific standard and scheme, and the current application forms and fees.',
  'Any duty for your role, especially for importers, retailers, or manufacturers located outside India, and the current scope, eligibility, and procedure for any scheme shown.',
];

const GUIDE_REFERENCES: Record<string, { title: string; url: string }> = {
  'product-certification': {
    title: 'Product Certification',
    url: 'https://www.bis.gov.in/product-certification/product-certification-overview/',
  },
  'isi-mark': {
    title: 'ISI Mark (BIS Standard Mark)',
    url: 'https://www.bis.gov.in/product-certification/product-certification-process/',
  },
  hallmarking: {
    title: 'Hallmarking',
    url: 'https://www.bis.gov.in/hallmarking-overview/',
  },
  'compulsory-registration-scheme': {
    title: 'Compulsory Registration Scheme (CRS)',
    url: 'https://www.bis.gov.in/product-certification/products-under-compulsory-certification/scheme-ii-registration-scheme/',
  },
  'testing-and-laboratory-services': {
    title: 'Testing and Laboratory Services',
    url: 'https://www.bis.gov.in/laboratorys/laboratory-services-overview/',
  },
  'indian-standards': {
    title: 'Indian Standards',
    url: 'https://www.bis.gov.in/standards/standard-formulation/',
  },
  'consumer-complaints': {
    title: 'Consumer Complaints',
    url: 'https://www.bis.gov.in/consumer-overview/consumer-protection/',
  },
};

export const ORIGINAL_GUIDE_REFERENCES = GUIDE_REFERENCES;

const BASE_LINKS = {
  bisHome: {
    label: 'Official BIS website',
    url: 'https://www.bis.gov.in/',
    note: 'Starting point for current BIS rules, product lists, fees, and contact details.',
  },
  standardsPortal: {
    label: 'BIS Standards Portal',
    url: 'https://standards.bis.gov.in/',
    note: 'Official portal where the catalogue metadata was checked.',
  },
  productOverview: {
    label: 'Product Certification overview',
    url: GUIDE_REFERENCES['product-certification'].url,
    note: 'Official BIS overview page for Product Certification.',
  },
  productProcess: {
    label: 'Product Certification process',
    url: GUIDE_REFERENCES['isi-mark'].url,
    note: 'Official page for scheme rules, guidelines, forms, and online application links.',
  },
  crsScheme: {
    label: 'Compulsory Registration Scheme (Scheme II)',
    url: GUIDE_REFERENCES['compulsory-registration-scheme'].url,
    note: 'Official page for notified products, amendments, and registration steps.',
  },
  crsPortal: {
    label: 'CRS portal',
    url: 'https://crsbis.in/',
    note: 'Official CRS portal named in the BIS SmartAssist CRS guide.',
  },
  hallmarking: {
    label: 'Hallmarking overview',
    url: GUIDE_REFERENCES.hallmarking.url,
    note: 'Official page for hallmarking rules, recognised centres, and jeweller registration.',
  },
  labs: {
    label: 'Testing and laboratory services',
    url: GUIDE_REFERENCES['testing-and-laboratory-services'].url,
    note: 'Official laboratory information and recognised laboratory lists.',
  },
  complaints: {
    label: 'BIS consumer protection and complaints',
    url: GUIDE_REFERENCES['consumer-complaints'].url,
    note: 'Official complaint channels for certified products and hallmarked articles.',
  },
  manakOnline: {
    label: 'BIS Standard Promotion Portal (manakonline.in)',
    url: 'https://www.manakonline.in/',
    note: 'Complaint channel named in the BIS SmartAssist Consumer Complaints guide.',
  },
};

export const OFFICIAL_BIS_LINKS = BASE_LINKS;

function scheme(
  id: SchemeId,
  why: string,
): GuidanceScheme {
  switch (id) {
    case 'product-certification':
      return {
        id,
        name: 'Product Certification (ISI Mark licence)',
        shortName: 'Product Certification (ISI Mark)',
        why,
        guideTitle: GUIDE_REFERENCES['product-certification'].title,
        guideReferenceUrl: GUIDE_REFERENCES['product-certification'].url,
      };
    case 'crs':
      return {
        id,
        name: 'Compulsory Registration Scheme (CRS)',
        shortName: 'CRS',
        why,
        guideTitle: GUIDE_REFERENCES['compulsory-registration-scheme'].title,
        guideReferenceUrl: GUIDE_REFERENCES['compulsory-registration-scheme'].url,
      };
    case 'hallmarking':
      return {
        id,
        name: 'Hallmarking',
        shortName: 'Hallmarking',
        why,
        guideTitle: GUIDE_REFERENCES.hallmarking.title,
        guideReferenceUrl: GUIDE_REFERENCES.hallmarking.url,
      };
    case 'fmcs':
      return {
        id,
        name: 'Foreign Manufacturers Certification Scheme (FMCS)',
        shortName: 'FMCS',
        why,
        guideTitle: GUIDE_REFERENCES['product-certification'].title,
        guideReferenceUrl: GUIDE_REFERENCES['product-certification'].url,
      };
  }
}

function selectSchemes(input: GuidanceInput): GuidanceScheme[] {
  if (input.intendedMarket !== 'india') return [];
  const category = input.productCategory;
  const role = input.entityRole;

  if (role === 'importer') return [];

  if (role === 'retailer') {
    if (category === 'jewellery-precious-metals') {
      return [
        scheme(
          'hallmarking',
          'The Hallmarking guide covers gold and silver jewellery and artefacts, recognised Assaying and Hallmarking Centres, and jeweller registration. Confirm current retailer duties with BIS.',
        ),
      ];
    }
    return [];
  }

  if (role === 'foreign-manufacturer') {
    if (category === 'jewellery-precious-metals') {
      return [
        scheme(
          'hallmarking',
          'The Hallmarking guide covers gold and silver jewellery and artefacts. It does not give a separate overseas route, so confirm the current process with BIS.',
        ),
      ];
    }
    if (category === 'other-unsure') return [];
    const out: GuidanceScheme[] = [];
    if (category === 'electronics-it') {
      out.push(
        scheme(
          'crs',
          'The CRS guide covers notified electronics and IT goods and describes registration by manufacturers after testing. Confirm whether your product is notified and whether this route applies to an overseas manufacturer.',
        ),
      );
    }
    out.push(
      scheme(
        'fmcs',
        'The Product Certification guide says BIS runs the Foreign Manufacturers Certification Scheme for overseas manufacturers. Each scheme has its own scope, eligibility, and process, so check the official BIS page.',
      ),
    );
    return out;
  }

  // Manufacturer in India.
  if (category === 'other-unsure') return [];
  if (category === 'jewellery-precious-metals') {
    return [
      scheme(
        'hallmarking',
        'The Hallmarking guide covers gold and silver jewellery and artefacts, recognised Assaying and Hallmarking Centres, and the BIS Hallmarking Scheme.',
      ),
    ];
  }
  if (category === 'electronics-it') {
    return [
      scheme(
        'crs',
        'The CRS guide covers notified electronics and IT goods. It is a registration scheme based on self-declaration supported by testing, and is different from an ISI mark licence.',
      ),
      scheme(
        'product-certification',
        'The Product Certification guide covers the BIS Standard Mark (ISI mark) licence. Product certification is generally voluntary, unless a Quality Control Order requires compliance for the product.',
      ),
    ];
  }
  return [
    scheme(
      'product-certification',
      'The Product Certification guide covers conformity assessment and the BIS Standard Mark (ISI mark) licence. Product certification is generally voluntary, unless a Quality Control Order requires compliance for the product.',
    ),
  ];
}

const STEPS_BY_SCHEME: Record<SchemeId, Omit<GuidanceStep, 'schemeId' | 'schemeName'>[]> = {
  'product-certification': [
    {
      id: 'pc-1',
      title: 'Identify the Indian Standard and scheme',
      detail:
        'Check the current Quality Control Order and product list on the official BIS website, then identify the relevant Indian Standard and certification scheme for your product.',
      sourceGuide: 'Product Certification guide',
    },
    {
      id: 'pc-2',
      title: 'Arrange product testing',
      detail:
        'Get the product tested for the applicable Indian Standard at a BIS laboratory, or a BIS recognised or empanelled laboratory, as applicable.',
      sourceGuide: 'Product Certification guide',
    },
    {
      id: 'pc-3',
      title: 'Apply through the official BIS online system',
      detail:
        'Submit the application and test details through the official BIS online system. The exact route, forms, and conditions depend on the product and scheme.',
      sourceGuide: 'ISI Mark guide',
    },
    {
      id: 'pc-4',
      title: 'BIS review and possible factory inspection',
      detail:
        'BIS reviews the application and test results. BIS may inspect the factory and the quality control arrangements before granting a licence.',
      sourceGuide: 'Product Certification guide',
    },
    {
      id: 'pc-5',
      title: 'Grant, Standard Mark conditions, and surveillance',
      detail:
        'If BIS is satisfied, it may grant a licence to use the Standard Mark. After grant, BIS carries out surveillance and the licence holder must follow the conditions for use of the mark.',
      sourceGuide: 'Product Certification and ISI Mark guides',
    },
  ],
  crs: [
    {
      id: 'crs-1',
      title: 'Confirm that the product is notified under CRS',
      detail:
        'Check the official BIS Scheme II page and the CRS portal for the notified product list, amendments, and the applicable Indian Standard.',
      sourceGuide: 'CRS guide',
    },
    {
      id: 'crs-2',
      title: 'Arrange testing at a BIS recognised laboratory',
      detail:
        'For a covered product, arrange testing at a BIS recognised laboratory for the applicable Indian Standard.',
      sourceGuide: 'CRS guide',
    },
    {
      id: 'crs-3',
      title: 'Submit the test report and application',
      detail:
        'Submit the test report and application through the official CRS process. Confirm the current procedure on the official BIS pages.',
      sourceGuide: 'CRS guide',
    },
    {
      id: 'crs-4',
      title: 'BIS review and registration',
      detail:
        'BIS reviews the submission. When satisfied, BIS grants registration. The registered manufacturer must keep the product in conformity and follow the scheme conditions.',
      sourceGuide: 'CRS guide',
    },
  ],
  hallmarking: [
    {
      id: 'hm-1',
      title: 'Confirm the current hallmarking rules for the article',
      detail:
        'Check the official BIS Hallmarking Overview for current rules, purity requirements, and exemptions. The BIS SmartAssist guide does not list purity rules or fees.',
      sourceGuide: 'Hallmarking guide',
    },
    {
      id: 'hm-2',
      title: 'Use a BIS-recognised Assaying and Hallmarking Centre',
      detail:
        'Hallmarking is carried out at Assaying and Hallmarking Centres (AHCs) recognised by BIS. The centre tests the precious metal content and applies the hallmark. Confirm charges and availability with the centre.',
      sourceGuide: 'Hallmarking guide',
    },
    {
      id: 'hm-3',
      title: 'Check jeweller registration with BIS',
      detail:
        'Jewellers who sell hallmarked gold or silver jewellery and artefacts can register with BIS through the online portal. Check the current registration procedure and list of licensed jewellers.',
      sourceGuide: 'Hallmarking guide',
    },
    {
      id: 'hm-4',
      title: 'Keep records and use official complaint channels',
      detail:
        'Keep the invoice and check the hallmarking details on the article. If a hallmarked article does not match its declared purity, use the BIS complaint channels.',
      sourceGuide: 'Hallmarking and Consumer Complaints guides',
    },
  ],
  fmcs: [
    {
      id: 'fmcs-1',
      title: 'Confirm FMCS scope, eligibility, and process',
      detail:
        'The Product Certification guide says each scheme has its own scope, eligibility, and process. Check the current FMCS details on the official BIS website before you prepare an application.',
      sourceGuide: 'Product Certification guide',
    },
    {
      id: 'fmcs-2',
      title: 'Identify the Indian Standard and product route',
      detail:
        'Identify the relevant Indian Standard and product certification route for the product. FMCS is described for manufacturers located outside India.',
      sourceGuide: 'Product Certification guide',
    },
    {
      id: 'fmcs-3',
      title: 'Follow the general product certification steps',
      detail:
        'The guides describe testing, application through the official BIS online system, review, possible factory inspection, grant, and surveillance. Confirm which of these steps and documents apply under FMCS.',
      sourceGuide: 'Product Certification and ISI Mark guides',
    },
  ],
};

function buildSteps(schemes: GuidanceScheme[]): GuidanceStep[] {
  return schemes.flatMap((item) =>
    STEPS_BY_SCHEME[item.id].map((step) => ({
      ...step,
      schemeId: item.id,
      schemeName: item.shortName,
    })),
  );
}

const STOP_WORDS = new Set([
  'and',
  'for',
  'the',
  'with',
  'from',
  'that',
  'this',
  'product',
  'products',
  'goods',
  'item',
  'items',
]);

function productTokens(productName: string): string[] {
  return Array.from(
    new Set(
      productName
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((token) => token.length >= 3 && !STOP_WORDS.has(token)),
    ),
  );
}

function isJewelleryStandard(standard: CatalogueStandardLike): boolean {
  const haystack = `${standard.is_number} ${standard.title} ${standard.description}`;
  return /gold|silver|jewell?ery|artefact|fineness|hallmark|precious/i.test(haystack);
}

export function selectCatalogueStandards(
  input: GuidanceInput,
  standards: CatalogueStandardLike[],
): GuidanceStandard[] {
  const categoryOption = PRODUCT_CATEGORY_OPTIONS.find((item) => item.id === input.productCategory);
  if (!categoryOption?.catalogueCategory) return [];
  const catalogueCategory = categoryOption.catalogueCategory;
  let candidates = standards.filter(
    (standard) => standard.category === catalogueCategory && standard.review_status === 'published',
  );
  if (input.productCategory === 'jewellery-precious-metals') {
    candidates = candidates.filter(isJewelleryStandard);
  }
  const tokens = productTokens(input.productName);
  const score = (standard: CatalogueStandardLike): number => {
    if (tokens.length === 0) return 0;
    const haystack = `${standard.is_number} ${standard.title} ${standard.description}`.toLowerCase();
    return tokens.reduce((total, token) => total + (haystack.includes(token) ? 1 : 0), 0);
  };
  return candidates
    .slice()
    .sort((a, b) => score(b) - score(a) || a.is_number.localeCompare(b.is_number))
    .map((standard) => ({
      standard,
      reason:
        input.productCategory === 'jewellery-precious-metals'
          ? 'This catalogue record in Consumer Products mentions gold, silver, jewellery, fineness, or marking. Review it against your specific article. A catalogue match does not show that the standard applies.'
          : `This record is listed in the ${catalogueCategory} category. A broad category match does not show that the standard applies to your product.`,
    }));
}

function addChecklistItem(
  items: GuidanceChecklistItem[],
  item: GuidanceChecklistItem,
): void {
  if (!items.some((existing) => existing.id === item.id)) items.push(item);
}

function buildChecklist(input: GuidanceInput, schemes: GuidanceScheme[]): GuidanceChecklistItem[] {
  const items: GuidanceChecklistItem[] = [];
  if (schemes.length === 0) return items;
  const ids = new Set(schemes.map((item) => item.id));

  addChecklistItem(items, {
    id: 'product-and-location',
    label: 'Note your product details and manufacturing location',
    detail:
      'Write down the product name, type or model, and manufacturing location. The guides state that a BIS licence is tied to the product and manufacturing location approved by BIS.',
  });

  if (ids.has('product-certification') || ids.has('crs') || ids.has('fmcs')) {
    addChecklistItem(items, {
      id: 'standard-and-scheme',
      label: 'Record the Indian Standard and scheme you will confirm',
      detail:
        'Check the current Quality Control Order, notification, or scheme page on the official BIS website. Do not rely on a broad product category alone.',
    });
  }

  if (ids.has('product-certification')) {
    addChecklistItem(items, {
      id: 'pc-test-report',
      label: 'Keep the product test report ready',
      detail:
        'Arrange testing at a BIS laboratory or a BIS recognised or empanelled laboratory, as applicable, for the applicable Indian Standard. Confirm the laboratory is accepted for your standard and scheme.',
      schemeId: 'product-certification',
    });
    addChecklistItem(items, {
      id: 'pc-application-details',
      label: 'Collect details for the official BIS online application',
      detail:
        'Confirm the current application route and forms on the official Product Certification pages. Check any fee there; the wizard does not state fees.',
      schemeId: 'product-certification',
    });
    addChecklistItem(items, {
      id: 'pc-factory-qc',
      label: 'Prepare notes on manufacturing and quality control arrangements',
      detail:
        'BIS may inspect the factory and quality control arrangements before grant. Keep your notes factual and ready for that review.',
      schemeId: 'product-certification',
    });
    addChecklistItem(items, {
      id: 'pc-mark-conditions',
      label: 'Read the Standard Mark conditions and surveillance duties',
      detail:
        'A licence holder must follow the conditions for use of the Standard Mark and cooperate with BIS surveillance. Confirm the current conditions with BIS.',
      schemeId: 'product-certification',
    });
  }

  if (ids.has('crs')) {
    addChecklistItem(items, {
      id: 'crs-notification',
      label: 'Check whether your product is notified under CRS',
      detail:
        'Use the official BIS Scheme II page and the CRS portal to check the notified product list, amendments, and applicable Indian Standard.',
      schemeId: 'crs',
    });
    addChecklistItem(items, {
      id: 'crs-test-report',
      label: 'Keep the CRS test report ready',
      detail:
        'For a covered product, arrange testing at a BIS recognised laboratory for the applicable Indian Standard.',
      schemeId: 'crs',
    });
    addChecklistItem(items, {
      id: 'crs-application-details',
      label: 'Collect the test report and application details',
      detail:
        'Submit the test report and application through the official CRS process. Confirm current requirements on the official BIS pages.',
      schemeId: 'crs',
    });
    addChecklistItem(items, {
      id: 'crs-conformity',
      label: 'Plan how you will keep the product in conformity',
      detail:
        'A registered manufacturer must keep the product in conformity and follow the conditions of the scheme.',
      schemeId: 'crs',
    });
  }

  if (ids.has('hallmarking')) {
    addChecklistItem(items, {
      id: 'hm-centre',
      label: 'Find a BIS-recognised Assaying and Hallmarking Centre',
      detail:
        'Check the current list of recognised centres. Confirm charges and availability with the centre; they are set by the centre and official BIS guidelines.',
      schemeId: 'hallmarking',
    });
    addChecklistItem(items, {
      id: 'hm-jeweller-registration',
      label: 'Check the current BIS jeweller registration procedure',
      detail:
        'Jewellers who sell hallmarked gold or silver jewellery and artefacts can register with BIS through the online portal. Keep your registration details ready if this applies to you.',
      schemeId: 'hallmarking',
    });
    addChecklistItem(items, {
      id: 'hm-invoice',
      label: 'Keep invoices and check hallmarking details',
      detail:
        'Keep the invoice and check the hallmarking details on the article. Use BIS complaint channels if a hallmarked article does not match its declared purity.',
      schemeId: 'hallmarking',
    });
  }

  if (ids.has('fmcs')) {
    addChecklistItem(items, {
      id: 'fmcs-scope',
      label: 'Confirm the current FMCS scope, eligibility, and process',
      detail:
        'The original guide does not list FMCS eligibility, documents, or steps. Check the official BIS website or contact the concerned BIS office.',
      schemeId: 'fmcs',
    });
    addChecklistItem(items, {
      id: 'fmcs-overseas-details',
      label: 'Prepare details of the overseas manufacturing arrangements',
      detail:
        'Note the overseas manufacturing location and the manufacturing and quality control arrangements that BIS may review under the scheme.',
      schemeId: 'fmcs',
    });
    addChecklistItem(items, {
      id: 'fmcs-application',
      label: 'Check the official FMCS application and inspection route',
      detail:
        'Confirm the current application route and whether a factory inspection applies before grant.',
      schemeId: 'fmcs',
    });
  }

  if (input.certificationStatus === 'testing-done') {
    addChecklistItem(items, {
      id: 'status-testing-done',
      label: 'Keep your existing test report ready',
      detail:
        'Confirm that the laboratory is accepted for the specific standard and scheme before you rely on the report.',
    });
  } else if (input.certificationStatus === 'licence-or-registration') {
    addChecklistItem(items, {
      id: 'status-licence',
      label: 'Keep your current licence or registration details ready',
      detail:
        'Keep a record of the licence or registration, its conditions, and the product and location it covers. Plan for surveillance and the current renewal rules.',
    });
  } else if (input.certificationStatus === 'unsure') {
    addChecklistItem(items, {
      id: 'status-unsure',
      label: 'List any licence, registration, or test report you already hold',
      detail:
        'Note the product and location each document covers. If you do not have any, confirm this before you apply.',
    });
  }

  return items;
}

function buildLinks(schemes: GuidanceScheme[]): GuidanceLink[] {
  const links: GuidanceLink[] = [BASE_LINKS.bisHome];
  const ids = new Set(schemes.map((item) => item.id));
  if (schemes.length > 0) links.push(BASE_LINKS.standardsPortal);
  if (ids.has('product-certification') || ids.has('fmcs')) {
    links.push(BASE_LINKS.productOverview, BASE_LINKS.productProcess);
  }
  if (ids.has('crs')) links.push(BASE_LINKS.crsScheme, BASE_LINKS.crsPortal);
  if (ids.has('hallmarking')) links.push(BASE_LINKS.hallmarking, BASE_LINKS.complaints, BASE_LINKS.manakOnline);
  if (schemes.length > 0) links.push(BASE_LINKS.labs);
  const seen = new Set<string>();
  return links.filter((link) => {
    if (seen.has(link.url)) return false;
    seen.add(link.url);
    return true;
  });
}

function buildGuideReferences(
  schemes: GuidanceScheme[],
  includesStandards: boolean,
): GuidanceGuideReference[] {
  const slugs: string[] = [];
  const ids = new Set(schemes.map((item) => item.id));
  if (ids.has('product-certification')) slugs.push('product-certification', 'isi-mark');
  if (ids.has('crs')) slugs.push('compulsory-registration-scheme');
  if (ids.has('hallmarking')) slugs.push('hallmarking', 'consumer-complaints');
  if (ids.has('fmcs')) slugs.push('product-certification');
  if (schemes.length > 0) slugs.push('testing-and-laboratory-services');
  if (includesStandards) slugs.push('indian-standards');
  return Array.from(new Set(slugs)).map((slug) => ({
    slug,
    title: GUIDE_REFERENCES[slug].title,
    url: GUIDE_REFERENCES[slug].url,
  }));
}

function normalizeNeeds(needs: GuidanceNeed[]): GuidanceNeed[] {
  const valid = new Set<GuidanceNeed>(ALL_GUIDANCE_NEEDS);
  const out = needs.filter((need) => valid.has(need));
  return Array.from(new Set(out));
}

export function wantsGuidanceNeed(needs: GuidanceNeed[], need: GuidanceNeed): boolean {
  const normalized = normalizeNeeds(needs);
  return normalized.length === 0 || normalized.includes(need);
}

export function generateGuidance(
  rawInput: GuidanceInput,
  standards: CatalogueStandardLike[],
): GuidanceResult {
  const input: GuidanceInput = {
    productName: rawInput.productName.trim().replace(/\s+/g, ' '),
    productCategory: rawInput.productCategory,
    entityRole: rawInput.entityRole,
    intendedMarket: rawInput.intendedMarket,
    certificationStatus: rawInput.certificationStatus,
    guidanceNeeds: normalizeNeeds(rawInput.guidanceNeeds),
  };
  const reasons: string[] = [];
  if (input.productName.length < 2) {
    reasons.push('Enter a product name with at least 2 characters.');
  }

  const schemes = selectSchemes(input);
  if (input.intendedMarket === 'outside-india') {
    reasons.push(
      'The original guides cover Indian BIS schemes. This wizard does not have verified information about certification requirements for markets outside India.',
    );
  } else if (input.intendedMarket === 'unsure') {
    reasons.push(
      'Confirm the intended market. This wizard can show potential Indian BIS routes only when the intended market is India.',
    );
  }
  if (input.intendedMarket === 'india') {
    if (input.entityRole === 'importer') {
      reasons.push(
        'The original guides do not describe a separate BIS application route for importers. Confirm your role and duties with BIS before you rely on a route.',
      );
    } else if (input.entityRole === 'retailer' && input.productCategory !== 'jewellery-precious-metals') {
      reasons.push(
        'The original guides describe Product Certification and CRS registration for manufacturers, and Hallmarking for gold and silver jewellery. They do not give a separate certification route for retailers of other products.',
      );
    } else if (input.productCategory === 'other-unsure') {
      reasons.push(
        'Choose a broad product area. The wizard does not infer a certification scheme from a product name alone.',
      );
    }
  }
  if (
    input.intendedMarket === 'india' &&
    input.entityRole !== 'importer' &&
    input.productCategory !== 'other-unsure' &&
    schemes.length === 0
  ) {
    reasons.push(
      'No potentially applicable scheme is supported by the verified guides for this combination. Check the official BIS website or ask the AI Assistant for a general explanation.',
    );
  }

  const standardsForGuidance =
    reasons.some((reason) => reason.includes('intended market')) || input.intendedMarket !== 'india'
      ? []
      : selectCatalogueStandards(input, standards);
  const uniqueReasons = Array.from(new Set(reasons));
  const sufficient = uniqueReasons.length === 0 && schemes.length > 0;
  const steps = buildSteps(schemes);
  const checklist = buildChecklist(input, schemes);
  const links = buildLinks(schemes);
  const includesStandards = wantsGuidanceNeed(input.guidanceNeeds, 'standards');

  const summary = sufficient
    ? `Potentially relevant routes for ${input.productName}: ${schemes.map((item) => item.shortName).join(', ')}. These routes are options to verify with BIS, not a decision that any scheme applies or is mandatory for your product.`
    : 'The wizard could not identify a supported route from the information given. It has not guessed a scheme and has not decided legal compliance. Check the official BIS website or ask the AI Assistant for general educational information.';

  return {
    sufficient,
    insufficientReasons: uniqueReasons,
    summary,
    schemes,
    standards: standardsForGuidance,
    standardsNotice: LIMITED_CATALOGUE_GUIDANCE_NOTICE,
    steps,
    checklist,
    links,
    limitations: GUIDANCE_LIMITATIONS,
    confirmationItems: GUIDANCE_CONFIRMATION_ITEMS,
    guideReferences: buildGuideReferences(schemes, includesStandards),
  };
}

export function emptyGuidanceInput(): GuidanceInput {
  return {
    productName: '',
    productCategory: 'other-unsure',
    entityRole: 'manufacturer',
    intendedMarket: 'india',
    certificationStatus: 'not-started',
    guidanceNeeds: [...ALL_GUIDANCE_NEEDS],
  };
}

export function validateGuidanceStep(input: GuidanceInput, step: 1 | 2 | 3): string | null {
  if (step === 1) {
    if (input.productName.trim().length < 2) return 'Enter a product name with at least 2 characters.';
    if (!PRODUCT_CATEGORY_OPTIONS.some((item) => item.id === input.productCategory)) {
      return 'Choose a broad product category.';
    }
    return null;
  }
  if (step === 2) {
    if (!ENTITY_ROLE_OPTIONS.some((item) => item.id === input.entityRole)) return 'Choose your role.';
    if (!INTENDED_MARKET_OPTIONS.some((item) => item.id === input.intendedMarket)) {
      return 'Choose the intended market.';
    }
    return null;
  }
  if (!CERTIFICATION_STATUS_OPTIONS.some((item) => item.id === input.certificationStatus)) {
    return 'Choose your existing certification status.';
  }
  if (input.guidanceNeeds.length === 0) return 'Choose at least one guidance requirement.';
  return null;
}

export function checklistProgressCount(
  checklist: Pick<GuidanceChecklistItem, 'id'>[],
  progress: Record<string, boolean>,
): number {
  return checklist.reduce((total, item) => total + (progress[item.id] ? 1 : 0), 0);
}

export function labelForProductCategory(id: ProductCategoryId): string {
  return PRODUCT_CATEGORY_OPTIONS.find((item) => item.id === id)?.label ?? 'Other / not sure';
}

export function labelForEntityRole(id: EntityRole): string {
  return ENTITY_ROLE_OPTIONS.find((item) => item.id === id)?.label ?? id;
}

export function labelForIntendedMarket(id: IntendedMarket): string {
  return INTENDED_MARKET_OPTIONS.find((item) => item.id === id)?.label ?? id;
}

export function labelForCertificationStatus(id: CertificationStatus): string {
  return CERTIFICATION_STATUS_OPTIONS.find((item) => item.id === id)?.label ?? id;
}
