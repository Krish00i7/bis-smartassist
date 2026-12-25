/**
 * Safe display-time repair for common UTF-8 mojibake.
 *
 * Text that was decoded as Latin-1 or Windows-1252 often contains sequences
 * such as "â€”" or "Â·" instead of an em dash or middle dot. This helper tries
 * a strict UTF-8 decode only for runs that look like mojibake. Valid text in
 * Tamil, Hindi, and other scripts is not in the byte map, so it stays intact.
 * If the strict decode fails, the original text is returned unchanged.
 */

const CP1252_EXTRA_BYTES: [string, number][] = [
  ['€', 0x80],
  ['‚', 0x82],
  ['ƒ', 0x83],
  ['„', 0x84],
  ['…', 0x85],
  ['†', 0x86],
  ['‡', 0x87],
  ['ˆ', 0x88],
  ['‰', 0x89],
  ['Š', 0x8a],
  ['‹', 0x8b],
  ['Œ', 0x8c],
  ['Ž', 0x8e],
  ['‘', 0x91],
  ['’', 0x92],
  ['“', 0x93],
  ['”', 0x94],
  ['•', 0x95],
  ['–', 0x96],
  ['—', 0x97],
  ['˜', 0x98],
  ['™', 0x99],
  ['š', 0x9a],
  ['›', 0x9b],
  ['œ', 0x9c],
  ['ž', 0x9e],
  ['Ÿ', 0x9f],
];

const BYTE_BY_CHAR = new Map<string, number>();
for (let byte = 0; byte <= 0xff; byte += 1) {
  BYTE_BY_CHAR.set(String.fromCharCode(byte), byte);
}
for (const [char, byte] of CP1252_EXTRA_BYTES) {
  BYTE_BY_CHAR.set(char, byte);
}

// Common first characters of UTF-8 text that was decoded as Latin-1/1252.
// A candidate run is decoded only when strict UTF-8 decoding succeeds.
const MOJIBAKE_HINT = /[ÃÂâðÐÑÎÏà]/;

function decodeRun(run: string): string {
  if (run.length < 2 || !MOJIBAKE_HINT.test(run)) return run;
  const bytes: number[] = [];
  for (const char of run) {
    const byte = BYTE_BY_CHAR.get(char);
    if (byte === undefined) return run;
    bytes.push(byte);
  }
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
    return decoded.length > 0 && decoded !== run ? decoded : run;
  } catch {
    return run;
  }
}

function repairOnce(input: string): string {
  let output = '';
  let run = '';

  const flushRun = () => {
    if (run) {
      output += decodeRun(run);
      run = '';
    }
  };

  for (const char of input) {
    if (BYTE_BY_CHAR.has(char)) {
      run += char;
    } else {
      flushRun();
      output += char;
    }
  }
  flushRun();
  return output;
}

/** Repairs common mojibake patterns while preserving valid multilingual text. */
export function repairMojibake(input: string): string {
  if (!input) return input;
  let current = input;
  for (let depth = 0; depth < 2; depth += 1) {
    const next = repairOnce(current);
    if (next === current) break;
    current = next;
  }
  return current;
}
