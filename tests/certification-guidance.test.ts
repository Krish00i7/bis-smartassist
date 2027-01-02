import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOGUE_CATEGORIES,
  CATALOGUE_CATEGORY_MAPPINGS,
  analyzeProductBuiltIn,
} from '../src/lib/icge/productProfile.ts';
import {
  ALL_GUIDANCE_NEEDS,
  PRODUCT_CATEGORY_OPTIONS,
  checklistProgressCount,
  generateGuidance,
  validateGuidanceStep,
  wantsGuidanceNeed,
  type CatalogueStandardLike,
  type GuidanceInput,
} from '../src/lib/certificationGuidance.ts';

function standard(overrides: Partial<CatalogueStandardLike>): CatalogueStandardLike {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    is_number: 'IS 456:2000',
    title: 'Plain and reinforced concrete - Code of practice (Fourth Revision)',
    publication_year: 2000,
    category: 'Construction & Materials',
    description: 'Code of practice for plain and reinforced concrete in construction.',
    standard_status: 'published',
    official_reference_url: 'https://standards.bis.gov.in/website/standard-details?encryptedId=abc',
    last_verified_at: '2026-12-23',
    review_status: 'published',
    ...overrides,
  };
}

const CATALOGUE: CatalogueStandardLike[] = [
  standard({
    id: 'std-electronics-1',
    is_number: 'IS/IEC 62368 (Part 1):2023',
    title: 'Audio Video Information and Communication Technology Equipment - Part 1: Safety Requirements',
    publication_year: 2023,
    category: 'Electronics & IT',
    description: 'Safety requirements for audio, video, information and communication technology equipment.',
  }),
  standard({
    id: 'std-electronics-2',
    is_number: 'IS 16046 (Part 2):2018',
    title: 'Secondary Cells and Batteries - Safety Requirements Part 2 Lithium Systems',
    publication_year: 2018,
    category: 'Electronics & IT',
    description: 'Safety requirements for portable sealed secondary lithium cells and batteries.',
  }),
  standard({
    id: 'std-cement',
    is_number: 'IS 269:2015',
    title: 'Ordinary portland cement - Specification (Sixth Revision)',
    publication_year: 2015,
    category: 'Construction & Materials',
    description: 'Specification for ordinary portland cement. Lists mandatory certification on the BIS portal.',
  }),
  standard({
    id: 'std-jewellery',
    is_number: 'IS 1417:2016',
    title: 'Gold and gold alloys, jewellery/artefacts - Fineness and marking - Specification',
    publication_year: 2016,
    category: 'Consumer Products',
    description: 'Specification for the fineness and marking of gold and gold alloys used in jewellery.',
  }),
  standard({
    id: 'std-toys',
    is_number: 'IS 9873 (Part 1):2025',
    title: 'Safety of Toys Part 1: Safety Aspects Related to Mechanical and Physical Properties',
    publication_year: 2025,
    category: 'Consumer Products',
    description: 'Safety requirements for toys, Part 1: mechanical and physical properties.',
  }),
];

function input(overrides: Partial<GuidanceInput> = {}): GuidanceInput {
  return {
    productName: 'Lithium battery pack',
    productCategory: 'electronics-it',
    entityRole: 'manufacturer',
    intendedMarket: 'india',
    certificationStatus: 'not-started',
    guidanceNeeds: [...ALL_GUIDANCE_NEEDS],
    ...overrides,
  };
}

test('lithium battery with unknown application gets general scheme references only, not product-specific routes', () => {
  const result = generateGuidance(input(), CATALOGUE);
  assert.equal(result.sufficient, false);
  assert.deepEqual(result.schemes.map((item) => item.id), ['crs', 'product-certification']);
  assert.ok(result.schemes.every((item) => item.evidenceClass === 'general-reference'));
  assert.ok(result.schemes.every((item) => item.verificationActions && item.verificationActions.length > 0));
  assert.ok(result.insufficientReasons.some((line) => /No product-specific certification route is established/i.test(line)));
  assert.match(result.summary, /No product-specific certification route is established/i);
  assert.match(result.schemes[0].why, /notified electronics and IT goods/i);
  assert.deepEqual(
    result.standards.map((item) => item.standard.is_number),
    ['IS 16046 (Part 2):2018'],
  );
  assert.equal(result.standards[0].relevance, 'conditional');
  assert.equal(result.standards[0].relevanceLabel, 'Conditional match');
  assert.ok(result.standards.every((item) => /does not show that the standard applies/i.test(item.reason)));
  assert.ok(result.productProfile);
  assert.ok(result.roadmap && result.roadmap.stages.length > 0);
  assert.ok(result.limitations.length > 0);
  assert.ok(result.steps.some((step) => step.schemeId === 'crs'));
  assert.ok(result.steps.some((step) => step.schemeId === 'product-certification'));
  assert.ok(result.checklist.some((item) => item.id === 'crs-notification'));
  assert.ok(result.checklist.some((item) => item.id === 'pc-test-report'));
  assert.ok(result.links.some((link) => link.url === 'https://crsbis.in/'));
  assert.ok(result.limitations.some((line) => /not legal advice/i.test(line)));
  assert.ok(result.confirmationItems.some((line) => /exact product is covered/i.test(line)));
});

test('portable lithium-ion battery manufacturer gets conditional CRS and Product Certification routes with catalogue records', () => {
  const result = generateGuidance(
    input({
      productName: 'Portable lithium-ion battery pack',
      productCategory: 'electronics-it',
      productProfile: {
        ...analyzeProductBuiltIn('Portable lithium-ion battery pack', { selectedCategory: 'electronics-it' }),
        attributes: { batteryForm: 'pack', batteryApplication: 'portable-electronics', batteryChemistry: 'lithium-ion' },
        attributeSources: {
          batteryForm: 'inferred',
          batteryApplication: 'user-confirmed',
          batteryChemistry: 'user-confirmed',
        },
        missingInformation: [],
      },
    }),
    CATALOGUE,
  );
  assert.equal(result.sufficient, true);
  assert.deepEqual(result.schemes.map((item) => item.id), ['crs', 'product-certification']);
  assert.ok(result.schemes.every((item) => item.evidenceClass === 'conditional'));
  assert.deepEqual(result.standards.map((item) => item.standard.is_number), ['IS 16046 (Part 2):2018']);
  assert.equal(result.standards[0].relevance, 'strong');
  assert.ok(result.standards.every((item) => /does not show that the standard applies/i.test(item.reason)));
  assert.ok(result.productProfile);
  assert.ok(result.roadmap && result.roadmap.stages.length > 0);
  const flattenedSteps = result.roadmap?.stages.flatMap((stage) => stage.guidanceSteps ?? []) ?? [];
  assert.ok(flattenedSteps.length > 0);
  assert.ok(flattenedSteps.some((step) => /Confirm that the product is notified under CRS/i.test(step.title)));
  assert.ok(result.limitations.length > 0);
  assert.ok(result.steps.some((step) => step.schemeId === 'crs'));
  assert.ok(result.steps.some((step) => step.schemeId === 'product-certification'));
  assert.ok(result.checklist.some((item) => item.id === 'crs-notification'));
  assert.ok(result.checklist.some((item) => item.id === 'pc-test-report'));
  assert.ok(result.links.some((link) => link.url === 'https://crsbis.in/'));
  assert.ok(result.limitations.some((line) => /not legal advice/i.test(line)));
  assert.ok(result.confirmationItems.some((line) => /exact product is covered/i.test(line)));
});

test('industrial lithium battery does not present CRS or Product Certification as product-specific routes', () => {
  const baseline = analyzeProductBuiltIn('Industrial lithium-ion battery pack', { selectedCategory: 'electronics-it' });
  const result = generateGuidance(
    input({
      productName: 'Industrial lithium-ion battery pack',
      productCategory: 'electronics-it',
      productProfile: {
        ...baseline,
        attributes: { ...baseline.attributes, batteryForm: 'pack', batteryApplication: 'industrial-equipment', batteryChemistry: 'lithium-ion' },
        attributeSources: {
          batteryForm: 'inferred',
          batteryApplication: 'user-confirmed',
          batteryChemistry: 'user-confirmed',
        },
        missingInformation: [],
      },
    }),
    CATALOGUE,
  );
  assert.equal(result.sufficient, false);
  assert.deepEqual(result.schemes.map((item) => item.id), ['crs', 'product-certification']);
  assert.ok(result.schemes.every((item) => item.evidenceClass === 'general-reference'));
  assert.equal(result.standards.length, 0);
  assert.ok(result.catalogueLimitations.some((line) => /does not include a verified record/i.test(line)));
  assert.ok(result.insufficientReasons.some((line) => /No product-specific certification route is established/i.test(line)));
});

test('wrong category gold necklace uses product facts for Hallmarking instead of category routes', () => {
  const result = generateGuidance(
    input({ productName: 'Gold necklace', productCategory: 'electrical-equipment' }),
    CATALOGUE,
  );
  assert.deepEqual(result.schemes.map((item) => item.id), ['hallmarking']);
  assert.equal(result.schemes[0].evidenceClass, 'evidence-supported');
  assert.ok(result.standards.some((item) => item.standard.is_number === 'IS 1417:2016'));
});

test('every published catalogue category is explicitly mapped to a guidance category', () => {
  assert.equal(CATALOGUE_CATEGORIES.length, 8);
  assert.equal(CATALOGUE_CATEGORY_MAPPINGS.length, 8);
  assert.deepEqual(
    CATALOGUE_CATEGORY_MAPPINGS.map((item) => item.catalogueCategory).sort(),
    [...CATALOGUE_CATEGORIES].sort(),
  );
  for (const mapping of CATALOGUE_CATEGORY_MAPPINGS) {
    assert.ok(PRODUCT_CATEGORY_OPTIONS.some((option) => option.id === mapping.guidanceCategoryId));
  }
  for (const category of ['Industrial Equipment', 'Jewellery', 'Safety Products']) {
    assert.ok(CATALOGUE_CATEGORY_MAPPINGS.some((item) => item.catalogueCategory === category));
  }
});

test('gold jewellery manufacturer gets Hallmarking and only the jewellery catalogue record', () => {
  const result = generateGuidance(
    input({ productName: 'Gold necklace', productCategory: 'jewellery-precious-metals' }),
    CATALOGUE,
  );
  assert.equal(result.sufficient, true);
  assert.deepEqual(result.schemes.map((item) => item.id), ['hallmarking']);
  assert.deepEqual(result.standards.map((item) => item.standard.is_number), ['IS 1417:2016']);
  assert.ok(result.checklist.some((item) => item.id === 'hm-centre'));
  assert.ok(result.checklist.some((item) => item.id === 'hm-jeweller-registration'));
  assert.ok(result.links.some((link) => link.url === 'https://crsbis.in/') === false);
  assert.match(result.summary, /not a decision that any scheme applies/i);
});

test('foreign manufacturer for India gets FMCS and CRS for electronics, with official confirmation needed', () => {
  const result = generateGuidance(input({ entityRole: 'foreign-manufacturer' }), CATALOGUE);
  assert.equal(result.sufficient, true);
  assert.deepEqual(result.schemes.map((item) => item.id), ['crs', 'fmcs']);
  assert.ok(result.checklist.some((item) => item.id === 'fmcs-scope'));
  assert.ok(result.checklist.some((item) => item.id === 'fmcs-application'));
  assert.ok(result.confirmationItems.some((line) => /manufacturers located outside India/i.test(line)));
});

test('outside-India market returns an honest insufficient-information result without standards or schemes', () => {
  const result = generateGuidance(input({ intendedMarket: 'outside-india' }), CATALOGUE);
  assert.equal(result.sufficient, false);
  assert.equal(result.schemes.length, 0);
  assert.equal(result.standards.length, 0);
  assert.equal(result.checklist.length, 0);
  assert.ok(result.insufficientReasons.some((line) => /markets outside India/i.test(line)));
  assert.ok(result.limitations.length > 0);
  assert.ok(result.links.some((link) => link.url === 'https://www.bis.gov.in/'));
});

test('importer and non-jewellery retailer do not get a guessed route', () => {
  const importer = generateGuidance(input({ entityRole: 'importer' }), CATALOGUE);
  assert.equal(importer.sufficient, false);
  assert.equal(importer.schemes.length, 0);
  assert.ok(importer.insufficientReasons.some((line) => /do not describe a separate BIS application route for importers/i.test(line)));

  const retailer = generateGuidance(
    input({ entityRole: 'retailer', productCategory: 'food-products', productName: 'Bottled water' }),
    CATALOGUE,
  );
  assert.equal(retailer.sufficient, false);
  assert.equal(retailer.schemes.length, 0);
  assert.ok(retailer.insufficientReasons.some((line) => /do not give a separate certification route for retailers/i.test(line)));
});

test('jewellery retailer gets Hallmarking guidance with a retailer-specific why statement', () => {
  const result = generateGuidance(
    input({ entityRole: 'retailer', productCategory: 'jewellery-precious-metals', productName: 'Silver anklet' }),
    CATALOGUE,
  );
  assert.equal(result.sufficient, true);
  assert.deepEqual(result.schemes.map((item) => item.id), ['hallmarking']);
  assert.match(result.schemes[0].why, /retailer duties/i);
});

test('missing product name and unknown category produce insufficient-information reasons', () => {
  const missing = generateGuidance(input({ productName: ' ' }), CATALOGUE);
  assert.equal(missing.sufficient, false);
  assert.ok(missing.insufficientReasons.some((line) => /product name/i.test(line)));

  const unknown = generateGuidance(input({ productName: 'Unknown item', productCategory: 'other-unsure' }), CATALOGUE);
  assert.equal(unknown.sufficient, false);
  assert.ok(unknown.insufficientReasons.some((line) => /does not infer a certification scheme/i.test(line)));
});

test('existing status adds personalised checklist items and progress counts work', () => {
  const testing = generateGuidance(input({ certificationStatus: 'testing-done' }), CATALOGUE);
  assert.ok(testing.checklist.some((item) => item.id === 'status-testing-done'));
  const licence = generateGuidance(input({ certificationStatus: 'licence-or-registration' }), CATALOGUE);
  assert.ok(licence.checklist.some((item) => item.id === 'status-licence'));
  const unsure = generateGuidance(input({ certificationStatus: 'unsure' }), CATALOGUE);
  assert.ok(unsure.checklist.some((item) => item.id === 'status-unsure'));

  const progress = { 'product-and-location': true, 'crs-notification': true, 'unknown-item': true };
  assert.equal(checklistProgressCount(testing.checklist, progress), 2);
});

test('product keywords prioritise a catalogue record within the broad category', () => {
  const result = generateGuidance(
    input({ productName: 'Ordinary portland cement', productCategory: 'construction-materials' }),
    CATALOGUE,
  );
  assert.equal(result.standards[0]?.standard.is_number, 'IS 269:2015');
});

test('guidance needs filter which optional sections the UI should show, while limitations stay mandatory', () => {
  assert.equal(wantsGuidanceNeed(['steps'], 'steps'), true);
  assert.equal(wantsGuidanceNeed(['steps'], 'standards'), false);
  assert.equal(wantsGuidanceNeed([], 'standards'), true);
  const result = generateGuidance(input({ guidanceNeeds: ['schemes'] }), CATALOGUE);
  assert.ok(result.limitations.length > 0);
  assert.ok(result.confirmationItems.length > 0);
});

test('step validation catches missing inputs and allows a complete final step', () => {
  const empty = input({ productName: '', guidanceNeeds: [] });
  assert.match(validateGuidanceStep(empty, 1) ?? '', /product name/i);
  assert.equal(validateGuidanceStep(input(), 1), null);
  assert.equal(validateGuidanceStep(input(), 2), null);
  assert.match(validateGuidanceStep(empty, 3) ?? '', /at least one guidance requirement/i);
  assert.equal(validateGuidanceStep(input(), 3), null);
});
