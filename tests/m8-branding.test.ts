import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_DESCRIPTION,
  APP_NAME,
  APP_TAGLINE,
  INDEPENDENCE_DISCLAIMER,
  isOriginalGuideNote,
  normalizeLegacyBrandText,
} from '../src/lib/brand.ts';

test('Milestone 8 brand constants match the approved identity', () => {
  assert.equal(APP_NAME, 'BIS SmartAssist');
  assert.equal(APP_TAGLINE, 'Standards. Certification. Intelligence.');
  assert.equal(
    APP_DESCRIPTION,
    'Your intelligent assistant for Indian Standards, certification guidance and BIS services.',
  );
  assert.equal(
    INDEPENDENCE_DISCLAIMER,
    'BIS SmartAssist is an independent academic project. It is not affiliated with or endorsed by the Bureau of Indian Standards (BIS).',
  );
});

test('old brand text is normalized without changing URLs or identifiers', () => {
  assert.equal(
    normalizeLegacyBrandText("ManakMitra's original guide"),
    "BIS SmartAssist's original guide",
  );
  assert.equal(normalizeLegacyBrandText('ORIGINAL MANAKMITRA GUIDE'), 'ORIGINAL BIS SMARTASSIST GUIDE');
  assert.equal(normalizeLegacyBrandText('Manak Mitra tools'), 'BIS SmartAssist tools');
  assert.equal(
    normalizeLegacyBrandText('https://manakmitra-g766dg-preview.freebuff.site'),
    'https://manakmitra-g766dg-preview.freebuff.site',
  );
});

test('original-guide note detection accepts current and old notes only', () => {
  assert.equal(isOriginalGuideNote('BIS SmartAssist original guide · BIS SmartAssist Editorial'), true);
  assert.equal(isOriginalGuideNote('ManakMitra original guide · ManakMitra Editorial'), true);
  assert.equal(isOriginalGuideNote('Verified catalogue record · BIS Standards Portal'), false);
  assert.equal(isOriginalGuideNote(undefined), false);
});
