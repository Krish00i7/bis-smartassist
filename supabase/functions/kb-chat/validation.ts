import {
  parseGuidanceContextInput,
  type GuidanceChatContextInput,
} from '../../../src/lib/icge/guidanceContext.ts';

export const SUPPORTED_LANGUAGES: Record<string, { name: string; native: string }> = {
  en: { name: 'English', native: 'English' },
  hi: { name: 'Hindi', native: 'हिन्दी' },
  bn: { name: 'Bengali', native: 'বাংলা' },
  mr: { name: 'Marathi', native: 'मराठी' },
  ta: { name: 'Tamil', native: 'தமிழ்' },
  te: { name: 'Telugu', native: 'తెలుగు' },
  gu: { name: 'Gujarati', native: 'ગુજરાતી' },
  kn: { name: 'Kannada', native: 'ಕನ್ನಡ' },
  ml: { name: 'Malayalam', native: 'മലയാളം' },
  pa: { name: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  or: { name: 'Odia', native: 'ଓଡ଼ିଆ' },
  ur: { name: 'Urdu', native: 'اردو' },
};

export const MAX_MESSAGE_LENGTH = 1500;

const NATIVE_LANGUAGE_NAMES: Record<string, RegExp> = {
  en: /अंग्रेज़ी|अंग्रेजी|इंग्लिश/,
  hi: /हिन्दी|हिंदी/,
  bn: /বাংলা/,
  mr: /मराठी/,
  ta: /தமிழ/,
  te: /తెలుగు/,
  gu: /ગુજરાતી/,
  kn: /ಕನ್ನಡ/,
  ml: /മലയാള/,
  pa: /ਪੰਜਾਬੀ/,
  or: /ଓଡ଼ିଆ|ଓଡିଆ/,
  ur: /اردو/,
};

// Language names written in Devanagari or Latin script inside a language request.
const LANGUAGE_ALIASES: Record<string, string[]> = {
  en: ['english', 'angrezi', 'angreji'],
  hi: ['hindi'],
  bn: ['bengali', 'bangla'],
  mr: ['marathi'],
  ta: ['tamil'],
  te: ['telugu'],
  gu: ['gujarati', 'gujarathi'],
  kn: ['kannada'],
  ml: ['malayalam'],
  pa: ['punjabi', 'panjabi'],
  or: ['odia', 'oriya'],
  ur: ['urdu'],
};

type LanguageMatch = { code: string; index: number };

function lastRegexIndex(pattern: RegExp, text: string): number {
  const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  let last = -1;
  let match: RegExpExecArray | null;
  while ((match = global.exec(text)) !== null) {
    last = match.index;
    if (match[0].length === 0) global.lastIndex += 1;
  }
  return last;
}

/**
 * Finds an explicit language request in the user's question, for example
 * "explain in Tamil", "தமிழில் விளக்கவும்", or "हिंदी में बताएं".
 * A mere mention of a place name, such as "Tamil Nadu", is ignored.
 */
export function detectRequestedLanguage(message: string): string | null {
  const text = message.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const matches: LanguageMatch[] = [];

  for (const [code, pattern] of Object.entries(NATIVE_LANGUAGE_NAMES)) {
    const index = lastRegexIndex(pattern, text);
    if (index !== -1) matches.push({ code, index });
  }

  for (const [code, aliases] of Object.entries(LANGUAGE_ALIASES)) {
    const names = aliases.join('|');
    const requestAfter =
      `\\b(?:in|into|to|using|as)\\s+(?:the\\s+)?(?:${names})\\b(?!\\s+(?:nadu|nad|pradesh|desam|desham)\\b)(?:\\s+language)?`;
    const requestBefore =
      `\\b(?:${names})\\s+(?:mein|me|bhasha|language|bhasa)\\b`;
    const pattern = new RegExp(`(?:${requestAfter})|(?:${requestBefore})`, 'gi');
    const index = lastRegexIndex(pattern, text);
    if (index !== -1) matches.push({ code, index });
  }

  if (matches.length === 0) return null;
  matches.sort((a, b) => a.index - b.index);
  return matches[matches.length - 1].code;
}

/** Explicit language requests in the question override the selected default. */
export function resolveAnswerLanguage(message: string, selectedLanguage: string): string {
  const requested = detectRequestedLanguage(message);
  if (requested && Object.prototype.hasOwnProperty.call(SUPPORTED_LANGUAGES, requested)) {
    return requested;
  }
  return Object.prototype.hasOwnProperty.call(SUPPORTED_LANGUAGES, selectedLanguage)
    ? selectedLanguage
    : 'en';
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isValidUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export function isSupportedLanguage(value: unknown): value is string {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(SUPPORTED_LANGUAGES, value);
}

export interface ChatRequestBody {
  conversationId: string | null;
  standardId: string | null;
  message: string;
  language: string;
  guidanceContext: GuidanceChatContextInput | null;
}

export type ChatBodyResult =
  | { ok: true; value: ChatRequestBody }
  | { ok: false; code: string; message: string };

export function parseChatRequestBody(input: unknown): ChatBodyResult {
  if (!isPlainObject(input)) {
    return { ok: false, code: 'INVALID_REQUEST', message: 'The request body must be a JSON object.' };
  }
  const keys = Object.keys(input);
  for (const key of keys) {
    if (
      key !== 'conversation_id' &&
      key !== 'standard_id' &&
      key !== 'message' &&
      key !== 'language' &&
      key !== 'guidance_context'
    ) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'The request contains an unsupported field.' };
    }
  }

  let conversationId: string | null = null;
  if (Object.prototype.hasOwnProperty.call(input, 'conversation_id') && input.conversation_id !== null) {
    if (!isValidUuid(input.conversation_id)) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'conversation_id must be a valid id or null.' };
    }
    conversationId = input.conversation_id;
  }

  let standardId: string | null = null;
  if (Object.prototype.hasOwnProperty.call(input, 'standard_id') && input.standard_id !== null && input.standard_id !== undefined) {
    if (!isValidUuid(input.standard_id)) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'standard_id must be a valid id or null.' };
    }
    standardId = input.standard_id;
  }

  if (typeof input.message !== 'string') {
    return { ok: false, code: 'INVALID_PAYLOAD', message: 'message is required.' };
  }
  const message = input.message.replace(/\r\n/g, '\n').trim();
  if (message.length === 0) {
    return { ok: false, code: 'INVALID_PAYLOAD', message: 'message cannot be empty.' };
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return {
      ok: false,
      code: 'INVALID_PAYLOAD',
      message: `message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
    };
  }

  let language = 'en';
  if (Object.prototype.hasOwnProperty.call(input, 'language') && input.language !== undefined) {
    if (!isSupportedLanguage(input.language)) {
      return { ok: false, code: 'INVALID_PAYLOAD', message: 'language is not supported.' };
    }
    language = input.language;
  }

  let guidanceContext: GuidanceChatContextInput | null = null;
  if (Object.prototype.hasOwnProperty.call(input, 'guidance_context') && input.guidance_context !== null && input.guidance_context !== undefined) {
    const parsedContext = parseGuidanceContextInput(input.guidance_context);
    if (!parsedContext.ok) {
      return { ok: false, code: parsedContext.code, message: parsedContext.message };
    }
    guidanceContext = parsedContext.value;
  }

  return { ok: true, value: { conversationId, standardId, message, language, guidanceContext } };
}
