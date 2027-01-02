/**
 * ICGE hybrid standards retrieval and ranking (Milestone 10, Phase 10.3).
 *
 * Deterministic and product-aware. Candidate standards come from all
 * published catalogue records, not only the selected broad category, so a
 * product can reach a relevant record even when the user picks a less precise
 * category. Category is only a small boost. A category match alone never
 * returns a record. Unrelated records are excluded and empty results stay
 * empty.
 *
 * Each result is labelled Strong match, Conditional match or Related
 * reference. These labels describe retrieval relevance only. They do not
 * state or imply legal applicability, mandatory status or compliance.
 */

import {
  attributeDefinition,
  attributeLabel,
  categoryDefinition,
  type ProductCategoryId,
  type ProductProfile,
} from './productProfile.ts';

export interface RetrievalStandardLike {
  id: string;
  is_number: string;
  title: string;
  publication_year: number;
  category: string;
  description: string;
  standard_status: string;
  official_reference_url: string;
  last_verified_at: string | null;
  review_status: string;
}

export type RelevanceClass = 'strong' | 'conditional' | 'related';

export const RELEVANCE_LABELS: Record<RelevanceClass, string> = {
  strong: 'Strong match',
  conditional: 'Conditional match',
  related: 'Related reference',
};

export interface RetrievedStandard<T extends RetrievalStandardLike = RetrievalStandardLike> {
  standard: T;
  relevance: RelevanceClass;
  relevanceLabel: string;
  reason: string;
  matchingAttributes: string[];
  limitations: string[];
}

export interface StandardsRetrievalResult<T extends RetrievalStandardLike = RetrievalStandardLike> {
  standards: RetrievedStandard<T>[];
  /** Catalogue limitations shown when the limited catalogue has no record or has scope limits. */
  limitations: string[];
  searchedCount: number;
}

export interface RetrievalConfig {
  maxResults: number;
  genericMinScore: number;
  categoryBoost: number;
}

export const DEFAULT_RETRIEVAL_CONFIG: RetrievalConfig = {
  maxResults: 6,
  genericMinScore: 2,
  categoryBoost: 0.5,
};

export interface RetrievalInput {
  productName: string;
  productCategory: ProductCategoryId;
  profile?: ProductProfile | null;
}

export const RELEVANCE_DISCLAIMER_SENTENCE =
  'This label describes retrieval relevance only and does not show that the standard applies to your product.';

const STOP_WORDS = new Set([
  'and', 'for', 'the', 'with', 'from', 'that', 'this', 'product', 'products', 'goods', 'item', 'items',
  'standard', 'standards', 'specification', 'revision', 'part', 'section', 'indian', 'indoor', 'use',
  'used', 'similar', 'general', 'requirements', 'requirement', 'code', 'practice', 'method', 'methods',
  'testing', 'test', 'tests', 'safety', 'quality', 'other', 'than', 'made', 'their', 'them', 'containing',
  'manufacture', 'manufacturing', 'domestic', 'household', 'electric', 'electrical', 'equipment',
  'appliance', 'appliances', 'industrial', 'portable', 'rechargeable', 'application', 'applications',
  'intended', 'high', 'strength', 'grade', 'system', 'systems', 'including', 'based',
]);

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function standardText(standard: RetrievalStandardLike): string {
  return normalizeText(`${standard.is_number} ${standard.title} ${standard.description}`);
}

function titleText(standard: RetrievalStandardLike): string {
  return normalizeText(`${standard.is_number} ${standard.title}`);
}

function tokensFor(value: string): string[] {
  return Array.from(
    new Set(
      normalizeText(value)
        .split(/[^a-z0-9]+/)
        .filter((token) => token.length >= 3 && !STOP_WORDS.has(token)),
    ),
  );
}

function profileAttributeList(profile: ProductProfile | null | undefined, keys: string[]): string[] {
  if (!profile) return [];
  const out: string[] = [];
  for (const key of keys) {
    if (key !== 'batteryForm' && key !== 'batteryApplication' && key !== 'batteryChemistry' &&
        key !== 'intendedUse' && key !== 'powerSource' && key !== 'material' && key !== 'productKind' &&
        key !== 'helmetApplication') {
      continue;
    }
    const value = profile.attributes[key as keyof typeof profile.attributes];
    if (!value) continue;
    const definition = attributeDefinition(key as Parameters<typeof attributeDefinition>[0]);
    const source = profile.attributeSources[key as keyof typeof profile.attributeSources] === 'user-confirmed'
      ? 'confirmed by you'
      : 'inferred from the description';
    out.push(`${definition?.label ?? key}: ${attributeLabel(key as Parameters<typeof attributeLabel>[0], value)} (${source})`);
  }
  return out;
}

function unresolvedAttributeNotes(profile: ProductProfile | null | undefined): string[] {
  if (!profile) return [];
  const notes: string[] = [];
  for (const key of profile.missingInformation) {
    const definition = attributeDefinition(key);
    const value = profile.attributes[key];
    if (value === 'not-sure') {
      notes.push(`${definition?.label ?? key} is marked Not sure. This record is shown for review only.`);
    } else if (!value) {
      notes.push(`${definition?.label ?? key} is not known yet. Add it or confirm it with BIS.`);
    }
  }
  for (const [key, value] of Object.entries(profile.attributes)) {
    if (value === 'not-sure') {
      const definition = attributeDefinition(key as Parameters<typeof attributeDefinition>[0]);
      const note = `${definition?.label ?? key} is marked Not sure. This record is shown for review only.`;
      if (!notes.includes(note)) notes.push(note);
    }
  }
  return notes;
}

interface Candidate {
  standard: RetrievalStandardLike;
  relevance: RelevanceClass;
  reason: string;
  matchingAttributes: string[];
  limitations: string[];
  score: number;
}

function candidate(
  standard: RetrievalStandardLike,
  relevance: RelevanceClass,
  explanation: string,
  matchingAttributes: string[],
  limitations: string[],
  score: number,
): Candidate {
  return {
    standard,
    relevance,
    reason: `${explanation} ${RELEVANCE_DISCLAIMER_SENTENCE}`,
    matchingAttributes,
    limitations,
    score,
  };
}

const LITHIUM_PORTABLE_STANDARD = /\b16046\b.*part\s*2|secondary cells and batteries.*lithium/i;
const GENERIC_RELATED_ITEM_WORDS = /\b(?:plug|socket|socket-outlet|wiring|circuit[\s-]?breaker|switchgear|switch-disconnector|cable|cord|fuse)\b/;

function batteryCandidates(
  _input: RetrievalInput,
  profile: ProductProfile | null,
  standards: RetrievalStandardLike[],
): { candidates: Candidate[]; limitations: string[] } {
  const attributes = profile?.attributes ?? {};
  const application = attributes.batteryApplication;
  const chemistry = attributes.batteryChemistry;
  const form = attributes.batteryForm;
  const matching = profileAttributeList(profile, ['batteryForm', 'batteryApplication', 'batteryChemistry']);
  const unresolved = unresolvedAttributeNotes(profile);
  const limitations: string[] = [];
  const out: Candidate[] = [];

  const lithiumRecords = standards.filter((standard) => LITHIUM_PORTABLE_STANDARD.test(standardText(standard)));
  if (lithiumRecords.length === 0) {
    limitations.push(
      'The limited catalogue has no verified record matching this battery description. Check the BIS Standards Portal for current records.',
    );
    return { candidates: out, limitations };
  }

  const nonPortable = application === 'electric-vehicle' || application === 'stationary-storage' || application === 'industrial-equipment';
  const nonLithium = chemistry === 'non-lithium';

  for (const standard of lithiumRecords) {
    const scope = 'The record covers safety requirements for portable sealed secondary lithium cells and batteries for use in portable applications.';
    if (nonPortable) {
      limitations.push(
        `The only battery record in the limited catalogue, ${standard.is_number}, covers portable sealed secondary lithium cells and batteries for portable applications. Your selected application is ${attributeLabel('batteryApplication', application ?? '')}. The catalogue does not include a verified record for that application. Check the BIS Standards Portal for the current standard and quality control order.`,
      );
      continue;
    }
    if (nonLithium) {
      limitations.push(
        `The battery chemistry is marked non-lithium. ${standard.is_number} in the limited catalogue covers lithium systems only, so it is not shown for your product. The catalogue has no verified record for other chemistries.`,
      );
      continue;
    }
    const lithiumConfirmed = chemistry === 'lithium-ion' || chemistry === 'lithium-polymer' || chemistry === 'lithium-iron-phosphate' || chemistry === 'other-lithium';
    const applicationPortable = application === 'portable-electronics';
    const applicationSetNotSure = application === 'not-sure' || !application;

    if (applicationPortable && lithiumConfirmed) {
      out.push(
        candidate(
          standard,
          'strong',
          `${scope} Your description and confirmed attributes identify a portable lithium battery product. ${standard.is_number} is the directly relevant record to review.`,
          matching,
          [
            'The catalogue record does not show whether a Quality Control Order or CRS notification covers your exact product.',
            ...unresolved,
          ],
          10,
        ),
      );
    } else if (lithiumConfirmed || applicationPortable) {
      const reasons: string[] = [scope];
      if (!applicationPortable) reasons.push('The intended application is not confirmed as portable use.');
      if (!lithiumConfirmed) reasons.push('The battery chemistry is not confirmed as a lithium chemistry.');
      out.push(
        candidate(
          standard,
          'conditional',
          `${reasons.join(' ')} The record may be relevant if those points are confirmed.`,
          matching,
          [
            'Confirm the intended application and chemistry before you rely on this record.',
            ...unresolved,
          ],
          6,
        ),
      );
    } else if (!applicationSetNotSure && form !== 'cell' && form !== 'battery' && form !== 'pack') {
      out.push(
        candidate(
          standard,
          'conditional',
          `${scope} The description mentions a lithium battery product, but the form, intended application and chemistry are not confirmed.`,
          matching,
          ['Confirm the form, intended application and chemistry with BIS.', ...unresolved],
          4,
        ),
      );
    } else {
      out.push(
        candidate(
          standard,
          'conditional',
          `${scope} The description mentions a lithium battery product. The intended application and chemistry are not confirmed.`,
          matching,
          ['Confirm the intended application and chemistry before you rely on this record.', ...unresolved],
          4,
        ),
      );
    }
  }

  // Defensive exclusion for battery products: never return plug, socket, wiring or breaker records.
  return {
    candidates: out.filter((item) => !GENERIC_RELATED_ITEM_WORDS.test(titleText(item.standard))),
    limitations,
  };
}

function chargerCandidates(_input: RetrievalInput, profile: ProductProfile | null, standards: RetrievalStandardLike[]): { candidates: Candidate[]; limitations: string[] } {
  const matching = profileAttributeList(profile, ['productKind', 'powerSource', 'material']);
  const unresolved = unresolvedAttributeNotes(profile);
  const out: Candidate[] = [];
  const limitations: string[] = [
    'The limited catalogue does not list a charger-specific Indian Standard. The records below are general safety records to review; confirm the exact standard and CRS notification with BIS.',
  ];
  for (const standard of standards) {
    const title = titleText(standard);
    if (/\b13252\b.*part\s*1\b|information technology equipment.*safety.*part\s*1\b/i.test(title)) {
      out.push(
        candidate(
          standard,
          'conditional',
          'The product is a mobile phone charger or power adaptor. This record gives general safety requirements for information technology equipment and may be relevant to a power adaptor. It is not a charger-specific record.',
          matching,
          ['Confirm the exact standard, adaptor scope and any CRS notification with BIS.', ...unresolved],
          7,
        ),
      );
    } else if (/62368/i.test(title)) {
      out.push(
        candidate(
          standard,
          'related',
          'This record covers safety requirements for audio, video, information and communication technology equipment. It is a related general safety reference for a charger, not a charger-specific record.',
          matching,
          ['Confirm whether this general record is relevant to your charger with BIS.', ...unresolved],
          4,
        ),
      );
    }
  }
  return { candidates: out, limitations };
}

function televisionOrAvCandidates(_input: RetrievalInput, profile: ProductProfile | null, standards: RetrievalStandardLike[], family: string): { candidates: Candidate[]; limitations: string[] } {
  const matching = profileAttributeList(profile, ['intendedUse', 'powerSource', 'material']);
  if (profile) {
    matching.unshift(
      `Product type: ${family === 'led-television' ? 'LED or television receiver' : 'audio or video equipment'} (from the description)`,
    );
  }
  const unresolved = unresolvedAttributeNotes(profile);
  const out: Candidate[] = [];
  const limitations: string[] = [
    'The limited catalogue does not list a model-specific television or audio/video standard. Confirm the exact standard, safety parts and scheme with BIS.',
  ];
  for (const standard of standards) {
    const title = titleText(standard);
    const text = standardText(standard);
    if (/62368/i.test(title) || /audio video information and communication technology equipment/i.test(title)) {
      out.push(
        candidate(
          standard,
          family === 'led-television' || family === 'av-equipment' ? 'strong' : 'conditional',
          'This record gives safety requirements for audio, video, information and communication technology equipment. A television or audio/video product is described in the product category covered by this title.',
          matching,
          ['Confirm the correct safety standard and any part or scheme notification with BIS.', ...unresolved],
          9,
        ),
      );
    } else if (/^is 616\b|audio, video and similar electronic apparatus/i.test(title) || /audio, video and similar electronic apparatus/i.test(text)) {
      out.push(
        candidate(
          standard,
          'related',
          'This record covers safety requirements for audio, video and similar electronic apparatus. It is a related general safety record to review.',
          matching,
          ['Confirm whether this record is current and relevant for your exact product with BIS.', ...unresolved],
          5,
        ),
      );
    }
  }
  return { candidates: out, limitations };
}

function applianceCandidates(input: RetrievalInput, profile: ProductProfile | null, standards: RetrievalStandardLike[]): { candidates: Candidate[]; limitations: string[] } {
  const attributes = profile?.attributes ?? {};
  const matching = profileAttributeList(profile, ['intendedUse', 'powerSource', 'material']);
  const unresolved = unresolvedAttributeNotes(profile);
  const out: Candidate[] = [];
  const limitations: string[] = [];
  const productText = normalizeText(`${input.productName} ${profile?.description ?? ''}`);

  if (profile?.productFamily === 'electric-kettle') {
    limitations.push(
      'The limited catalogue does not list a kettle-specific temperature or construction standard. Check the BIS Standards Portal for the kettle-specific standard and any Quality Control Order.',
    );
  }

  const sections: Array<{ pattern: RegExp; name: string; words: RegExp }> = [
    { pattern: /part\s*2\/sec\s*13|deep fat fryers/i, name: 'deep fat fryers and frying pans', words: /deep fat fryer|frying pan/i },
    { pattern: /part\s*2\/sec\s*21|storage water heaters/i, name: 'storage water heaters', words: /water heater|geyser/i },
    { pattern: /part\s*2\/sec\s*3\b|electric irons/i, name: 'electric irons', words: /\biron\b|ironing/i },
    { pattern: /part\s*2\/sec\s*59|insect killers/i, name: 'insect killers', words: /insect killer|mosquito/i },
    { pattern: /part\s*2\/sec\s*7\b|clothes washing machines/i, name: 'clothes washing machines', words: /washing machine/i },
    { pattern: /part\s*2\/sec\s*8\b|shavers, hair clippers/i, name: 'shavers and hair clippers', words: /shaver|hair clipper|trimmer/i },
    { pattern: /part\s*2\/sec\s*80|particular requirements for fans/i, name: 'fans', words: /\bfan\b/i },
  ];

  for (const standard of standards) {
    const title = titleText(standard);
    const text = standardText(standard);
    if (/\b302\b.*part\s*1|household and similar electrical appliances.*safety.*part\s*1/i.test(title) &&
        !/part\s*2/i.test(title)) {
      if (attributes.intendedUse === 'industrial') {
        limitations.push(
          `The recorded general appliance record ${standard.is_number} covers household and similar electrical appliances. Your product is described as industrial use, so this record is not shown. Confirm the industrial standard with BIS.`,
        );
        continue;
      }
      const exactSection = sections.some((section) => section.words.test(productText) && section.pattern.test(text));
      if (exactSection) continue; // The product-specific section will be handled below.
      const domestic = attributes.intendedUse === 'domestic' || attributes.intendedUse === 'commercial' || !attributes.intendedUse;
      out.push(
        candidate(
          standard,
          'conditional',
          `This record gives general safety requirements for household and similar electrical appliances. The limited catalogue has no ${profile?.productFamily === 'electric-kettle' ? 'kettle-specific' : 'product-specific'} section for your product, so review this general record and confirm whether it applies.`,
          matching,
          [
            'Confirm with BIS whether the general requirements or a product-specific part apply to your product.',
            ...unresolved,
          ],
          domestic ? 6 : 3,
        ),
      );
      continue;
    }
    const section = sections.find((item) => item.pattern.test(text));
    if (section) {
      if (section.words.test(productText)) {
        out.push(
          candidate(
            standard,
            'conditional',
            `This record gives particular safety requirements for ${section.name}. Your description mentions this product type. Confirm the correct part and current version with BIS.`,
            matching,
            ['Confirm the exact part and version with BIS.', ...unresolved],
            7,
          ),
        );
      }
      continue;
    }
    // Never return plugs, sockets, wiring, cables, breakers or switchgear for an appliance.
    if (GENERIC_RELATED_ITEM_WORDS.test(title)) continue;
  }
  return { candidates: out, limitations };
}

function jewelleryCandidates(input: RetrievalInput, profile: ProductProfile | null, standards: RetrievalStandardLike[]): { candidates: Candidate[]; limitations: string[] } {
  const attributes = profile?.attributes ?? {};
  const isGold = profile?.productFamily === 'gold-jewellery' || attributes.material === 'gold';
  const isSilver = profile?.productFamily === 'silver-jewellery' || attributes.material === 'silver';
  const matching = profileAttributeList(profile, ['material', 'productKind']);
  const unresolved = unresolvedAttributeNotes(profile);
  const out: Candidate[] = [];
  const limitations: string[] = [];
  const manufacturing = /manufactur|making|production|karigar|alloy/i.test(`${input.productName} ${profile?.description ?? ''}`);

  for (const standard of standards) {
    const text = standardText(standard);
    if (isGold) {
      if (/\b1417\b|gold and gold alloys, jewellery\/artefacts.*fineness and marking/i.test(text)) {
        out.push(
          candidate(
            standard,
            'strong',
            'This record specifies fineness and marking for gold and gold alloys used in jewellery and artefacts. The description identifies a gold jewellery product.',
            matching,
            ['Confirm the applicable purity/fineness, article type and hallmarking rules with BIS.', ...unresolved],
            10,
          ),
        );
      } else if (/\b2790\b|manufacture of .*carat gold alloys/i.test(text)) {
        out.push(
          candidate(
            standard,
            manufacturing ? 'conditional' : 'related',
            'This record gives guidelines for the manufacture of carat gold alloys. It is a related reference for gold jewellery manufacturing and product composition.',
            matching,
            ['Confirm whether this guidance record applies to your manufacturing process with BIS.', ...unresolved],
            manufacturing ? 6 : 3,
          ),
        );
      } else if (/\b1418\b|determination of gold/i.test(text)) {
        out.push(
          candidate(
            standard,
            'related',
            'This record describes a test method for determining gold content. It is a related reference for purity testing and not a product specification.',
            matching,
            ['Confirm accepted test methods with the laboratory and BIS.', ...unresolved],
            2,
          ),
        );
      }
    }
    if (isSilver) {
      if (/\b2113\b|assaying silver|silver and silver alloys.*methods/i.test(text)) {
        out.push(
          candidate(
            standard,
            'related',
            'This record describes a method for assaying silver content. It is a related reference for purity testing, not a silver jewellery specification.',
            matching,
            ['Confirm accepted test methods and the applicable standard with BIS.', ...unresolved],
            4,
          ),
        );
      } else if (/\b16900\b|high purity silver/i.test(text)) {
        out.push(
          candidate(
            standard,
            'related',
            'This record covers determination of high purity silver by a test method. It is a related reference, not a silver jewellery specification.',
            matching,
            ['Confirm accepted test methods and the applicable standard with BIS.', ...unresolved],
            3,
          ),
        );
      }
    }
  }
  if (isSilver) {
    limitations.push(
      'The limited catalogue does not include a silver jewellery fineness and marking specification or a silver hallmarking specification. Check the BIS Standards Portal and the official Hallmarking page for current requirements.',
    );
  }
  return { candidates: out, limitations };
}

function rebarCandidates(profile: ProductProfile | null, standards: RetrievalStandardLike[]): { candidates: Candidate[]; limitations: string[] } {
  const matching = profileAttributeList(profile, ['material']);
  if (profile) matching.push('Product type: Steel reinforcement bars or wires (from the description)');
  const unresolved = unresolvedAttributeNotes(profile);
  const out: Candidate[] = [];
  for (const standard of standards) {
    const text = standardText(standard);
    const title = titleText(standard);
    if (/\b1786\b|high strength deformed steel bars and wires for concrete reinforcement/i.test(text)) {
      out.push(
        candidate(
          standard,
          'strong',
          'This record specifies high strength deformed steel bars and wires for concrete reinforcement. The description identifies steel reinforcement bars for construction.',
          matching,
          ['Confirm the bar grade, current amendments and any Quality Control Order with BIS.', ...unresolved],
          10,
        ),
      );
    } else if (/\b456\b|plain and reinforced concrete - code of practice/i.test(title)) {
      out.push(
        candidate(
          standard,
          'related',
          'This record is the code of practice for plain and reinforced concrete. It is a related reference for construction work that uses reinforcement bars, not a bar product specification.',
          matching,
          ['Confirm how this code relates to your supply or construction role with BIS.', ...unresolved],
          3,
        ),
      );
    }
  }
  return { candidates: out, limitations: [] };
}

function cementCandidates(input: RetrievalInput, profile: ProductProfile | null, standards: RetrievalStandardLike[]): { candidates: Candidate[]; limitations: string[] } {
  const matching = profileAttributeList(profile, ['material']);
  if (profile) matching.push('Product material: Cement (from the description)');
  const unresolved = unresolvedAttributeNotes(profile);
  const text = normalizeText(`${input.productName} ${profile?.description ?? ''}`);
  const out: Candidate[] = [];
  for (const standard of standards) {
    const title = titleText(standard);
    if (!/\bcement\b/.test(title)) continue;
    if (/pozzolana/.test(title) && /pozzolana|\bppc\b/.test(text)) {
      out.push(candidate(standard, 'strong', 'This record specifies Portland pozzolana cement. The description mentions pozzolana cement.', matching, ['Confirm the cement type and current amendments with BIS.', ...unresolved], 10));
    } else if (/slag/.test(title) && /\bslag\b/.test(text)) {
      out.push(candidate(standard, 'strong', 'This record specifies Portland slag cement. The description mentions slag cement.', matching, ['Confirm the cement type and current amendments with BIS.', ...unresolved], 10));
    } else if (/ordinary portland cement/i.test(title) && /ordinary|\bopc\b|portland/.test(text)) {
      out.push(candidate(standard, 'strong', 'This record specifies ordinary Portland cement. The description mentions Portland cement.', matching, ['Confirm the cement type and current amendments with BIS.', ...unresolved], 10));
    } else if (/ordinary portland cement/i.test(title) && /\bcement\b/.test(text)) {
      out.push(candidate(standard, 'conditional', 'This record specifies ordinary Portland cement. The description mentions cement without a clear type.', matching, ['Confirm the cement type (for example OPC, PPC or PSC) with BIS.', ...unresolved], 5));
    }
  }
  return { candidates: out, limitations: [] };
}

function concreteCandidates(_input: RetrievalInput, profile: ProductProfile | null, standards: RetrievalStandardLike[]): { candidates: Candidate[]; limitations: string[] } {
  const matching = profileAttributeList(profile, ['material']);
  if (profile) matching.push('Product material: Concrete (from the description)');
  const unresolved = unresolvedAttributeNotes(profile);
  const out: Candidate[] = [];
  for (const standard of standards) {
    const title = titleText(standard);
    if (!/concrete/.test(title)) continue;
    if (/\b456\b|plain and reinforced concrete - code of practice/i.test(title)) {
      out.push(candidate(standard, 'conditional', 'This record is the code of practice for plain and reinforced concrete. The description mentions concrete.', matching, ['Confirm the concrete type or work with BIS.', ...unresolved], 6));
    } else if (/ready\s*-\s*mixed concrete/i.test(title)) {
      out.push(candidate(standard, 'related', 'This record is a code of practice for ready-mixed concrete. Review it if the product is ready-mixed concrete.', matching, ['Confirm the concrete type with BIS.', ...unresolved], 3));
    } else if (/mix proportioning/i.test(title)) {
      out.push(candidate(standard, 'related', 'This record gives guidelines for concrete mix proportioning. It is a related reference.', matching, ['Confirm the concrete type with BIS.', ...unresolved], 2));
    }
  }
  return { candidates: out, limitations: [] };
}

function helmetCandidates(profile: ProductProfile | null, standards: RetrievalStandardLike[]): { candidates: Candidate[]; limitations: string[] } {
  const application = profile?.attributes.helmetApplication;
  const matching = profileAttributeList(profile, ['helmetApplication', 'material']);
  const unresolved = unresolvedAttributeNotes(profile);
  const out: Candidate[] = [];
  const limitations: string[] = [];
  for (const standard of standards) {
    const text = standardText(standard);
    if (!/\b2925\b|industrial safety helmets/i.test(text)) continue;
    if (application === 'industrial') {
      out.push(
        candidate(
          standard,
          'strong',
          'This record specifies industrial safety helmets. Your description identifies a safety helmet for industrial use.',
          matching,
          ['Confirm the helmet class, current amendments and any Quality Control Order with BIS.', ...unresolved],
          10,
        ),
      );
    } else if (application === 'motorcycle') {
      limitations.push(
        'This record, IS 2925, covers industrial safety helmets. It is not shown for a motorcycle or two-wheeler helmet. The limited catalogue has no verified motorcycle helmet record. Check the BIS Standards Portal.',
      );
    } else {
      out.push(
        candidate(
          standard,
          'conditional',
          'This record specifies industrial safety helmets. The intended helmet application is not confirmed.',
          matching,
          ['Confirm whether the helmet is for industrial use or another purpose with BIS.', ...unresolved],
          5,
        ),
      );
    }
  }
  return { candidates: out, limitations };
}

function waterCandidates(profile: ProductProfile | null, standards: RetrievalStandardLike[]): { candidates: Candidate[]; limitations: string[] } {
  const matching = profileAttributeList(profile, ['intendedUse', 'material']);
  if (profile) matching.push('Product type: Packaged drinking water (from the description)');
  const unresolved = unresolvedAttributeNotes(profile);
  const out: Candidate[] = [];
  const limitations: string[] = [];
  if (profile && /natural\s+mineral\s+water/i.test(`${profile.description}`)) {
    limitations.push(
      'The limited catalogue does not include a standard for packaged natural mineral water. Check the BIS Standards Portal for current records.',
    );
    return { candidates: out, limitations };
  }
  for (const standard of standards) {
    const title = titleText(standard);
    if (/14543|packaged drinking water/i.test(title)) {
      out.push(
        candidate(
          standard,
          'strong',
          'This record specifies packaged drinking water other than packaged natural mineral water. The description identifies packaged drinking water.',
          matching,
          ['Confirm the current version, licence route and any direction with BIS and the food regulator.', ...unresolved],
          10,
        ),
      );
    } else if (/^is 10500\b|drinking water - specification/i.test(title)) {
      out.push(
        candidate(
          standard,
          'related',
          'This record gives the specification for drinking water. It is a related quality reference for packaged drinking water.',
          matching,
          ['Confirm how this drinking water specification relates to the packaged product standard with BIS.', ...unresolved],
          4,
        ),
      );
    }
  }
  return { candidates: out, limitations };
}

function toyCandidates(profile: ProductProfile | null, standards: RetrievalStandardLike[]): { candidates: Candidate[]; limitations: string[] } {
  const matching = profileAttributeList(profile, ['intendedUse', 'material']);
  if (profile) matching.push('Product type: Toy (from the description)');
  const unresolved = unresolvedAttributeNotes(profile);
  const out: Candidate[] = [];
  for (const standard of standards) {
    const title = titleText(standard);
    if (!/\b9873\b|safety of toys/i.test(title)) continue;
    if (/part\s*1\b/i.test(title)) {
      out.push(candidate(standard, 'strong', 'This record covers safety of toys, mechanical and physical properties. The description identifies a toy.', matching, ['Confirm the applicable toy parts and current version with BIS.', ...unresolved], 9));
    } else {
      out.push(candidate(standard, 'related', 'This record covers another safety part for toys. Review it if the toy falls within its scope.', matching, ['Confirm whether this part applies to your toy with BIS.', ...unresolved], 3));
    }
  }
  return { candidates: out, limitations: [] };
}

function genericCandidates(input: RetrievalInput, profile: ProductProfile | null, standards: RetrievalStandardLike[], config: RetrievalConfig): { candidates: Candidate[]; limitations: string[] } {
  if (profile?.ambiguity) {
    return {
      candidates: [],
      limitations: [
        'The product description is too general to match catalogue records. Add the product type, material or intended use, or search the limited catalogue directly.',
      ],
    };
  }
  const sourceText = [input.productName, profile?.normalizedName ?? '', ...(profile?.synonyms ?? []), ...(profile?.keywords ?? [])]
    .filter(Boolean)
    .join(' ');
  const tokens = tokensFor(sourceText);
  const matching = profileAttributeList(profile, ['material', 'intendedUse', 'powerSource', 'productKind']);
  const unresolved = unresolvedAttributeNotes(profile);
  const categoryCats = categoryDefinition(input.productCategory).catalogueCategories;
  const out: Candidate[] = [];

  for (const standard of standards) {
    const title = titleText(standard);
    const full = standardText(standard);
    const titleTokens = tokensFor(title);
    const descriptionTokens = tokensFor(full);
    const titleMatches = tokens.filter((token) => titleTokens.includes(token));
    const descriptionMatches = tokens.filter((token) => descriptionTokens.includes(token) && !titleMatches.includes(token));
    if (titleMatches.length === 0 && descriptionMatches.length === 0) continue;
    let score = titleMatches.reduce((total, token) => total + (token.length >= 6 ? 2.5 : 1.5), 0);
    score += descriptionMatches.reduce((total, _token) => total + 1, 0);
    if (categoryCats.includes(standard.category)) score += config.categoryBoost;
    if (score < config.genericMinScore) continue;
    const phraseMatch = tokens.some((token) => token.length >= 5 && title.includes(token));
    const relevance: RelevanceClass =
      titleMatches.length >= 2 || (phraseMatch && categoryCats.includes(standard.category))
        ? 'strong'
        : titleMatches.length >= 1
          ? 'conditional'
          : 'related';
    const matchedText = titleMatches.length > 0 ? titleMatches : descriptionMatches;
    out.push(
      candidate(
        standard,
        relevance,
        `The standard title or summary shares the term${matchedText.length === 1 ? '' : 's'} ${matchedText.map((item) => `"${item}"`).join(', ')} with your product description. Review the record scope before relying on it.`,
        [...matching, ...matchedText.map((item) => `Matched product term: ${item}`)],
        ['Confirm the scope, current version and any quality control order with BIS.', ...unresolved],
        score,
      ),
    );
  }
  if (out.length === 0) {
    return {
      candidates: [],
      limitations: [
        'No published record in the limited verified catalogue matched this product. The catalogue is not the complete BIS database. Search the BIS Standards Portal for the current standard.',
      ],
    };
  }
  return { candidates: out, limitations: [] };
}

/**
 * Runs hybrid product-aware retrieval over published catalogue records.
 * Deduplicates by record id and standard number, applies relevance
 * classification and returns fewer records when evidence is limited.
 */
export function retrieveStandards<T extends RetrievalStandardLike>(
  input: RetrievalInput,
  standards: T[],
  config: Partial<RetrievalConfig> = {},
): StandardsRetrievalResult<T> {
  const cfg = { ...DEFAULT_RETRIEVAL_CONFIG, ...config };
  const published = standards.filter((standard) => standard.review_status === 'published');
  const profile = input.profile ?? null;
  const family = profile?.productFamily ?? 'other-unknown';

  let outcome: { candidates: Candidate[]; limitations: string[] };
  switch (family) {
    case 'battery':
      outcome = batteryCandidates(input, profile, published);
      break;
    case 'mobile-charger':
      outcome = chargerCandidates(input, profile, published);
      break;
    case 'led-television':
    case 'av-equipment':
      outcome = televisionOrAvCandidates(input, profile, published, family);
      break;
    case 'electric-kettle':
    case 'electric-appliance':
      outcome = applianceCandidates(input, profile, published);
      break;
    case 'gold-jewellery':
    case 'silver-jewellery':
      outcome = jewelleryCandidates(input, profile, published);
      break;
    case 'steel-rebar':
      outcome = rebarCandidates(profile, published);
      break;
    case 'cement':
      outcome = cementCandidates(input, profile, published);
      break;
    case 'concrete':
      outcome = concreteCandidates(input, profile, published);
      break;
    case 'safety-helmet':
      outcome = helmetCandidates(profile, published);
      break;
    case 'packaged-drinking-water':
      outcome = waterCandidates(profile, published);
      break;
    case 'toy':
      outcome = toyCandidates(profile, published);
      break;
    default:
      outcome = genericCandidates(input, profile, published, cfg);
  }

  // Extra defence: a product description that names no electrical accessory
  // terms must not receive plug, socket, wiring or breaker records.
  const descriptionText = normalizeText(`${input.productName} ${profile?.description ?? ''}`);
  const mentionsAccessory = GENERIC_RELATED_ITEM_WORDS.test(descriptionText);
  const filtered = outcome.candidates.filter((item) => {
    if (item.standard.review_status !== 'published') return false;
    if (!mentionsAccessory && GENERIC_RELATED_ITEM_WORDS.test(titleText(item.standard))) {
      // Keep only if the product family explicitly matched this accessory record
      // (for example a user description about plugs, sockets or circuit breakers).
      return false;
    }
    return true;
  });

  const seenIds = new Set<string>();
  const seenNumbers = new Set<string>();
  const unique = filtered
    .sort((a, b) => b.score - a.score || a.standard.is_number.localeCompare(b.standard.is_number))
    .filter((item) => {
      const numberKey = normalizeText(item.standard.is_number);
      if (seenIds.has(item.standard.id) || seenNumbers.has(numberKey)) return false;
      seenIds.add(item.standard.id);
      seenNumbers.add(numberKey);
      return true;
    })
    .slice(0, Math.max(1, cfg.maxResults));

  const mapped: RetrievedStandard<T>[] = unique.map((item) => ({
    standard: item.standard as T,
    relevance: item.relevance,
    relevanceLabel: RELEVANCE_LABELS[item.relevance],
    reason: item.reason,
    matchingAttributes: item.matchingAttributes,
    limitations: item.limitations,
  }));

  return {
    standards: mapped,
    limitations: Array.from(new Set(outcome.limitations)),
    searchedCount: published.length,
  };
}
