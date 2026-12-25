import test from 'node:test';
import assert from 'node:assert/strict';
import { repairMojibake } from '../src/lib/textEncoding.ts';

function brokenUtf8(text: string): string {
  return Buffer.from(text, 'utf8').toString('latin1');
}

test('repairs mojibake in a saved conversation title', () => {
  const broken =
    'Explain IS 1786:2008 (High Strength Deformed Steel Bars and' +
    String.fromCharCode(0xe2, 0x20ac, 0xa6);
  assert.equal(
    repairMojibake(broken),
    'Explain IS 1786:2008 (High Strength Deformed Steel Bars and…',
  );
});

test('repairs mojibake in catalogue citation labels and notes', () => {
  const label = brokenUtf8('IS 1786:2008 — High Strength Deformed Steel Bars');
  const cp1252Label =
    'IS 1786:2008 ' + String.fromCharCode(0xe2, 0x20ac, 0x201d) + ' High Strength Deformed Steel Bars';
  const note = brokenUtf8('Verified catalogue record · BIS Standards Portal');
  assert.equal(repairMojibake(label), 'IS 1786:2008 — High Strength Deformed Steel Bars');
  assert.equal(repairMojibake(cp1252Label), 'IS 1786:2008 — High Strength Deformed Steel Bars');
  assert.equal(repairMojibake(note), 'Verified catalogue record · BIS Standards Portal');
});

test('repairs broken Tamil, Hindi, and accented Latin text', () => {
  const samples = ['தமிழ் வாழ்க', 'हिन्दी में उत्तर', 'Café déjà vu', 'Hello 😊'];
  for (const sample of samples) {
    assert.equal(repairMojibake(brokenUtf8(sample)), sample);
  }
});

test('preserves valid Tamil and other multilingual text unchanged', () => {
  const samples = [
    'BIS Hallmark என்றால் என்ன? தமிழில் விளக்கவும்.',
    'भारतीय मानक क्या हैं?',
    'Café déjà vu',
    'à bientôt',
    'Hello 😊',
  ];
  for (const sample of samples) {
    assert.equal(repairMojibake(sample), sample);
  }
});
