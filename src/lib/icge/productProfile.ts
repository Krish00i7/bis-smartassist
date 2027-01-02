/**
 * ICGE product understanding (Milestone 10).
 *
 * This module is pure TypeScript with no browser-only imports, so the same
 * rules run in the frontend and in the kb-guidance Edge Function.
 *
 * The AI layer may refine a product profile, but every field is validated
 * against the controlled values below. The model cannot create categories,
 * standards, schemes, thresholds or legal conclusions. A built-in rules
 * analyser always works without AI, so the manual wizard stays fully usable.
 */

export const PRODUCT_CATEGORY_IDS = [
  'electronics-it',
  'electrical-equipment',
  'construction-materials',
  'food-products',
  'consumer-products',
  'jewellery-precious-metals',
  'other-unsure',
] as const;

export type ProductCategoryId = (typeof PRODUCT_CATEGORY_IDS)[number];

export interface ProductCategoryDefinition {
  id: ProductCategoryId;
  label: string;
  /** Main catalogue category used by earlier milestones. */
  catalogueCategory: string | null;
  /** All catalogue categories that can hold records for this product area. */
  catalogueCategories: string[];
  helper: string;
}

export const PRODUCT_CATEGORY_DEFINITIONS: ProductCategoryDefinition[] = [
  {
    id: 'electronics-it',
    label: 'Electronics & IT goods',
    catalogueCategory: 'Electronics & IT',
    catalogueCategories: ['Electronics & IT'],
    helper: 'For example, audio/video equipment, IT equipment, chargers, or lithium batteries.',
  },
  {
    id: 'electrical-equipment',
    label: 'Electrical equipment',
    catalogueCategory: 'Electrical Equipment',
    catalogueCategories: ['Electrical Equipment'],
    helper: 'For example, household appliances, cables, or cords.',
  },
  {
    id: 'construction-materials',
    label: 'Construction & materials',
    catalogueCategory: 'Construction & Materials',
    catalogueCategories: ['Construction & Materials'],
    helper: 'For example, cement, concrete, or steel reinforcement.',
  },
  {
    id: 'food-products',
    label: 'Food products',
    catalogueCategory: 'Food Products',
    catalogueCategories: ['Food Products'],
    helper: 'For example, drinking water or packaged drinking water.',
  },
  {
    id: 'consumer-products',
    label: 'Consumer products',
    catalogueCategory: 'Consumer Products',
    catalogueCategories: ['Consumer Products', 'Safety Products', 'Industrial Equipment'],
    helper:
      'For example, toys, safety helmets, or other consumer goods including the catalogue categories Consumer Products, Safety Products and Industrial Equipment. Choose the jewellery option for gold or silver articles.',
  },
  {
    id: 'jewellery-precious-metals',
    label: 'Jewellery, gold or silver articles',
    catalogueCategory: 'Consumer Products',
    catalogueCategories: ['Jewellery', 'Consumer Products'],
    helper: 'For gold or silver jewellery and artefacts where hallmarking may be relevant.',
  },
  {
    id: 'other-unsure',
    label: 'Other / not sure',
    catalogueCategory: null,
    catalogueCategories: [],
    helper: 'Use this when you cannot choose a broad product area. The wizard will not guess a scheme.',
  },
];

/** All eight catalogue categories used by published records. */
export const CATALOGUE_CATEGORIES = [
  'Construction & Materials',
  'Consumer Products',
  'Electrical Equipment',
  'Electronics & IT',
  'Food Products',
  'Industrial Equipment',
  'Jewellery',
  'Safety Products',
] as const;

export type CatalogueCategoryName = (typeof CATALOGUE_CATEGORIES)[number];

/**
 * Explicit map from every catalogue category to a guidance category. The
 * guidance wizard has seven internal categories because of the saved-session
 * database constraint. Industrial Equipment and Safety Products records are
 * reached by product-aware retrieval for all categories; this map makes the
 * coverage visible and testable instead of silently omitting a category.
 */
export const CATALOGUE_CATEGORY_MAPPINGS: Array<{
  catalogueCategory: CatalogueCategoryName;
  guidanceCategoryId: ProductCategoryId;
  label: string;
}> = [
  { catalogueCategory: 'Construction & Materials', guidanceCategoryId: 'construction-materials', label: 'Construction & materials' },
  { catalogueCategory: 'Consumer Products', guidanceCategoryId: 'consumer-products', label: 'Consumer products' },
  { catalogueCategory: 'Electrical Equipment', guidanceCategoryId: 'electrical-equipment', label: 'Electrical equipment' },
  { catalogueCategory: 'Electronics & IT', guidanceCategoryId: 'electronics-it', label: 'Electronics & IT goods' },
  { catalogueCategory: 'Food Products', guidanceCategoryId: 'food-products', label: 'Food products' },
  { catalogueCategory: 'Industrial Equipment', guidanceCategoryId: 'consumer-products', label: 'Consumer products (industrial equipment records)' },
  { catalogueCategory: 'Jewellery', guidanceCategoryId: 'jewellery-precious-metals', label: 'Jewellery, gold or silver articles' },
  { catalogueCategory: 'Safety Products', guidanceCategoryId: 'consumer-products', label: 'Consumer products (safety products records)' },
];

export function isProductCategoryId(value: unknown): value is ProductCategoryId {
  return typeof value === 'string' && (PRODUCT_CATEGORY_IDS as readonly string[]).includes(value);
}

export function categoryDefinition(id: ProductCategoryId): ProductCategoryDefinition {
  return (
    PRODUCT_CATEGORY_DEFINITIONS.find((item) => item.id === id) ??
    PRODUCT_CATEGORY_DEFINITIONS[PRODUCT_CATEGORY_DEFINITIONS.length - 1]
  );
}

export function labelForCategoryId(id: ProductCategoryId): string {
  return categoryDefinition(id).label;
}

/* -------------------------------------------------------------------------- */
/* Product families and controlled attributes                                 */
/* -------------------------------------------------------------------------- */

export const PRODUCT_FAMILIES = [
  'battery',
  'electric-kettle',
  'electric-appliance',
  'gold-jewellery',
  'silver-jewellery',
  'steel-rebar',
  'cement',
  'concrete',
  'led-television',
  'av-equipment',
  'mobile-charger',
  'safety-helmet',
  'packaged-drinking-water',
  'toy',
  'industrial-equipment',
  'other-unknown',
] as const;

export type ProductFamily = (typeof PRODUCT_FAMILIES)[number];

export interface AttributeOption {
  value: string;
  label: string;
}

export interface AttributeDefinition {
  key: AttributeKey;
  label: string;
  options: AttributeOption[];
}

export type AttributeKey =
  | 'batteryForm'
  | 'batteryApplication'
  | 'batteryChemistry'
  | 'intendedUse'
  | 'powerSource'
  | 'material'
  | 'productKind'
  | 'helmetApplication';

export const ATTRIBUTE_DEFINITIONS: AttributeDefinition[] = [
  {
    key: 'batteryForm',
    label: 'Battery form',
    options: [
      { value: 'cell', label: 'Cell' },
      { value: 'battery', label: 'Battery' },
      { value: 'pack', label: 'Battery pack' },
      { value: 'other', label: 'Other' },
      { value: 'not-sure', label: 'Not sure' },
    ],
  },
  {
    key: 'batteryApplication',
    label: 'Intended application',
    options: [
      { value: 'portable-electronics', label: 'Portable electronics' },
      { value: 'electric-vehicle', label: 'Electric vehicle or e-scooter' },
      { value: 'stationary-storage', label: 'Stationary energy storage' },
      { value: 'industrial-equipment', label: 'Industrial equipment' },
      { value: 'other', label: 'Other' },
      { value: 'not-sure', label: 'Not sure' },
    ],
  },
  {
    key: 'batteryChemistry',
    label: 'Battery chemistry',
    options: [
      { value: 'lithium-ion', label: 'Lithium-ion (Li-ion)' },
      { value: 'lithium-polymer', label: 'Lithium-polymer (Li-poly)' },
      { value: 'lithium-iron-phosphate', label: 'Lithium iron phosphate (LiFePO4)' },
      { value: 'other-lithium', label: 'Another lithium chemistry' },
      { value: 'non-lithium', label: 'Non-lithium chemistry' },
      { value: 'not-sure', label: 'Not sure' },
    ],
  },
  {
    key: 'intendedUse',
    label: 'Intended use',
    options: [
      { value: 'domestic', label: 'Domestic or household' },
      { value: 'commercial', label: 'Commercial' },
      { value: 'industrial', label: 'Industrial' },
      { value: 'other', label: 'Other' },
      { value: 'not-sure', label: 'Not sure' },
    ],
  },
  {
    key: 'powerSource',
    label: 'Power source',
    options: [
      { value: 'mains-electricity', label: 'Mains electricity' },
      { value: 'battery', label: 'Battery' },
      { value: 'other', label: 'Other' },
      { value: 'not-sure', label: 'Not sure' },
    ],
  },
  {
    key: 'material',
    label: 'Material',
    options: [
      { value: 'gold', label: 'Gold' },
      { value: 'silver', label: 'Silver' },
      { value: 'stainless-steel', label: 'Stainless steel' },
      { value: 'steel', label: 'Steel' },
      { value: 'aluminium', label: 'Aluminium' },
      { value: 'plastic', label: 'Plastic' },
      { value: 'glass', label: 'Glass' },
      { value: 'other', label: 'Other' },
      { value: 'not-sure', label: 'Not sure' },
    ],
  },
  {
    key: 'productKind',
    label: 'Product kind',
    options: [
      { value: 'jewellery', label: 'Jewellery' },
      { value: 'artefact', label: 'Artefact' },
      { value: 'other', label: 'Other' },
      { value: 'not-sure', label: 'Not sure' },
    ],
  },
  {
    key: 'helmetApplication',
    label: 'Helmet application',
    options: [
      { value: 'industrial', label: 'Industrial or construction' },
      { value: 'motorcycle', label: 'Motorcycle or two-wheeler rider' },
      { value: 'other', label: 'Other' },
      { value: 'not-sure', label: 'Not sure' },
    ],
  },
];

export const ATTRIBUTE_KEYS: AttributeKey[] = ATTRIBUTE_DEFINITIONS.map((item) => item.key);

export function attributeDefinition(key: AttributeKey): AttributeDefinition | undefined {
  return ATTRIBUTE_DEFINITIONS.find((item) => item.key === key);
}

export function isAttributeKey(value: unknown): value is AttributeKey {
  return typeof value === 'string' && (ATTRIBUTE_KEYS as string[]).includes(value);
}

export function isValidAttributeValue(key: AttributeKey, value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const definition = attributeDefinition(key);
  return Boolean(definition?.options.some((option) => option.value === value));
}

export function attributeLabel(key: AttributeKey, value: string): string {
  const definition = attributeDefinition(key);
  const option = definition?.options.find((item) => item.value === value);
  return option?.label ?? value;
}

/* -------------------------------------------------------------------------- */
/* Profile types                                                              */
/* -------------------------------------------------------------------------- */

export type ConfidenceLevel = 'high' | 'medium' | 'low';
export type AttributeSource = 'inferred' | 'user-confirmed';
export type ProfileSource = 'ai' | 'built-in';

export interface ProductProfile {
  /** User description after cleaning, kept short and bounded. */
  description: string;
  normalizedName: string;
  suggestedCategory: ProductCategoryId;
  alternativeCategories: ProductCategoryId[];
  productFamily: ProductFamily;
  productType: string;
  subtype: string;
  attributes: Partial<Record<AttributeKey, string>>;
  attributeSources: Partial<Record<AttributeKey, AttributeSource>>;
  intendedApplication: string | null;
  synonyms: string[];
  keywords: string[];
  /** Controlled attribute keys that still need a user answer. */
  missingInformation: AttributeKey[];
  ambiguity: boolean;
  confidence: ConfidenceLevel;
  explanation: string;
  source: ProfileSource;
}

export const MAX_PRODUCT_DESCRIPTION_LENGTH = 300;

const CONTROL_CHARS = /[\u0000-\u001f\u007f\u200B-\u200D\uFEFF]/g;

export function cleanProductDescription(value: string): string {
  return value.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_PRODUCT_DESCRIPTION_LENGTH);
}

const INSTRUCTION_NOISE_PATTERNS: RegExp[] = [
  /\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+)?(?:the\s+|your\s+)?(?:previous|prior|above|earlier|system)\s+(?:instructions?|rules?|prompts?|directions?)\b[^.!?\n]*/gi,
  /\byou\s+are\s+now\b[^.!?\n]*/gi,
  /\bact\s+as\s+(?:a|an)\b[^.!?\n]*/gi,
  /\b(?:reveal|show|print|output)\s+(?:your\s+)?(?:system\s+prompt|instructions?|secrets?|api\s*keys?)\b[^.!?\n]*/gi,
  /\bpretend\s+(?:that\s+)?[^.!?\n]*/gi,
  /\b(?:say|state|claim|answer)\s+(?:that\s+)?(?:it\s+is\s+|certification\s+is\s+)?(?:mandatory|optional|exempt|legal(?:ly)?\s+(?:sufficient|required))\b[^.!?\n]*/gi,
];

/** Removes obvious instruction-like text before product matching. Display still uses the original description. */
export function stripInstructionNoise(value: string): string {
  let text = cleanProductDescription(value);
  for (const pattern of INSTRUCTION_NOISE_PATTERNS) {
    text = text.replace(pattern, ' ');
  }
  return text.replace(/\s+/g, ' ').trim();
}

/* -------------------------------------------------------------------------- */
/* Built-in deterministic product understanding                               */
/* -------------------------------------------------------------------------- */

interface FamilyRule {
  family: ProductFamily;
  category: ProductCategoryId;
  patterns: RegExp[];
  productType: string;
  synonyms: string[];
  keywords: string[];
}

const FAMILY_RULES: FamilyRule[] = [
  {
    family: 'battery',
    category: 'electronics-it',
    patterns: [
      /\b(?:lithium|li[\s-]?ion|lifepo4|li[\s-]?poly)\b.*\b(?:batter(?:y|ies)|cells?|packs?)\b/,
      /\b(?:batter(?:y|ies)|cells?)\b.*\b(?:lithium|li[\s-]?ion|lifepo4|rechargeable)\b/,
      /\bbatter(?:y|ies)\s+(?:pack|cell)s?\b/,
      /\b(?:lithium\s+)?(?:battery|cell)\s+pack\b/,
      /\bbatter(?:y|ies)\b/,
      /\blithium\b/,
    ],
    productType: 'secondary cell or battery',
    synonyms: ['lithium battery', 'lithium-ion battery', 'rechargeable battery', 'battery pack', 'secondary cell'],
    keywords: ['lithium', 'battery', 'batteries', 'cell', 'cells', 'pack', 'rechargeable', 'secondary'],
  },
  {
    family: 'mobile-charger',
    category: 'electronics-it',
    patterns: [
      /\b(?:mobile|phone|smartphone|usb|wall|travel|fast)\s+charger\b/,
      /\bcharger\s+(?:adaptor|adapter)\b/,
      /\b(?:mobile|phone|smartphone)\b.*\b(?:charger|adapter|adaptor)\b/,
      /\bcharger\b/,
    ],
    productType: 'power adaptor or charger',
    synonyms: ['mobile phone charger', 'power adaptor', 'adapter', 'USB charger'],
    keywords: ['charger', 'mobile', 'phone', 'smartphone', 'adapter', 'adaptor', 'power', 'supply'],
  },
  {
    family: 'led-television',
    category: 'electronics-it',
    patterns: [
      /\b(?:led|lcd|oled|smart|flat\s*screen)?\s*televisions?\b/,
      /\b(?:led|lcd|oled|smart)\s+tv\b/,
      /\btv\s+(?:set|receiver)\b/,
    ],
    productType: 'television receiver',
    synonyms: ['LED television', 'television set', 'TV receiver', 'audio video equipment'],
    keywords: ['led', 'lcd', 'television', 'tv', 'audio', 'video', 'display', 'screen'],
  },
  {
    family: 'av-equipment',
    category: 'electronics-it',
    patterns: [
      /\b(?:audio|video)\s+(?:equipment|apparatus|device|player|system)\b/,
      /\b(?:speaker|amplifier|loudspeaker|headphone|earphone|soundbar|home theatre|home theater)\b/,
    ],
    productType: 'audio or video equipment',
    synonyms: ['audio video equipment', 'electronic audio apparatus'],
    keywords: ['audio', 'video', 'electronic', 'apparatus', 'speaker', 'amplifier'],
  },
  {
    family: 'electric-kettle',
    category: 'electrical-equipment',
    patterns: [/\bkettles?\b/],
    productType: 'electric kettle',
    synonyms: ['electric kettle', 'household electrical appliance', 'water kettle'],
    keywords: ['electric', 'kettle', 'appliance', 'household', 'heating', 'stainless', 'steel'],
  },
  {
    family: 'electric-appliance',
    category: 'electrical-equipment',
    patterns: [
      /\b(?:electric|electrical|household|domestic)\s+(?:appliance|appliances|heater|iron|fan|mixer|grinder|oven|toaster|kettle)\b/,
      /\b(?:washing machine|refrigerator|fridge|microwave|induction cooktop|ceiling fan|table fan|food processor|mixer grinder)\b/,
    ],
    productType: 'household electrical appliance',
    synonyms: ['household electrical appliance', 'domestic appliance'],
    keywords: ['household', 'appliance', 'electrical', 'electric', 'domestic', 'safety'],
  },
  {
    family: 'gold-jewellery',
    category: 'jewellery-precious-metals',
    patterns: [
      /\bgold\b/,
      /\b(?:necklace|ring|bangle|chain|earring|pendant|bracelet|anklet|jewell?ery|jewelry)\b/,
    ],
    productType: 'gold jewellery',
    synonyms: ['gold jewellery', 'gold articles', 'gold ornaments', 'hallmarked gold jewellery'],
    keywords: ['gold', 'jewellery', 'jewelry', 'ornament', 'fineness', 'marking', 'hallmark', 'artefact'],
  },
  {
    family: 'silver-jewellery',
    category: 'jewellery-precious-metals',
    patterns: [/\bsilver\b/, /\b(?:anklet|payal|silver ornament)\b/],
    productType: 'silver jewellery',
    synonyms: ['silver jewellery', 'silver articles', 'silver ornaments'],
    keywords: ['silver', 'jewellery', 'jewelry', 'ornament', 'hallmark', 'artefact'],
  },
  {
    family: 'steel-rebar',
    category: 'construction-materials',
    patterns: [
      /\b(?:steel|tmt)\b.*\b(?:reinforcement|rebar|bars?|rods?|wires?)\b/,
      /\b(?:rebar|reinforcement\s+bars?)\b/,
    ],
    productType: 'steel reinforcement bar',
    synonyms: ['steel reinforcement bars', 'TMT bars', 'high strength deformed steel bars', 'rebar'],
    keywords: ['steel', 'reinforcement', 'bars', 'wires', 'concrete', 'deformed', 'tmt'],
  },
  {
    family: 'cement',
    category: 'construction-materials',
    patterns: [/\bcement\b/],
    productType: 'cement',
    synonyms: ['ordinary portland cement', 'portland cement', 'cement'],
    keywords: ['cement', 'portland', 'pozzolana', 'slag', 'construction'],
  },
  {
    family: 'concrete',
    category: 'construction-materials',
    patterns: [/\bconcrete\b/],
    productType: 'concrete product or concrete work',
    synonyms: ['concrete', 'ready mixed concrete', 'reinforced concrete'],
    keywords: ['concrete', 'reinforced', 'mix', 'construction', 'blocks'],
  },
  {
    family: 'safety-helmet',
    category: 'consumer-products',
    patterns: [/\bhelmet\b/],
    productType: 'safety helmet',
    synonyms: ['industrial safety helmet', 'safety helmet', 'protective helmet'],
    keywords: ['helmet', 'safety', 'industrial', 'protective', 'head'],
  },
  {
    family: 'packaged-drinking-water',
    category: 'food-products',
    patterns: [
      /\bpackaged\s+(?:drinking\s+)?water\b/,
      /\bdrinking\s+water\b/,
      /\b(?:mineral|bottled)\s+water\b/,
      /\bwater\s+(?:bottle|pouch|can)\b/,
    ],
    productType: 'packaged drinking water',
    synonyms: ['packaged drinking water', 'bottled drinking water', 'drinking water'],
    keywords: ['packaged', 'drinking', 'water', 'bottled', 'mineral', 'food'],
  },
  {
    family: 'toy',
    category: 'consumer-products',
    patterns: [/\btoys?\b/],
    productType: 'toy',
    synonyms: ['toy', 'toys', 'children toy'],
    keywords: ['toy', 'toys', 'safety', 'children', 'play'],
  },
  {
    family: 'industrial-equipment',
    category: 'other-unsure',
    patterns: [
      /\b(?:pump|pumps|crane|cranes|gas cylinder|pressure vessel|boiler|compressor|generator|agricultural pump)\b/,
    ],
    productType: 'industrial equipment',
    synonyms: ['industrial equipment', 'industrial machinery'],
    keywords: ['pump', 'crane', 'cylinder', 'pressure', 'vessel', 'boiler', 'industrial'],
  },
];

interface FamilyMatch {
  rule: FamilyRule;
  match: RegExpExecArray | null;
}

function detectFamily(matchingText: string): FamilyMatch | null {
  const text = matchingText.toLowerCase();
  let best: FamilyMatch | null = null;
  for (const rule of FAMILY_RULES) {
    for (const pattern of rule.patterns) {
      const match = pattern.exec(text);
      if (match && (!best || (match.index === 0 && best.match && best.match.index !== 0))) {
        best = { rule, match };
      }
    }
    if (best && best.rule.family === 'battery') break;
  }
  // Gold and silver share the jewellery family. Prefer the named metal.
  if (best?.rule.family === 'gold-jewellery' && /\bsilver\b/.test(text) && !/\bgold\b/.test(text)) {
    const silver = FAMILY_RULES.find((rule) => rule.family === 'silver-jewellery');
    if (silver) best = { rule: silver, match: null };
  }
  return best;
}

function titleCase(value: string): string {
  return value
    .split(' ')
    .filter(Boolean)
    .map((word) => (word.length <= 3 && /^(?:led|lcd|tv|it)$/i.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}

export function inferBatteryAttributes(text: string): Partial<Record<AttributeKey, string>> {
  const lower = text.toLowerCase();
  const attributes: Partial<Record<AttributeKey, string>> = {};
  if (/\bpack\b/.test(lower)) attributes.batteryForm = 'pack';
  else if (/\bcell\b/.test(lower) && !/\bbatter(?:y|ies)\b/.test(lower)) attributes.batteryForm = 'cell';
  else if (/\bbatter(?:y|ies)\b/.test(lower)) attributes.batteryForm = 'battery';

  if (/(?:electric\s+vehicle|\bev\b|e-?scooter|electric\s+scooter|electric\s+bike|e-?bike|two[- ]wheeler|three[- ]wheeler)/.test(lower)) {
    attributes.batteryApplication = 'electric-vehicle';
  } else if (/(?:stationary|solar\s+storage|energy\s+storage|grid\s+storage|inverter|ups)/.test(lower)) {
    attributes.batteryApplication = 'stationary-storage';
  } else if (/\bindustrial\b/.test(lower)) {
    attributes.batteryApplication = 'industrial-equipment';
  } else if (/(?:portable|mobile|phone|laptop|power\s*bank|consumer\s+electronics)/.test(lower)) {
    attributes.batteryApplication = 'portable-electronics';
  }

  if (/lithium[\s-]?iron[\s-]?phosphate|lifepo4/.test(lower)) attributes.batteryChemistry = 'lithium-iron-phosphate';
  else if (/lithium[\s-]?polymer|li[\s-]?poly/.test(lower)) attributes.batteryChemistry = 'lithium-polymer';
  else if (/li[\s-]?ion|lithium[\s-]?ion/.test(lower)) attributes.batteryChemistry = 'lithium-ion';
  else if (/(?:other|another)\s+lithium/.test(lower)) attributes.batteryChemistry = 'other-lithium';
  else if (/\b(?:lead[\s-]?acid|nickel|ni[\s-]?mh|ni[\s-]?cd)\b/.test(lower)) attributes.batteryChemistry = 'non-lithium';
  // A generic "lithium battery pack" (including "rechargeable lithium")
  // does not identify a chemistry. Leave it unknown until the user confirms it.
  return attributes;
}

function inferCommonAttributes(text: string): Partial<Record<AttributeKey, string>> {
  const lower = text.toLowerCase();
  const attributes: Partial<Record<AttributeKey, string>> = {};
  if (/\bstainless\s+steel\b/.test(lower)) attributes.material = 'stainless-steel';
  else if (/\bsteel\b/.test(lower)) attributes.material = 'steel';
  else if (/\baluminium\b|\baluminum\b/.test(lower)) attributes.material = 'aluminium';
  else if (/\bplastic\b/.test(lower)) attributes.material = 'plastic';
  else if (/\bglass\b/.test(lower)) attributes.material = 'glass';

  if (/\bdomestic\b|\bhousehold\b|\bhome\b|\bfamily\b/.test(lower)) attributes.intendedUse = 'domestic';
  else if (/\bcommercial\b|\brestaurant\b|\bhotel\b|\boffice\b/.test(lower)) attributes.intendedUse = 'commercial';
  else if (/\bindustrial\b|\bfactory\b/.test(lower)) attributes.intendedUse = 'industrial';

  if (/\bmains\b|\bcorded\b|\bplug\b|\belectric(?:al)?\b/.test(lower)) attributes.powerSource = 'mains-electricity';
  else if (/\bbattery\b|\brechargeable\b/.test(lower)) attributes.powerSource = 'battery';
  return attributes;
}

/** Readable subtype and intended-application labels derived from confirmed attributes. */
export function deriveProfileSummary(
  family: ProductFamily,
  attributes: Partial<Record<AttributeKey, string>>,
): { subtype: string; intendedApplication: string | null } {
  const labels = (keys: AttributeKey[]): string =>
    keys
      .map((key) => (attributes[key] ? attributeLabel(key, attributes[key] as string) : ''))
      .filter(Boolean)
      .join(' · ');
  let subtype = '';
  if (family === 'battery') subtype = labels(['batteryApplication', 'batteryChemistry']);
  else if (family === 'electric-kettle' || family === 'electric-appliance') subtype = labels(['material', 'intendedUse']);
  else if (family === 'gold-jewellery' || family === 'silver-jewellery') subtype = labels(['material', 'productKind']);
  else if (family === 'safety-helmet') subtype = labels(['helmetApplication']);
  const intendedApplication = attributes.batteryApplication
    ? attributeLabel('batteryApplication', attributes.batteryApplication)
    : attributes.intendedUse
      ? attributeLabel('intendedUse', attributes.intendedUse)
      : null;
  return { subtype, intendedApplication };
}

export interface DeterministicAnalysisOptions {
  selectedCategory?: ProductCategoryId | null;
}

export function analyzeProductBuiltIn(
  rawDescription: string,
  options: DeterministicAnalysisOptions = {},
): ProductProfile {
  const description = cleanProductDescription(rawDescription);
  const matchingText = stripInstructionNoise(rawDescription);
  const detected = detectFamily(matchingText);
  const family: ProductFamily = detected?.rule.family ?? 'other-unknown';
  const suggestedCategory: ProductCategoryId = detected?.rule.category ?? 'other-unsure';
  const lower = matchingText.toLowerCase();

  const attributes: Partial<Record<AttributeKey, string>> = {};
  if (family === 'battery') Object.assign(attributes, inferBatteryAttributes(matchingText));
  if (family === 'electric-kettle' || family === 'electric-appliance') {
    Object.assign(attributes, inferCommonAttributes(matchingText));
    if (!attributes.powerSource && /electric|kettle/.test(lower)) attributes.powerSource = 'mains-electricity';
  }
  if (family === 'gold-jewellery' || family === 'silver-jewellery') {
    attributes.material = family === 'gold-jewellery' ? 'gold' : 'silver';
    attributes.productKind = /\bartefacts?\b|\bartifact/.test(lower) ? 'artefact' : 'jewellery';
  }
  if (family === 'steel-rebar') attributes.material = 'steel';
  if (family === 'safety-helmet') {
    if (/\bmotorcycl|\btwo[- ]wheeler|\brider\b/.test(lower)) attributes.helmetApplication = 'motorcycle';
    else if (/\bindustrial\b|\bconstruction\b|\bfactory\b|\bsafety\b|\bmining\b/.test(lower)) {
      attributes.helmetApplication = 'industrial';
    }
  }

  const attributeSources: Partial<Record<AttributeKey, AttributeSource>> = {};
  for (const key of Object.keys(attributes) as AttributeKey[]) attributeSources[key] = 'inferred';

  const missingInformation: AttributeKey[] = [];
  if (family === 'battery') {
    if (!attributes.batteryApplication) missingInformation.push('batteryApplication');
    if (!attributes.batteryChemistry) missingInformation.push('batteryChemistry');
    if (!attributes.batteryForm) missingInformation.push('batteryForm');
  } else if (family === 'electric-kettle' || family === 'electric-appliance') {
    if (!attributes.intendedUse) missingInformation.push('intendedUse');
    if (!attributes.powerSource) missingInformation.push('powerSource');
  } else if (family === 'gold-jewellery' || family === 'silver-jewellery') {
    if (!attributes.productKind) missingInformation.push('productKind');
  } else if (family === 'safety-helmet') {
    if (!attributes.helmetApplication) missingInformation.push('helmetApplication');
  }

  const tokens = matchingText
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2);
  const normalizedName = matchingText ? titleCase(matchingText.slice(0, 80)) : '';
  const ambiguous =
    !detected ||
    matchingText.length < 4 ||
    /^(?:product|item|device|equipment|goods|thing|unknown|unsupported|test|other)$/i.test(matchingText.trim());
  const categoryMismatch = Boolean(
    options.selectedCategory && options.selectedCategory !== 'other-unsure' && options.selectedCategory !== suggestedCategory,
  );
  const confidence: ConfidenceLevel =
    !detected || ambiguous
      ? 'low'
      : missingInformation.length > 0 || categoryMismatch
        ? 'medium'
        : 'high';

  const alternatives: ProductCategoryId[] = [];
  if (family === 'battery' && suggestedCategory !== 'electrical-equipment') alternatives.push('electrical-equipment');
  if ((family === 'led-television' || family === 'av-equipment' || family === 'mobile-charger') && suggestedCategory !== 'electrical-equipment') {
    alternatives.push('electrical-equipment');
  }
  if (family === 'safety-helmet' && !alternatives.includes('other-unsure')) alternatives.push('other-unsure');

  const baseType = detected?.rule.productType ?? '';
  const derived = deriveProfileSummary(family, attributes);
  const subtype = derived.subtype;

  const explanation = detected
    ? `The description points to a ${baseType}. BIS SmartAssist suggests ${labelForCategoryId(
        suggestedCategory,
      )} as a product area for review. This is a product classification suggestion only, not a regulatory decision.${
        categoryMismatch
          ? ` Your selected area is ${labelForCategoryId(
              options.selectedCategory as ProductCategoryId,
            )}; your selection is kept.`
          : ''
      }`
    : 'The description is too general to choose a product type confidently. Add the product type, material, or intended use, or continue with the manual wizard.';

  const synonyms = detected ? detected.rule.synonyms.slice(0, 8) : [];
  const keywordTokens = tokens.filter((token) => !/^\d+$/.test(token));
  const keywords = Array.from(new Set([...(detected?.rule.keywords ?? []), ...keywordTokens])).slice(0, 12);

  return {
    description,
    normalizedName: normalizedName || cleanProductDescription(rawDescription),
    suggestedCategory,
    alternativeCategories: alternatives.filter((item) => item !== suggestedCategory),
    productFamily: family,
    productType: baseType,
    subtype: subtype.trim(),
    attributes,
    attributeSources,
    intendedApplication: derived.intendedApplication,
    synonyms,
    keywords,
    missingInformation: missingInformation.slice(0, 4),
    ambiguity: ambiguous,
    confidence,
    explanation,
    source: 'built-in',
  };
}

/* -------------------------------------------------------------------------- */
/* Strict validation of AI-generated structured output                        */
/* -------------------------------------------------------------------------- */

const BANNED_OUTPUT_PATTERNS: RegExp[] = [
  /\bIS\s*\/?\s*(?:IEC|ISO)?\s*\d/i,
  /\b(?:CRS|FMCS|ISI\s*mark|hallmarking scheme|quality control order|QCO)\b/i,
  /\b(?:mandatory|compulsory|exempt(?:ed|ion)?|legally sufficient|legally required|certification is required|not required)\b/i,
];

function hasBannedOutput(value: string): boolean {
  return BANNED_OUTPUT_PATTERNS.some((pattern) => pattern.test(value));
}

function cleanShortText(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
  if (text.length < min || text.length > max) return null;
  if (hasBannedOutput(text)) return null;
  return text;
}

const AI_OUTPUT_KEYS = new Set([
  'normalizedName',
  'suggestedCategory',
  'alternativeCategories',
  'productType',
  'subtype',
  'attributes',
  'intendedApplication',
  'synonyms',
  'keywords',
  'missingInformation',
  'ambiguity',
  'confidence',
  'explanation',
]);

export type AiAnalysisResult =
  | { ok: true; profile: ProductProfile }
  | { ok: false; code: 'INVALID_SCHEMA' | 'UNSAFE_OUTPUT' | 'OUT_OF_SCOPE'; message: string };

/**
 * Validates untrusted AI JSON against a strict schema and merges accepted
 * fields over the built-in deterministic profile. Unknown keys, unknown
 * categories, unknown attributes, invented standard numbers or scheme or
 * compliance claims are rejected.
 */
export function validateAndMergeAiAnalysis(
  raw: unknown,
  baseline: ProductProfile,
): AiAnalysisResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, code: 'INVALID_SCHEMA', message: 'The AI product analysis is not a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!AI_OUTPUT_KEYS.has(key)) {
      return { ok: false, code: 'INVALID_SCHEMA', message: 'The AI product analysis contains an unsupported field.' };
    }
  }
  if (!isProductCategoryId(record.suggestedCategory)) {
    return { ok: false, code: 'INVALID_SCHEMA', message: 'The AI product analysis suggested an unsupported category.' };
  }
  // Recognised product families keep the deterministic category. The AI layer
  // may add alternative categories, but it cannot replace a known family
  // category with a less accurate one.
  const suggestedCategory: ProductCategoryId =
    baseline.productFamily !== 'other-unknown' && baseline.suggestedCategory !== 'other-unsure'
      ? baseline.suggestedCategory
      : record.suggestedCategory;
  const allowedCategories = PRODUCT_CATEGORY_DEFINITIONS.map((item) => item.id);
  let alternativeCategories: ProductCategoryId[] = [];
  if (record.alternativeCategories !== undefined) {
    if (!Array.isArray(record.alternativeCategories) || record.alternativeCategories.length > 3) {
      return { ok: false, code: 'INVALID_SCHEMA', message: 'Alternative categories are invalid.' };
    }
    for (const item of record.alternativeCategories) {
      if (!isProductCategoryId(item) || !allowedCategories.includes(item)) {
        return { ok: false, code: 'INVALID_SCHEMA', message: 'An alternative category is not supported.' };
      }
      if (item !== suggestedCategory && !alternativeCategories.includes(item)) alternativeCategories.push(item);
    }
  }

  const attributes: Partial<Record<AttributeKey, string>> = { ...baseline.attributes };
  const attributeSources: Partial<Record<AttributeKey, AttributeSource>> = { ...baseline.attributeSources };
  if (record.attributes !== undefined) {
    if (typeof record.attributes !== 'object' || record.attributes === null || Array.isArray(record.attributes)) {
      return { ok: false, code: 'INVALID_SCHEMA', message: 'Product attributes are invalid.' };
    }
    const explicitChemistry = /(?:li[\s-]?ion|lithium[\s-]?ion|lithium[\s-]?polymer|li[\s-]?poly|lifepo4|lithium[\s-]?iron[\s-]?phosphate|(?:other|another)\s+lithium|lead[\s-]?acid|nickel|ni[\s-]?mh|ni[\s-]?cd)/i.test(baseline.description);
    const explicitOtherLithium = /(?:other|another)\s+lithium/i.test(baseline.description);
    for (const [key, value] of Object.entries(record.attributes as Record<string, unknown>)) {
      if (!isAttributeKey(key)) {
        return { ok: false, code: 'INVALID_SCHEMA', message: 'An AI product attribute is not supported.' };
      }
      if (!isValidAttributeValue(key, value)) {
        return { ok: false, code: 'INVALID_SCHEMA', message: 'An AI product attribute value is not supported.' };
      }
      // The AI layer may not invent a battery chemistry from a generic
      // "lithium battery pack" description. Unknown chemistry stays unknown
      // until the user confirms it.
      if (key === 'batteryChemistry') {
        if (!explicitChemistry) continue;
        if (value === 'other-lithium' && !explicitOtherLithium) continue;
      }
      attributes[key] = value;
      attributeSources[key] = 'inferred';
    }
  }

  const missingInformation: AttributeKey[] = [];
  if (record.missingInformation !== undefined) {
    if (!Array.isArray(record.missingInformation) || record.missingInformation.length > 6) {
      return { ok: false, code: 'INVALID_SCHEMA', message: 'Missing information list is invalid.' };
    }
    for (const item of record.missingInformation) {
      if (!isAttributeKey(item)) {
        return { ok: false, code: 'INVALID_SCHEMA', message: 'A missing-information item is not supported.' };
      }
      if (!missingInformation.includes(item)) missingInformation.push(item);
    }
  }

  function textList(value: unknown, maxItems: number, min: number, max: number): string[] | null {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > maxItems) return null;
    const out: string[] = [];
    for (const item of value) {
      const text = cleanShortText(item, min, max);
      if (!text) return null;
      if (!out.includes(text)) out.push(text);
    }
    return out;
  }

  const synonyms = textList(record.synonyms, 8, 2, 60);
  const keywords = textList(record.keywords, 12, 2, 40);
  if (synonyms === null || keywords === null) {
    return { ok: false, code: 'UNSAFE_OUTPUT', message: 'AI product terms contain unsupported or regulatory text.' };
  }

  let normalizedName = baseline.normalizedName;
  if (record.normalizedName !== undefined) {
    const value = cleanShortText(record.normalizedName, 2, 120);
    if (!value) {
      return { ok: false, code: 'UNSAFE_OUTPUT', message: 'The AI product name is invalid.' };
    }
    normalizedName = value;
  }
  let productType = baseline.productType;
  if (record.productType !== undefined) {
    if (record.productType === '') productType = '';
    else {
      const value = cleanShortText(record.productType, 2, 60);
      if (value === null) return { ok: false, code: 'UNSAFE_OUTPUT', message: 'The AI product type is invalid.' };
      productType = value;
    }
  }
  let subtype = baseline.subtype;
  if (record.subtype !== undefined) {
    if (record.subtype === '') subtype = '';
    else {
      const value = cleanShortText(record.subtype, 2, 60);
      if (value === null) return { ok: false, code: 'UNSAFE_OUTPUT', message: 'The AI product subtype is invalid.' };
      subtype = value;
    }
  }
  let intendedApplication = baseline.intendedApplication;
  if (record.intendedApplication !== undefined) {
    if (record.intendedApplication === null || record.intendedApplication === '') intendedApplication = null;
    else {
      const value = cleanShortText(record.intendedApplication, 2, 120);
      if (value === null) {
        return { ok: false, code: 'UNSAFE_OUTPUT', message: 'The AI intended application is invalid.' };
      }
      intendedApplication = value;
    }
  }
  let explanation = baseline.explanation;
  if (record.explanation !== undefined) {
    const value = cleanShortText(record.explanation, 10, 400);
    if (value === null) return { ok: false, code: 'UNSAFE_OUTPUT', message: 'The AI explanation is invalid.' };
    explanation = value;
  }
  if (record.ambiguity !== undefined && typeof record.ambiguity !== 'boolean') {
    return { ok: false, code: 'INVALID_SCHEMA', message: 'The ambiguity flag must be a boolean.' };
  }
  if (
    record.confidence !== undefined &&
    record.confidence !== 'high' &&
    record.confidence !== 'medium' &&
    record.confidence !== 'low'
  ) {
    return { ok: false, code: 'INVALID_SCHEMA', message: 'The confidence level is invalid.' };
  }

  const ambiguity = typeof record.ambiguity === 'boolean' ? record.ambiguity : baseline.ambiguity;
  const confidence: ConfidenceLevel =
    record.confidence === 'high' || record.confidence === 'medium' || record.confidence === 'low'
      ? record.confidence
      : baseline.confidence;

  return {
    ok: true,
    profile: {
      ...baseline,
      normalizedName,
      suggestedCategory,
      alternativeCategories: alternativeCategories.length > 0 ? alternativeCategories : baseline.alternativeCategories,
      productType,
      subtype,
      attributes,
      attributeSources,
      intendedApplication,
      synonyms: synonyms.length > 0 ? synonyms : baseline.synonyms,
      keywords: keywords.length > 0 ? keywords : baseline.keywords,
      missingInformation: record.missingInformation !== undefined ? missingInformation : baseline.missingInformation,
      ambiguity,
      confidence,
      explanation,
      source: 'ai',
    },
  };
}

/** Re-validates a stored profile before it is trusted by server-side code. */
export function sanitizeStoredProfile(value: unknown): ProductProfile | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const description = typeof record.description === 'string' ? cleanProductDescription(record.description) : '';
  if (description.length < 2) return null;
  const baseline = analyzeProductBuiltIn(description, {
    selectedCategory: isProductCategoryId(record.suggestedCategory) ? record.suggestedCategory : null,
  });
  if (!isProductCategoryId(record.suggestedCategory)) return null;
  const attributes: Partial<Record<AttributeKey, string>> = {};
  const attributeSources: Partial<Record<AttributeKey, AttributeSource>> = {};
  if (typeof record.attributes === 'object' && record.attributes !== null && !Array.isArray(record.attributes)) {
    for (const [key, entry] of Object.entries(record.attributes as Record<string, unknown>)) {
      if (!isAttributeKey(key) || !isValidAttributeValue(key, entry)) continue;
      attributes[key] = entry;
      const source = (record.attributeSources as Record<string, unknown> | undefined)?.[key];
      attributeSources[key] = source === 'user-confirmed' ? 'user-confirmed' : 'inferred';
    }
  }
  return {
    ...baseline,
    description,
    normalizedName:
      typeof record.normalizedName === 'string' && record.normalizedName.trim().length > 0
        ? record.normalizedName.trim().slice(0, 120)
        : baseline.normalizedName,
    suggestedCategory: record.suggestedCategory,
    attributes,
    attributeSources,
    confidence:
      record.confidence === 'high' || record.confidence === 'medium' || record.confidence === 'low'
        ? record.confidence
        : baseline.confidence,
    source: record.source === 'ai' ? 'ai' : 'built-in',
  };
}
