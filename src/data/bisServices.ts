import {
  OFFICIAL_BIS_LINKS,
  ORIGINAL_GUIDE_REFERENCES,
  type GuidanceLink,
} from '../lib/certificationGuidance.ts';

/**
 * Official BIS service directory.
 *
 * Links point to official BIS pages or portals named in the BIS SmartAssist original
 * guides. BIS SmartAssist actions stay inside this app. BIS SmartAssist does not submit
 * applications, collect payments, verify licences, or file complaints.
 */

export type BisServiceId =
  | 'product-certification'
  | 'crs'
  | 'hallmarking'
  | 'standards-discovery'
  | 'testing-laboratory-services'
  | 'consumer-complaints';

export interface BisServiceAction {
  label: string;
  to: string;
  description: string;
}

export interface BisService {
  id: BisServiceId;
  name: string;
  shortName: string;
  purpose: string;
  explanation: string[];
  confirmOnOfficialPage: string[];
  links: GuidanceLink[];
  actions: BisServiceAction[];
}

function assistantAction(label: string, question: string, description: string): BisServiceAction {
  return {
    label,
    to: `/app/assistant?q=${encodeURIComponent(question)}`,
    description,
  };
}

const STANDARDS_FORMULATION_LINK: GuidanceLink = {
  label: 'Indian Standards formulation overview',
  url: ORIGINAL_GUIDE_REFERENCES['indian-standards'].url,
  note: 'Official BIS page on how Indian Standards are prepared, reviewed, and revised.',
};

export const BIS_SERVICES: BisService[] = [
  {
    id: 'product-certification',
    name: 'Product Certification (ISI Mark)',
    shortName: 'Product Certification',
    purpose: 'Grant a licence to use the BIS Standard Mark, commonly called the ISI mark, for products covered by the scheme.',
    explanation: [
      'Product certification is a conformity assessment process. BIS checks that a product meets the relevant Indian Standard and that the manufacturer can keep producing conforming goods.',
      'BIS product certification is generally voluntary. The Central Government can require compliance with an Indian Standard for certain products through Quality Control Orders. Check the current order and product list on the official BIS pages.',
      'The original guide describes testing, application through the official BIS online system, review, possible factory inspection, grant, and surveillance after grant. It does not state fees, timelines, or product-specific requirements.',
    ],
    confirmOnOfficialPage: [
      'Whether your exact product is covered by a current Quality Control Order or product certification scheme.',
      'The current application route, forms, fees, inspection steps, and Standard Mark conditions.',
    ],
    links: [
      OFFICIAL_BIS_LINKS.productOverview,
      OFFICIAL_BIS_LINKS.productProcess,
      OFFICIAL_BIS_LINKS.labs,
    ],
    actions: [
      {
        label: 'Open Certification Guidance',
        to: '/app/certification',
        description: 'Generate potential routes, catalogue records to review, and a preparation checklist.',
      },
      {
        label: 'Search the limited standards catalogue',
        to: '/app/standards',
        description: 'Find catalogue records by IS number, title, category, or keyword.',
      },
      assistantAction(
        'Ask AI about Product Certification',
        'What is BIS product certification and how does the ISI mark licence work?',
        'Read a general explanation based on the original guides and indexed sources.',
      ),
    ],
  },
  {
    id: 'crs',
    name: 'Compulsory Registration Scheme (CRS)',
    shortName: 'CRS',
    purpose: 'Register notified electronics and IT goods after testing, through a declaration of conformity supported by a test report.',
    explanation: [
      'The Compulsory Registration Scheme is a BIS registration scheme for notified electronics and information technology goods. It is also called Scheme II (Registration Scheme).',
      'For a covered product, the manufacturer arranges testing at a BIS recognised laboratory for the applicable Indian Standard. The test report and application go through the official CRS process. BIS reviews the submission and may grant registration.',
      'CRS is different from an ISI Mark licence. It is a registration scheme based on a declaration of conformity supported by testing. Check the current notification for your exact product before you apply.',
    ],
    confirmOnOfficialPage: [
      'Whether your exact product is in the current notified product list and which Indian Standard applies.',
      'Current amendments, the official CRS application route, and the conditions of registration.',
    ],
    links: [OFFICIAL_BIS_LINKS.crsScheme, OFFICIAL_BIS_LINKS.crsPortal, OFFICIAL_BIS_LINKS.labs],
    actions: [
      {
        label: 'Open CRS guidance with Electronics preselected',
        to: '/app/certification?category=electronics-it',
        description: 'Start the guidance wizard with the Electronics and IT category already selected.',
      },
      {
        label: 'Open the Electronics and IT guide',
        to: '/app/guides?industry=electronics-it',
        description: 'See the industry overview, related catalogue records, and preparation steps.',
      },
      assistantAction(
        'Ask AI about CRS',
        'What is the Compulsory Registration Scheme (CRS) for electronics and IT goods?',
        'Read a general explanation based on the original guides and indexed sources.',
      ),
    ],
  },
  {
    id: 'hallmarking',
    name: 'Hallmarking',
    shortName: 'Hallmarking',
    purpose: 'Check and record the precious metal content of gold and silver jewellery and artefacts through a recognised centre.',
    explanation: [
      'Hallmarking checks and records how much precious metal an article contains. The hallmark shows the purity or fineness of the article. In India, BIS operates the Hallmarking Scheme for gold and silver jewellery and artefacts.',
      'Hallmarking is carried out at Assaying and Hallmarking Centres recognised by BIS. These centres test the precious metal content and apply the hallmark. Charges and availability are set by the centre and official BIS guidelines.',
      'Jewellers who sell hallmarked gold or silver jewellery and artefacts can register with BIS through the online portal. The rules for mandatory hallmarking and any exemptions come from government orders and BIS regulations.',
    ],
    confirmOnOfficialPage: [
      'Current hallmarking rules, purity requirements, and any exemptions for your article.',
      'The current list of recognised Assaying and Hallmarking Centres and jeweller registration procedure.',
    ],
    links: [OFFICIAL_BIS_LINKS.hallmarking, OFFICIAL_BIS_LINKS.complaints],
    actions: [
      {
        label: 'Open Hallmarking guidance with Jewellery preselected',
        to: '/app/certification?category=jewellery-precious-metals',
        description: 'Start the guidance wizard with the jewellery category already selected.',
      },
      {
        label: 'Open the Jewellery and Precious Metals guide',
        to: '/app/guides?industry=jewellery-precious-metals',
        description: 'See the industry overview, related catalogue records, and preparation steps.',
      },
      assistantAction(
        'Ask AI about Hallmarking',
        'How does hallmarking work for gold and silver jewellery?',
        'Read a general explanation based on the original guides and indexed sources.',
      ),
    ],
  },
  {
    id: 'standards-discovery',
    name: 'Standards discovery',
    shortName: 'Standards discovery',
    purpose: 'Find Indian Standards and check their details on official BIS standards services.',
    explanation: [
      'Indian Standards are technical documents published by BIS. They set out requirements, test methods, or guidance for products, processes, systems, or services.',
      'The standards formulation process starts with a proposal or recognised need. Technical committees prepare drafts with inputs from producers, consumers, scientists, and other stakeholders. Standards are reviewed and revised over time.',
      'BIS SmartAssist provides a limited verified catalogue of published metadata records for search and comparison. It is not the complete BIS database. Access conditions, prices, versions, and amendments are shown on the official BIS Standards Portal.',
    ],
    confirmOnOfficialPage: [
      'The current version, amendments, availability, and access conditions for an Indian Standard.',
      'The official standard text. BIS SmartAssist catalogue summaries do not reproduce standard requirements.',
    ],
    links: [OFFICIAL_BIS_LINKS.standardsPortal, STANDARDS_FORMULATION_LINK],
    actions: [
      {
        label: 'Search the limited standards catalogue',
        to: '/app/standards',
        description: 'Search published metadata records and open each official BIS reference link.',
      },
      {
        label: 'Compare catalogue records',
        to: '/app/compare',
        description: 'View verified metadata for up to three records side by side.',
      },
      {
        label: 'Browse Industry Guides',
        to: '/app/guides',
        description: 'See catalogue records grouped for six broad industries.',
      },
      assistantAction(
        'Ask AI about Indian Standards',
        'How are Indian Standards formulated, reviewed, and revised?',
        'Read a general explanation based on the original guides and indexed sources.',
      ),
    ],
  },
  {
    id: 'testing-laboratory-services',
    name: 'Testing and Laboratory Services',
    shortName: 'Testing and laboratories',
    purpose: 'Test products against the relevant Indian Standard and support conformity assessment and surveillance.',
    explanation: [
      'BIS conformity assessment schemes depend on product testing against the relevant Indian Standard. Testing checks whether a product meets the standard requirements and supports surveillance of certified products and registered manufacturers.',
      'BIS operates its own network of laboratories and also uses BIS recognised and empanelled laboratories for testing under its schemes. Test facilities and charges are published through official BIS laboratory information.',
      'Always confirm that the laboratory is accepted for the specific standard and scheme before you pay for tests. BIS also runs a Laboratory Recognition Scheme for laboratories that meet the scheme requirements.',
    ],
    confirmOnOfficialPage: [
      'Which BIS, recognised, or empanelled laboratories are accepted for your specific standard and scheme.',
      'Current test facilities, charges, and the current Laboratory Recognition Scheme documents.',
    ],
    links: [OFFICIAL_BIS_LINKS.labs, OFFICIAL_BIS_LINKS.bisHome],
    actions: [
      {
        label: 'Find standards to review',
        to: '/app/standards',
        description: 'Open published catalogue records and their official BIS reference pages.',
      },
      {
        label: 'Open Certification Guidance',
        to: '/app/certification',
        description: 'See general testing and preparation steps for a potential route.',
      },
      assistantAction(
        'Ask AI about testing and laboratories',
        'How do BIS laboratories and recognised laboratories support testing under BIS schemes?',
        'Read a general explanation based on the original guides and indexed sources.',
      ),
    ],
  },
  {
    id: 'consumer-complaints',
    name: 'Consumer Complaints',
    shortName: 'Consumer Complaints',
    purpose: 'Report quality problems with certified products, misuse of the BIS Standard Mark, or related consumer issues through official channels.',
    explanation: [
      'BIS accepts complaints about the quality of BIS certified products, including products under the Compulsory Registration Scheme and hallmarked articles where applicable. It also handles complaints about misuse of the BIS Standard Mark, violation of a Quality Control Order, misleading claims of conformity, and issues with BIS services.',
      'The original guide names several channels: the BIS Standard Promotion Portal on manakonline.in, the BIS CARE mobile application, the Public Grievance Officer at a regional or branch office, the email complaints@bis.gov.in, and the Head of the Complaints Management and Enforcement Department at BIS headquarters.',
      'The guide does not promise any outcome or timeline. Use the official Consumer Protection page to confirm current channels and contact details before you send a complaint.',
    ],
    confirmOnOfficialPage: [
      'The current complaint channels and contact details. BIS SmartAssist does not submit complaints.',
      'The information to keep ready, including purchase details, licence or registration number if shown, and the product or packaging.',
    ],
    links: [OFFICIAL_BIS_LINKS.complaints, OFFICIAL_BIS_LINKS.manakOnline],
    actions: [
      assistantAction(
        'Ask AI about complaint channels',
        'How can I file a consumer complaint with BIS about a certified product or a misuse of the BIS Standard Mark?',
        'Read a general explanation based on the original guides and indexed sources.',
      ),
      {
        label: 'Open the Consumer Products guide',
        to: '/app/guides?industry=consumer-products',
        description: 'See general preparation steps and catalogue records for consumer products.',
      },
      {
        label: 'Find related standards',
        to: '/app/standards',
        description: 'Look up catalogue records and open official BIS reference pages.',
      },
    ],
  },
];

export function getBisService(id: string | null | undefined): BisService {
  return BIS_SERVICES.find((service) => service.id === id) ?? BIS_SERVICES[0];
}
