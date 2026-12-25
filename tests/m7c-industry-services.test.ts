import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INDUSTRY_GUIDES,
  assistantHrefForIndustry,
  certificationPathForIndustry,
  selectIndustryStandards,
} from '../src/lib/industryGuides.ts';
import { BIS_SERVICES, getBisService } from '../src/data/bisServices.ts';
import type { CatalogueStandardLike } from '../src/lib/certificationGuidance.ts';

function standard(overrides: Partial<CatalogueStandardLike>): CatalogueStandardLike {
  return {
    id: 'std-1',
    is_number: 'IS 456:2000',
    title: 'Plain and reinforced concrete - Code of practice',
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
    id: 'std-electronics',
    is_number: 'IS/IEC 62368 (Part 1):2023',
    title: 'Audio Video Information and Communication Technology Equipment - Safety Requirements',
    category: 'Electronics & IT',
  }),
  standard({
    id: 'std-electronics-draft',
    is_number: 'IS 9999:2025',
    title: 'Draft electronics record',
    category: 'Electronics & IT',
    review_status: 'draft',
  }),
  standard({
    id: 'std-jewellery',
    is_number: 'IS 1417:2016',
    title: 'Gold and gold alloys, jewellery/artefacts - Fineness and marking - Specification',
    category: 'Consumer Products',
  }),
  standard({
    id: 'std-toys',
    is_number: 'IS 9873 (Part 1):2025',
    title: 'Safety of Toys Part 1: Safety Aspects Related to Mechanical and Physical Properties',
    category: 'Consumer Products',
  }),
  standard({
    id: 'std-concrete',
    is_number: 'IS 456:2000',
    category: 'Construction & Materials',
  }),
];

test('six industry guides cover the existing catalogue categories', () => {
  assert.deepEqual(
    INDUSTRY_GUIDES.map((guide) => guide.catalogueCategory),
    [
      'Electronics & IT',
      'Construction & Materials',
      'Food Products',
      'Electrical Equipment',
      'Consumer Products',
      'Consumer Products',
    ],
  );
  assert.deepEqual(
    INDUSTRY_GUIDES.map((guide) => guide.name),
    [
      'Electronics and IT',
      'Construction and Materials',
      'Food Products',
      'Electrical Equipment',
      'Consumer Products',
      'Jewellery and Precious Metals',
    ],
  );
});

test('every industry guide has useful content, routes, steps, links, and actions', () => {
  for (const guide of INDUSTRY_GUIDES) {
    assert.ok(guide.overview.length > 120, `${guide.name} needs an overview`);
    assert.ok(guide.routes.length > 0, `${guide.name} needs routes`);
    assert.ok(guide.prepSteps.length >= 3, `${guide.name} needs preparation steps`);
    assert.ok(guide.links.length > 0, `${guide.name} needs official links`);
    assert.ok(guide.links.every((link) => link.url.startsWith('https://')));
    assert.ok(guide.routes.every((route) => route.guideUrl.startsWith('https://')));
    assert.ok(certificationPathForIndustry(guide).includes(`category=${guide.id}`));
    assert.ok(assistantHrefForIndustry(guide).startsWith('/app/assistant?q='));
  }
});

test('industry guide catalogue matching uses published category records only', () => {
  const electronics = INDUSTRY_GUIDES.find((guide) => guide.id === 'electronics-it');
  const construction = INDUSTRY_GUIDES.find((guide) => guide.id === 'construction-materials');
  assert.ok(electronics);
  assert.ok(construction);
  assert.deepEqual(
    selectIndustryStandards(electronics, CATALOGUE).map((record) => record.id),
    ['std-electronics'],
  );
  assert.deepEqual(
    selectIndustryStandards(construction, CATALOGUE).map((record) => record.id),
    ['std-concrete'],
  );
});

test('jewellery guide shows only precious metal related Consumer Products records', () => {
  const jewellery = INDUSTRY_GUIDES.find((guide) => guide.id === 'jewellery-precious-metals');
  assert.ok(jewellery);
  assert.deepEqual(
    selectIndustryStandards(jewellery, CATALOGUE).map((record) => record.id),
    ['std-jewellery'],
  );
});

test('BIS services directory includes the six required services with safe links and internal actions', () => {
  const expectedIds = [
    'product-certification',
    'crs',
    'hallmarking',
    'standards-discovery',
    'testing-laboratory-services',
    'consumer-complaints',
  ];
  assert.deepEqual(BIS_SERVICES.map((service) => service.id), expectedIds);

  const allowedHosts = new Set(['www.bis.gov.in', 'standards.bis.gov.in', 'crsbis.in', 'www.manakonline.in']);
  for (const service of BIS_SERVICES) {
    assert.ok(service.purpose.length > 20, `${service.name} needs a purpose`);
    assert.ok(service.explanation.length > 0, `${service.name} needs an explanation`);
    assert.ok(service.confirmOnOfficialPage.length > 0, `${service.name} needs official checks`);
    assert.ok(service.links.length > 0, `${service.name} needs official links`);
    assert.ok(service.actions.length > 0, `${service.name} needs BIS SmartAssist actions`);
    for (const link of service.links) {
      const url = new URL(link.url);
      assert.equal(url.protocol, 'https:');
      assert.ok(allowedHosts.has(url.hostname), `Unexpected host for ${service.name}: ${url.hostname}`);
    }
    for (const action of service.actions) {
      assert.ok(action.to.startsWith('/app/'), `Internal action for ${service.name} must stay in the app`);
    }
  }
});

test('CRS and Hallmarking services preselect the right certification category', () => {
  const crs = getBisService('crs');
  const hallmarking = getBisService('hallmarking');
  assert.ok(crs.actions.some((action) => action.to === '/app/certification?category=electronics-it'));
  assert.ok(
    hallmarking.actions.some((action) => action.to === '/app/certification?category=jewellery-precious-metals'),
  );
  assert.equal(getBisService('not-a-service').id, 'product-certification');
});
