import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidExpectedTimestamp,
  isValidHttpsReferenceUrl,
  normalizeIsoTimestamp,
  parsePathCreatePayload,
  parseSourcesUpdatePayload,
  parseVerifyEvidencePayload,
  validateCanonicalPathInput,
} from '../validation.ts';

test('canonical path: valid exact paths pass', () => {
  const valid: Array<[string, string]> = [
    ['/', '/'],
    ['/product/overview', '/product/overview'],
    ['/a-b_c.d~e', '/a-b_c.d~e'],
    ['https://www.bis.gov.in', '/'],
    ['https://www.bis.gov.in/product/overview', '/product/overview'],
    ['/product/overview/', '/product/overview/'],
    ['https://www.bis.gov.in/product/overview/', '/product/overview/'],
    ['/a-b_c.d~e/', '/a-b_c.d~e/'],
    ['/a%62c', '/abc'],
  ];
  for (const [input, expected] of valid) {
    const result = validateCanonicalPathInput(input);
    assert.equal(result.ok, true, input);
    if (result.ok) assert.equal(result.path, expected, input);
  }
});

test('canonical path: query, fragment, wrong hosts, credentials, ports, schemes rejected', () => {
  const invalid = [
    '/product?x=1',
    '/product#part',
    'https://www.bis.gov.in/product?x=1',
    'https://www.bis.gov.in/product#part',
    'bis.gov.in/product',
    'https://bis.gov.in/product',
    'https://standards.bis.gov.in/product',
    'standards.bis.gov.in/product',
    'https://www.bis.gov.in.evil.test/product',
    'https://www.bis.gov.in./product',
    'HTTPS://www.bis.gov.in/product',
    'https://WWW.BIS.GOV.IN/product',
    'http://www.bis.gov.in/product',
    'https://user@www.bis.gov.in/product',
    'https://user:pass@www.bis.gov.in/product',
    'https://www.bis.gov.in:443/product',
    '//www.bis.gov.in/product',
    'www.bis.gov.in/product',
    'https://www.bis.gov.in',
    ' https://www.bis.gov.in/product',
  ];
  for (const input of invalid) {
    if (input === 'https://www.bis.gov.in') continue;
    const result = validateCanonicalPathInput(input);
    assert.equal(result.ok, false, input);
  }
});

test('canonical path: encoded traversal, separators, double encoding, NUL and control rejected', () => {
  const cases: Array<[string, string]> = [
    ['/%2e%2e/admin', 'PATH_DOT_SEGMENT'],
    ['/%2E%2E/', 'PATH_DOT_SEGMENT'],
    ['/a/%2e%2e/b', 'PATH_DOT_SEGMENT'],
    ['/%2e/admin', 'PATH_DOT_SEGMENT'],
    ['/a%2fb', 'PATH_INVALID_SEGMENT'],
    ['/a%2Fb', 'PATH_INVALID_SEGMENT'],
    ['/a%5cb', 'PATH_INVALID_SEGMENT'],
    ['/a%5Cb', 'PATH_INVALID_SEGMENT'],
    ['/a\\b', 'PATH_INVALID_CHARS'],
    ['/%252e%252e/', 'PATH_DOUBLE_ENCODED'],
    ['/a%252fb', 'PATH_DOUBLE_ENCODED'],
    ['/%00/', 'PATH_INVALID_SEGMENT'],
    ['/a%0a', 'PATH_INVALID_SEGMENT'],
    ['/a%0d', 'PATH_INVALID_SEGMENT'],
    ['/a%09', 'PATH_INVALID_SEGMENT'],
    ['/%', 'PATH_INVALID_ENCODING'],
    ['/%2', 'PATH_INVALID_ENCODING'],
    ['/%zz', 'PATH_INVALID_ENCODING'],
    ['/a/./b', 'PATH_DOT_SEGMENT'],
    ['/a/../b', 'PATH_DOT_SEGMENT'],
    ['/./', 'PATH_DOT_SEGMENT'],
    ['/a/./', 'PATH_DOT_SEGMENT'],
    ['/a/../', 'PATH_DOT_SEGMENT'],
    ['/..', 'PATH_DOT_SEGMENT'],
    ['/a//b', 'PATH_EMPTY_SEGMENT'],
    ['/a//', 'PATH_EMPTY_SEGMENT'],
    ['//', 'PATH_EMPTY_SEGMENT'],
    ['/a%2Fb/', 'PATH_INVALID_SEGMENT'],
  ];
  for (const [input, code] of cases) {
    const result = validateCanonicalPathInput(input);
    assert.equal(result.ok, false, input);
    if (!result.ok) assert.equal(result.code, code, input);
  }
});

test('canonical path: non-ASCII, reserved characters and PDF paths rejected', () => {
  const invalid = [
    '/café',
    '/%C3%A9',
    '/a b',
    '/a:b',
    '/a@b',
    '/a;b',
    '/a+b',
    '/file.pdf',
    '/FILE.PDF',
    '/docs/brochure.pdf',
  ];
  for (const input of invalid) {
    assert.equal(validateCanonicalPathInput(input).ok, false, input);
  }
  const pdf = validateCanonicalPathInput('/docs/brochure.pdf');
  assert.equal(pdf.ok, false);
  if (!pdf.ok) assert.equal(pdf.code, 'PDF_PATH_NOT_ALLOWED');

  assert.equal(validateCanonicalPathInput('/' + 'a'.repeat(301)).ok, false);
  assert.equal(validateCanonicalPathInput('/' + 'a'.repeat(299) + '/').ok, false);
});

test('reference URL validation accepts HTTPS only', () => {
  assert.equal(isValidHttpsReferenceUrl('https://www.bis.gov.in/terms', 500), true);
  assert.equal(isValidHttpsReferenceUrl('http://www.bis.gov.in/terms', 500), false);
  assert.equal(isValidHttpsReferenceUrl('https://user:pass@example.test/a', 500), false);
  assert.equal(isValidHttpsReferenceUrl('https://example.test/a b', 500), false);
  assert.equal(isValidHttpsReferenceUrl('', 500), false);
});

test('timestamp normalization accepts date and ISO datetime only', () => {
  assert.equal(normalizeIsoTimestamp('2026-12-18'), '2026-12-18T00:00:00.000Z');
  assert.equal(normalizeIsoTimestamp('2026-12-18T10:00:00+05:30'), '2026-12-18T04:30:00.000Z');
  assert.equal(normalizeIsoTimestamp(null), null);
  assert.equal(normalizeIsoTimestamp('not-a-date'), undefined);
  assert.equal(normalizeIsoTimestamp('2026-13-40'), undefined);
});

test('expected_updated_at validation accepts full ISO timestamps and preserves precision', () => {
  assert.equal(isValidExpectedTimestamp('2026-12-20T09:00:00.000Z'), true);
  assert.equal(isValidExpectedTimestamp('2026-12-20T09:00:00.123456+00:00'), true);
  assert.equal(isValidExpectedTimestamp('2026-12-20T09:00:00+05:30'), true);
  assert.equal(isValidExpectedTimestamp('2026-12-20'), false);
  assert.equal(isValidExpectedTimestamp('2026-12-20T09:00:00'), false);
  assert.equal(isValidExpectedTimestamp('2026-12-20T09:00:00.1234567Z'), false);
  assert.equal(isValidExpectedTimestamp(null), false);
  assert.equal(isValidExpectedTimestamp(123), false);

  const parsed = parseSourcesUpdatePayload({
    source_id: '11111111-1111-4111-8111-111111111111',
    expected_updated_at: '2026-12-20T09:00:00.123456+00:00',
    name: 'Precise name',
  });
  assert.equal(parsed.expected_updated_at, '2026-12-20T09:00:00.123456+00:00');
  assert.throws(() =>
    parseSourcesUpdatePayload({
      source_id: '11111111-1111-4111-8111-111111111111',
      name: 'Missing timestamp',
    }),
  );
});

test('payload validators reject forbidden verifier fields and PDF input', () => {
  assert.throws(
    () => parsePathCreatePayload({ source_id: '11111111-1111-4111-8111-111111111111', path: '/a.pdf' }),
    /Validation failed/,
  );
  assert.throws(() =>
    parseVerifyEvidencePayload({
      path_id: '11111111-1111-4111-8111-111111111111',
      check: 'public_access',
      decision: 'verified',
      verified_by: '11111111-1111-4111-8111-111111111111',
    }),
  );
  assert.throws(() =>
    parseVerifyEvidencePayload({
      path_id: '11111111-1111-4111-8111-111111111111',
      check: 'collection',
      decision: 'verified',
      evidence_url: 'https://example.test/evidence',
    }),
  );
});
