/**
 * ICGE dynamic clarification question framework (Milestone 10, Phase 10.2).
 *
 * Questions come from a fixed question bank keyed to controlled product
 * attributes. Generation is deterministic and asks only questions that change
 * classification or retrieval. No question contains thresholds, fees or legal
 * requirements. Every question has selectable options and supports Other and
 * Not sure through the attribute option lists.
 */

import {
  ATTRIBUTE_DEFINITIONS,
  attributeDefinition,
  attributeLabel,
  deriveProfileSummary,
  isAttributeKey,
  isValidAttributeValue,
  type AttributeKey,
  type ProductProfile,
} from './productProfile.ts';

export const MAX_CLARIFICATION_QUESTIONS = 4;

export interface ClarificationQuestion {
  id: string;
  attributeKey: AttributeKey;
  question: string;
  helper: string;
  options: { value: string; label: string }[];
  allowsOther: boolean;
  allowsNotSure: boolean;
}

export interface ClarificationAnswer {
  questionId: string;
  attributeKey: AttributeKey;
  value: string;
}

const QUESTION_TEXT: Record<AttributeKey, { question: string; helper: string }> = {
  batteryForm: {
    question: 'Is the product a cell, a battery, or a battery pack?',
    helper: 'This helps match the product to battery records. It does not decide which standard applies.',
  },
  batteryApplication: {
    question: 'What is the intended application of the battery?',
    helper: 'Portable electronics, electric vehicles, stationary storage and industrial equipment can have different catalogue records.',
  },
  batteryChemistry: {
    question: 'What battery chemistry is used, if known?',
    helper: 'Chemistry helps filter battery records. Choose Not sure if you do not know it.',
  },
  intendedUse: {
    question: 'What is the intended use of the appliance or product?',
    helper: 'Domestic, commercial and industrial products can have different records and preparation steps.',
  },
  powerSource: {
    question: 'What is the power source?',
    helper: 'Mains electricity and battery products can have different records.',
  },
  material: {
    question: 'What material is the product made of, if known?',
    helper: 'Material helps filter records for jewellery and some appliances.',
  },
  productKind: {
    question: 'Is the product jewellery or an artefact?',
    helper: 'This helps match gold and silver article records.',
  },
  helmetApplication: {
    question: 'What is the helmet used for?',
    helper: 'Industrial safety helmets and motorcycle helmets have different records.',
  },
};

function optionsFor(key: AttributeKey): { value: string; label: string }[] {
  const definition = attributeDefinition(key);
  if (!definition) return [{ value: 'not-sure', label: 'Not sure' }];
  return definition.options.map((option) => ({ value: option.value, label: option.label }));
}

/** Returns the question-bank entry for one attribute key, if one exists. */
export function clarificationQuestionFor(key: AttributeKey): ClarificationQuestion | null {
  return buildQuestion(key);
}

function buildQuestion(key: AttributeKey): ClarificationQuestion | null {
  const definition = attributeDefinition(key);
  if (!definition) return null;
  const text = QUESTION_TEXT[key];
  const options = optionsFor(key);
  return {
    id: `clarify-${key}`,
    attributeKey: key,
    question: text.question,
    helper: text.helper,
    options,
    allowsOther: options.some((option) => option.value === 'other'),
    allowsNotSure: options.some((option) => option.value === 'not-sure'),
  };
}

/**
 * Builds at most four questions from the profile's missing attribute keys.
 * Questions are only asked when they change retrieval or classification.
 */
export function generateClarificationQuestions(profile: ProductProfile): ClarificationQuestion[] {
  const questions: ClarificationQuestion[] = [];
  const seen = new Set<string>();
  const candidates = [...profile.missingInformation];
  if (profile.productFamily === 'battery') {
    // Application and chemistry materially change which battery record is relevant,
    // so ask for them even when a generic chemistry was inferred from the word "lithium".
    if (!candidates.includes('batteryApplication')) candidates.unshift('batteryApplication');
    if (!candidates.includes('batteryChemistry')) candidates.push('batteryChemistry');
  }
  for (const key of candidates) {
    if (questions.length >= MAX_CLARIFICATION_QUESTIONS) break;
    if (!isAttributeKey(key) || seen.has(key)) continue;
    // Do not ask for an attribute the user already confirmed.
    if (profile.attributeSources[key] === 'user-confirmed' && profile.attributes[key]) continue;
    const question = buildQuestion(key);
    if (!question) continue;
    seen.add(key);
    questions.push(question);
  }
  if (profile.ambiguity && questions.length < MAX_CLARIFICATION_QUESTIONS) {
    // Ambiguous descriptions get no invented question. The UI asks the user to add product details.
  }
  return questions;
}

/** Validates that every question is a known, safe question from the framework. */
export function validateClarificationQuestions(questions: ClarificationQuestion[]): boolean {
  if (!Array.isArray(questions) || questions.length > MAX_CLARIFICATION_QUESTIONS) return false;
  const ids = new Set<string>();
  for (const question of questions) {
    if (typeof question.question !== 'string' || question.question.length < 5 || question.question.length > 200) {
      return false;
    }
    if (!isAttributeKey(question.attributeKey)) return false;
    if (question.id !== `clarify-${question.attributeKey}`) return false;
    if (ids.has(question.id)) return false;
    ids.add(question.id);
    if (!Array.isArray(question.options) || question.options.length === 0 || question.options.length > 8) return false;
    for (const option of question.options) {
      if (typeof option.value !== 'string' || typeof option.label !== 'string') return false;
      if (!isValidAttributeValue(question.attributeKey, option.value)) return false;
      if (/mandatory|compulsory|exempt|\bfees?\b|\bdays?\b|\bmonths?\b|\bIS\s*\d/i.test(option.label)) return false;
    }
    if (!question.allowsNotSure && !question.allowsOther) return false;
  }
  return true;
}

/**
 * Applies user answers to the profile as user-confirmed attributes. Answers not
 * in the question options are rejected. User confirmations never overwrite the
 * original description or invent new attribute values.
 */
export function applyClarificationAnswers(
  profile: ProductProfile,
  questions: ClarificationQuestion[],
  answers: Record<string, string>,
): ProductProfile {
  const attributes = { ...profile.attributes };
  const attributeSources = { ...profile.attributeSources };
  for (const question of questions) {
    const raw = answers[question.id];
    if (raw === undefined || raw === '') continue;
    if (!isValidAttributeValue(question.attributeKey, raw)) continue;
    if (!question.options.some((option) => option.value === raw)) continue;
    attributes[question.attributeKey] = raw;
    attributeSources[question.attributeKey] = 'user-confirmed';
  }
  const missingInformation = profile.missingInformation.filter((key) => {
    const value = attributes[key];
    return !value || value === 'not-sure';
  });
  const derived = deriveProfileSummary(profile.productFamily, attributes);
  return {
    ...profile,
    attributes,
    attributeSources,
    missingInformation,
    subtype: derived.subtype || profile.subtype,
    intendedApplication: derived.intendedApplication,
  };
}

/** Sets one attribute directly from the editable product profile. */
export function setProfileAttribute(
  profile: ProductProfile,
  key: AttributeKey,
  value: string | null,
): ProductProfile {
  const attributes = { ...profile.attributes };
  const attributeSources = { ...profile.attributeSources };
  if (value === null || value === '') {
    delete attributes[key];
    delete attributeSources[key];
    const derived = deriveProfileSummary(profile.productFamily, attributes);
    const updated = {
      ...profile,
      attributes,
      attributeSources,
      subtype: derived.subtype,
      intendedApplication: derived.intendedApplication,
    };
    if (!profile.missingInformation.includes(key)) {
      return { ...updated, missingInformation: [...profile.missingInformation, key].slice(0, 4) };
    }
    return updated;
  }
  if (!isValidAttributeValue(key, value)) return profile;
  attributes[key] = value;
  attributeSources[key] = 'user-confirmed';
  const derived = deriveProfileSummary(profile.productFamily, attributes);
  return {
    ...profile,
    attributes,
    attributeSources,
    subtype: derived.subtype || profile.subtype,
    intendedApplication: derived.intendedApplication,
    missingInformation: profile.missingInformation.filter((item) => item !== key),
  };
}

/** Lists the options for editing one attribute in the profile editor. */
export function attributeOptions(key: AttributeKey): { value: string; label: string }[] {
  const definition = ATTRIBUTE_DEFINITIONS.find((item) => item.key === key);
  return definition ? definition.options.map((option) => ({ value: option.value, label: option.label })) : [];
}

/** Readable list of the confirmed/inferred attributes for context and tests. */
export function describeProfileAttributes(profile: ProductProfile): string[] {
  return (Object.keys(profile.attributes) as AttributeKey[]).map((key) => {
    const value = profile.attributes[key];
    const source = profile.attributeSources[key] === 'user-confirmed' ? 'confirmed by you' : 'inferred';
    return `${attributeDefinition(key)?.label ?? key}: ${attributeLabel(key, value ?? '')} (${source})`;
  });
}
