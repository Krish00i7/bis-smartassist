import {
  OFFICIAL_BIS_LINKS,
  ORIGINAL_GUIDE_REFERENCES,
  type CatalogueStandardLike,
  type GuidanceLink,
  type ProductCategoryId,
} from './certificationGuidance.ts';

/**
 * Educational industry guide content written by BIS SmartAssist.
 *
 * Every route and preparation step below comes from the original BIS SmartAssist
 * guides in content/original-guides.json. Catalogue records are matched by
 * broad category only. A match is a record to review, not a decision that a
 * standard or scheme applies.
 */

export type IndustryGuideId = Exclude<ProductCategoryId, 'other-unsure'>;

export interface IndustryRoute {
  id: string;
  name: string;
  onlyIf?: string;
  summary: string;
  guideTitle: string;
  guideUrl: string;
}

export interface IndustryPrepStep {
  title: string;
  detail: string;
  sourceGuide: string;
}

export interface IndustryGuide {
  id: IndustryGuideId;
  slug: string;
  name: string;
  tagline: string;
  overview: string;
  catalogueCategory: 'Electronics & IT' | 'Construction & Materials' | 'Food Products' | 'Electrical Equipment' | 'Consumer Products';
  catalogueNote?: string;
  matchesJewelleryRecordsOnly?: boolean;
  routes: IndustryRoute[];
  prepSteps: IndustryPrepStep[];
  links: GuidanceLink[];
}

export const OVERSEAS_MANUFACTURER_NOTE =
  'Manufacturers located outside India: the Product Certification guide describes the Foreign Manufacturers Certification Scheme (FMCS) at a high level. Use Certification Guidance to see this limited route and confirm current details with BIS.';

function route(
  id: string,
  name: string,
  summary: string,
  guideTitle: string,
  guideUrl: string,
  onlyIf?: string,
): IndustryRoute {
  return { id, name, onlyIf, summary, guideTitle, guideUrl };
}

const PRODUCT_CERTIFICATION_ROUTE = (summary: string, onlyIf?: string) =>
  route(
    'product-certification',
    'Product Certification (ISI Mark licence)',
    summary,
    ORIGINAL_GUIDE_REFERENCES['product-certification'].title,
    ORIGINAL_GUIDE_REFERENCES['product-certification'].url,
    onlyIf,
  );

const CRS_ROUTE = (summary: string, onlyIf?: string) =>
  route(
    'crs',
    'Compulsory Registration Scheme (CRS)',
    summary,
    ORIGINAL_GUIDE_REFERENCES['compulsory-registration-scheme'].title,
    ORIGINAL_GUIDE_REFERENCES['compulsory-registration-scheme'].url,
    onlyIf,
  );

const HALLMARKING_ROUTE = (summary: string, onlyIf?: string) =>
  route(
    'hallmarking',
    'Hallmarking',
    summary,
    ORIGINAL_GUIDE_REFERENCES.hallmarking.title,
    ORIGINAL_GUIDE_REFERENCES.hallmarking.url,
    onlyIf,
  );

export const INDUSTRY_GUIDES: IndustryGuide[] = [
  {
    id: 'electronics-it',
    slug: 'electronics-it',
    name: 'Electronics and IT',
    tagline: 'Consumer electronics, IT goods, hardware, and components.',
    overview:
      'Electronics and IT products range from consumer devices and IT hardware to components such as lithium batteries. The original guides describe two main routes for manufacturers: the Compulsory Registration Scheme (CRS) for notified electronics and IT goods, and Product Certification (ISI Mark) where a product is covered by that scheme. Testing against the applicable Indian Standard and checking current notifications are common first steps. The catalogue records below are listed in the Electronics and IT category. A broad category match does not show that a standard applies to a specific product.',
    catalogueCategory: 'Electronics & IT',
    routes: [
      CRS_ROUTE(
        'The CRS guide covers notified electronics and IT goods. CRS is a registration scheme based on a declaration of conformity supported by testing at a BIS recognised laboratory. It is different from an ISI Mark licence.',
        'Only if the product is in the current notified list. Check the official Scheme II page and CRS portal.',
      ),
      PRODUCT_CERTIFICATION_ROUTE(
        'The Product Certification guide describes testing, application through the official BIS system, possible factory inspection, grant of an ISI Mark licence, and surveillance. Product certification is generally voluntary unless a Quality Control Order requires compliance.',
      ),
    ],
    prepSteps: [
      {
        title: 'Check the current notification or Quality Control Order',
        detail:
          'Confirm whether your exact product is notified under CRS or covered by a current Quality Control Order. Check the official BIS pages for the notified product list and amendments.',
        sourceGuide: 'CRS and Product Certification guides',
      },
      {
        title: 'Identify the Indian Standard and the route to confirm',
        detail:
          'Use the official BIS pages and the catalogue records below to identify records for review. Do not rely on the broad industry name alone.',
        sourceGuide: 'Indian Standards and CRS guides',
      },
      {
        title: 'Confirm laboratory acceptance and arrange testing',
        detail:
          'For a covered product, arrange testing at a BIS recognised laboratory for CRS, or at a BIS or BIS recognised or empanelled laboratory as applicable for Product Certification. Confirm that the laboratory is accepted for the specific standard and scheme.',
        sourceGuide: 'Testing and Laboratory Services guide',
      },
      {
        title: 'Prepare application details and check current official rules',
        detail:
          'The guides describe an online application, review, and possible factory inspection. Check current forms, fees, timelines, and conditions on the official pages before you apply.',
        sourceGuide: 'Product Certification and ISI Mark guides',
      },
    ],
    links: [
      OFFICIAL_BIS_LINKS.crsScheme,
      OFFICIAL_BIS_LINKS.crsPortal,
      OFFICIAL_BIS_LINKS.productOverview,
      OFFICIAL_BIS_LINKS.productProcess,
      OFFICIAL_BIS_LINKS.standardsPortal,
      OFFICIAL_BIS_LINKS.labs,
      OFFICIAL_BIS_LINKS.bisHome,
    ],
  },
  {
    id: 'construction-materials',
    slug: 'construction-materials',
    name: 'Construction and Materials',
    tagline: 'Cement, concrete, steel reinforcement, and building materials.',
    overview:
      'Construction and building materials affect safety, durability, and consistency in every structure. The original guides describe Product Certification for covered products, with testing and review by BIS. Some construction products can be covered by Quality Control Orders, so checking the current order and product list is an important first step. The catalogue records below are listed in the Construction and Materials category. They are starting points for review, not a statement that a standard applies to your product.',
    catalogueCategory: 'Construction & Materials',
    routes: [
      PRODUCT_CERTIFICATION_ROUTE(
        'The Product Certification guide describes conformity assessment and the BIS Standard Mark (ISI mark) licence. A quality control system and possible factory inspection are part of the route. Some products may be covered by a Quality Control Order, so check current requirements.',
      ),
    ],
    prepSteps: [
      {
        title: 'Check current Quality Control Orders for the product',
        detail:
          'Confirm whether your exact product is covered by a current Quality Control Order or other mandatory requirement. The original guides do not list covered products or current orders.',
        sourceGuide: 'Product Certification guide',
      },
      {
        title: 'Identify the Indian Standard and certification scheme',
        detail:
          'Use the official BIS pages and the catalogue records below to identify records for review. The exact standard, version, and amendments must be checked with BIS.',
        sourceGuide: 'Product Certification guide',
      },
      {
        title: 'Confirm test facilities and arrange product testing',
        detail:
          'Get the product tested for the applicable Indian Standard at a BIS laboratory, or a BIS recognised or empanelled laboratory as applicable. Confirm the laboratory is accepted for your standard and scheme.',
        sourceGuide: 'Testing and Laboratory Services guide',
      },
      {
        title: 'Prepare application notes and check official fees',
        detail:
          'Keep product details, manufacturing location, test reports, and notes on quality control arrangements ready. Check current forms, fees, timelines, and inspection steps on the official BIS pages.',
        sourceGuide: 'Product Certification and ISI Mark guides',
      },
    ],
    links: [
      OFFICIAL_BIS_LINKS.productOverview,
      OFFICIAL_BIS_LINKS.productProcess,
      OFFICIAL_BIS_LINKS.standardsPortal,
      OFFICIAL_BIS_LINKS.labs,
      OFFICIAL_BIS_LINKS.complaints,
      OFFICIAL_BIS_LINKS.bisHome,
    ],
  },
  {
    id: 'food-products',
    slug: 'food-products',
    name: 'Food Products',
    tagline: 'Packaged foods, drinking water, beverages, and ingredients.',
    overview:
      'Food products need attention to safety, shelf life, packaging, and labelling. The original guides do not give product-specific food rules, but they describe how Product Certification works for products covered by an Indian Standard and how testing supports conformity. Some food products can be covered by Quality Control Orders. Check the current order, standard, and labelling rules on official BIS and government pages before you act. The catalogue records below are listed in the Food Products category and are only records to review.',
    catalogueCategory: 'Food Products',
    routes: [
      PRODUCT_CERTIFICATION_ROUTE(
        'The Product Certification guide describes testing, application through the official BIS system, possible factory inspection, and an ISI Mark licence for covered products. Product certification is generally voluntary unless a Quality Control Order requires compliance.',
      ),
    ],
    prepSteps: [
      {
        title: 'Check current food product orders and notifications',
        detail:
          'Confirm whether your exact product is covered by a Quality Control Order or another current requirement. Also check the current labelling and packaging rules on official sources.',
        sourceGuide: 'Product Certification guide',
      },
      {
        title: 'Identify the Indian Standard for review',
        detail:
          'Use the official BIS pages and the catalogue records below to find records for review. The original guides do not state product-specific standards or technical limits.',
        sourceGuide: 'Indian Standards guide',
      },
      {
        title: 'Confirm laboratory acceptance for food testing',
        detail:
          'Arrange testing at a BIS laboratory, or a BIS recognised or empanelled laboratory as applicable, for the relevant Indian Standard. Confirm that the laboratory is accepted for your specific standard and scheme.',
        sourceGuide: 'Testing and Laboratory Services guide',
      },
      {
        title: 'Prepare product and manufacturing details',
        detail:
          'Keep the product name, type, manufacturing location, test report, and quality control notes ready. Check the current application route, forms, fees, and timelines on the official BIS pages.',
        sourceGuide: 'Product Certification and ISI Mark guides',
      },
    ],
    links: [
      OFFICIAL_BIS_LINKS.productOverview,
      OFFICIAL_BIS_LINKS.productProcess,
      OFFICIAL_BIS_LINKS.standardsPortal,
      OFFICIAL_BIS_LINKS.labs,
      OFFICIAL_BIS_LINKS.complaints,
      OFFICIAL_BIS_LINKS.bisHome,
    ],
  },
  {
    id: 'electrical-equipment',
    slug: 'electrical-equipment',
    name: 'Electrical Equipment',
    tagline: 'Household appliances, cables, cords, and electrical products.',
    overview:
      'Electrical equipment covers a wide range of household, commercial, and industrial products. The original guides describe Product Certification and the ISI Mark licence for covered products, with testing against the applicable Indian Standard. Some electrical or electronic products can also fall under a separate compulsory order or registration route. Check the current notification for your exact product. The catalogue records below are listed in the Electrical Equipment category and are only records to review.',
    catalogueCategory: 'Electrical Equipment',
    routes: [
      PRODUCT_CERTIFICATION_ROUTE(
        'The Product Certification guide covers conformity assessment, testing, possible factory inspection, grant of an ISI Mark licence, and surveillance. Some products may be covered by a Quality Control Order or another current notification.',
      ),
    ],
    prepSteps: [
      {
        title: 'Confirm the current route for the exact product',
        detail:
          'Check current Quality Control Orders and notifications on official BIS pages. Some electrical or electronic products may have a separate compulsory route; this guide does not decide that for you.',
        sourceGuide: 'Product Certification and CRS guides',
      },
      {
        title: 'Identify the Indian Standard and scheme',
        detail:
          'Use the official BIS pages and the catalogue records below to find records for review. Confirm the current standard, amendments, and scheme with BIS.',
        sourceGuide: 'Indian Standards and Product Certification guides',
      },
      {
        title: 'Confirm laboratory acceptance and arrange testing',
        detail:
          'Get the product tested for the applicable Indian Standard at a BIS laboratory, or a BIS recognised or empanelled laboratory as applicable. Confirm the laboratory is accepted for your standard and scheme.',
        sourceGuide: 'Testing and Laboratory Services guide',
      },
      {
        title: 'Prepare application and quality control details',
        detail:
          'Keep product specifications, manufacturing location, test reports, and quality control notes ready. Check current forms, fees, timelines, and inspection steps on the official BIS pages.',
        sourceGuide: 'Product Certification and ISI Mark guides',
      },
    ],
    links: [
      OFFICIAL_BIS_LINKS.productOverview,
      OFFICIAL_BIS_LINKS.productProcess,
      OFFICIAL_BIS_LINKS.standardsPortal,
      OFFICIAL_BIS_LINKS.labs,
      OFFICIAL_BIS_LINKS.complaints,
      OFFICIAL_BIS_LINKS.bisHome,
    ],
  },
  {
    id: 'consumer-products',
    slug: 'consumer-products',
    name: 'Consumer Products',
    tagline: 'Toys, household goods, and other everyday products.',
    overview:
      'Consumer products cover a wide range of goods such as toys, household items, and personal products. The original guides describe Product Certification for covered products. Some products also have a conditional route: gold and silver jewellery and artefacts use Hallmarking, and notified electronics or IT goods use CRS. Start with the exact product and check current orders. The catalogue records below are listed in the Consumer Products category and are only records to review.',
    catalogueCategory: 'Consumer Products',
    routes: [
      PRODUCT_CERTIFICATION_ROUTE(
        'The Product Certification guide describes testing, application through the official BIS system, possible factory inspection, and an ISI Mark licence for products covered by the scheme. Check whether a Quality Control Order applies to your product.',
      ),
      HALLMARKING_ROUTE(
        'The Hallmarking guide covers gold and silver jewellery and artefacts, recognised Assaying and Hallmarking Centres, and jeweller registration. It does not cover other consumer products.',
        'Only for gold or silver jewellery and artefacts. Use the Jewellery and Precious Metals guide for this route.',
      ),
      CRS_ROUTE(
        'The CRS guide covers notified electronics and IT goods. CRS is a registration scheme based on a declaration of conformity supported by testing.',
        'Only if the product is a notified electronics or IT good. Use the Electronics and IT guide for this route.',
      ),
    ],
    prepSteps: [
      {
        title: 'Check whether the product has a specific compulsory route',
        detail:
          'Confirm the current Quality Control Order or notification for the exact product. Gold and silver articles need Hallmarking checks; notified electronics and IT goods need CRS checks.',
        sourceGuide: 'Product Certification, CRS, and Hallmarking guides',
      },
      {
        title: 'Identify the Indian Standard and route for review',
        detail:
          'Use the official BIS pages and the catalogue records below to find records for review. Do not rely on a broad category match as proof of applicability.',
        sourceGuide: 'Indian Standards guide',
      },
      {
        title: 'Confirm testing needs with the scheme',
        detail:
          'For Product Certification or CRS, arrange testing at a BIS laboratory or a BIS recognised or empanelled laboratory as applicable. Confirm that the laboratory is accepted for the specific standard and scheme.',
        sourceGuide: 'Testing and Laboratory Services guide',
      },
      {
        title: 'Prepare product details and check official conditions',
        detail:
          'Keep the product details, manufacturing location, test report, and quality control notes ready. Check current forms, fees, timelines, and conditions on the official BIS pages.',
        sourceGuide: 'Product Certification and ISI Mark guides',
      },
    ],
    links: [
      OFFICIAL_BIS_LINKS.productOverview,
      OFFICIAL_BIS_LINKS.productProcess,
      OFFICIAL_BIS_LINKS.standardsPortal,
      OFFICIAL_BIS_LINKS.hallmarking,
      OFFICIAL_BIS_LINKS.crsScheme,
      OFFICIAL_BIS_LINKS.complaints,
      OFFICIAL_BIS_LINKS.bisHome,
    ],
  },
  {
    id: 'jewellery-precious-metals',
    slug: 'jewellery-precious-metals',
    name: 'Jewellery and Precious Metals',
    tagline: 'Gold and silver jewellery, artefacts, fineness, and hallmarking.',
    overview:
      'Hallmarking checks and records the precious metal content of jewellery and artefacts. In India, BIS operates the Hallmarking Scheme for gold and silver jewellery and artefacts. Hallmarking is carried out at BIS-recognised Assaying and Hallmarking Centres, and jewellers who sell hallmarked articles can register with BIS. The rules for mandatory hallmarking and any exemptions come from government orders and BIS regulations. The catalogue records below are Consumer Products records whose title or description mentions gold, silver, jewellery, fineness, or marking. Review them against your article; a keyword match does not show that a standard applies.',
    catalogueCategory: 'Consumer Products',
    catalogueNote:
      'This guide shows only Consumer Products records whose title or description mentions gold, silver, jewellery, precious metal, fineness, or hallmarking.',
    matchesJewelleryRecordsOnly: true,
    routes: [
      HALLMARKING_ROUTE(
        'The Hallmarking guide covers gold and silver jewellery and artefacts, BIS-recognised Assaying and Hallmarking Centres, jeweller registration, and complaint channels. It does not state purity rules, fees, or penalties.',
      ),
    ],
    prepSteps: [
      {
        title: 'Confirm the current hallmarking rules for the article',
        detail:
          'Check the official BIS Hallmarking Overview for current rules, purity requirements, and exemptions. The BIS SmartAssist guide does not list purity rules or fees.',
        sourceGuide: 'Hallmarking guide',
      },
      {
        title: 'Use a BIS-recognised Assaying and Hallmarking Centre',
        detail:
          'Hallmarking is carried out at Assaying and Hallmarking Centres recognised by BIS. The centre tests the precious metal content and applies the hallmark. Confirm charges and availability with the centre.',
        sourceGuide: 'Hallmarking guide',
      },
      {
        title: 'Check the current jeweller registration procedure',
        detail:
          'Jewellers who sell hallmarked gold or silver jewellery and artefacts can register with BIS through the online portal. Check the current procedure and official list before you rely on a claim.',
        sourceGuide: 'Hallmarking guide',
      },
      {
        title: 'Keep records and use official complaint channels',
        detail:
          'Keep the invoice and check the hallmarking details on the article. If a hallmarked article does not match its declared purity, use the BIS complaint channels.',
        sourceGuide: 'Hallmarking and Consumer Complaints guides',
      },
    ],
    links: [
      OFFICIAL_BIS_LINKS.hallmarking,
      OFFICIAL_BIS_LINKS.standardsPortal,
      OFFICIAL_BIS_LINKS.complaints,
      OFFICIAL_BIS_LINKS.manakOnline,
      OFFICIAL_BIS_LINKS.bisHome,
    ],
  },
];

const JEWELLERY_KEYWORDS = [
  'gold',
  'silver',
  'jewellery',
  'jewelry',
  'artefact',
  'artifact',
  'fineness',
  'hallmark',
  'precious',
];

export function getIndustryGuide(slug: string | null | undefined): IndustryGuide {
  return INDUSTRY_GUIDES.find((guide) => guide.slug === slug) ?? INDUSTRY_GUIDES[0];
}

/** Selects live published catalogue records for review. Never claims applicability. */
export function selectIndustryStandards<T extends CatalogueStandardLike>(
  guide: IndustryGuide,
  standards: T[],
): T[] {
  return standards
    .filter((standard) => {
      if (standard.review_status !== 'published') return false;
      if (standard.category !== guide.catalogueCategory) return false;
      if (!guide.matchesJewelleryRecordsOnly) return true;
      const haystack = `${standard.is_number} ${standard.title} ${standard.description}`.toLowerCase();
      return JEWELLERY_KEYWORDS.some((keyword) => haystack.includes(keyword));
    })
    .slice()
    .sort((a, b) => a.is_number.localeCompare(b.is_number));
}

export function certificationPathForIndustry(guide: IndustryGuide): string {
  return `/app/certification?category=${encodeURIComponent(guide.id)}`;
}

export function industryGuidePath(guide: IndustryGuide): string {
  return `/app/guides?industry=${encodeURIComponent(guide.slug)}`;
}

export function assistantPromptForIndustry(guide: IndustryGuide): string {
  return `I need general educational guidance for the ${guide.name} industry. Use BIS SmartAssist original guides and the verified catalogue. What are potential BIS routes and preparation steps I should check with BIS? Do not decide legal compliance.`;
}

export function assistantHrefForIndustry(guide: IndustryGuide): string {
  return `/app/assistant?q=${encodeURIComponent(assistantPromptForIndustry(guide))}`;
}
