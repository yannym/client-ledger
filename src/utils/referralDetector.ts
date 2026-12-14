import { ClientRecord } from '../types';

const REFERRAL_STOP_WORDS = new Set([
  'instagram',
  'google',
  'honeybook',
  'facebook',
  'tiktok',
  'pinterest',
  'yelp',
  'studio',
  'photography',
  'photo',
  'wedding',
  'elopement',
  'session',
  'client',
  'email',
  'phone',
  'website',
  'portfolio',
  'tumblr',
  'twitter',
  'x',
  'thumbtack',
  'the knot',
  'zola',
  'zillow',
  'bridal',
  'couple',
  'partner',
  'bride',
  'groom'
]);

export function detectReferralPerson(
  notes?: string,
  clientName?: string,
  partnerName?: string
): string | null {
  if (!notes || !notes.trim()) return null;
  const text = notes.trim();

  const excludeNames = new Set<string>();
  if (clientName) {
    for (const part of clientName.toLowerCase().split(/\s+/)) {
      if (part.length > 1) excludeNames.add(part);
    }
  }
  if (partnerName) {
    for (const part of partnerName.toLowerCase().split(/\s+/)) {
      if (part.length > 1) excludeNames.add(part);
    }
  }

  const namePattern = /[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/g;

  // 1. Check explicit referral phrasing templates
  const explicitRegexes = [
    /(?:referred|recommend(?:ed)?|sent|heard about (?:you|us)|found you)\s+(?:by|from|via)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i,
    /friend of ([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i,
    /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:recommended|referred|suggested|told us)/i,
    /(?:talked to|met|through|courtesy of)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i
  ];

  for (const regex of explicitRegexes) {
    const match = text.match(regex);
    if (match?.[1]) {
      const candidate = match[1].trim();
      const low = candidate.toLowerCase();
      if (
        candidate.length >= 2 &&
        !REFERRAL_STOP_WORDS.has(low) &&
        !Array.from(excludeNames).some((ex) => low.includes(ex))
      ) {
        return candidate;
      }
    }
  }

  // 2. Scan for capitalized names near reference keywords if regex didn't catch
  const sentences = text.split(/(?<=[.!?])\s+/);
  for (const sentence of sentences) {
    const lowSentence = sentence.toLowerCase();
    if (
      lowSentence.includes('refer') ||
      lowSentence.includes('recommend') ||
      lowSentence.includes('friend') ||
      lowSentence.includes('sent') ||
      lowSentence.includes('told') ||
      lowSentence.includes('saw') ||
      lowSentence.includes('met')
    ) {
      const properNames = sentence.match(namePattern) || [];
      for (const name of properNames) {
        const lowName = name.toLowerCase();
        if (
          name.length >= 2 &&
          !REFERRAL_STOP_WORDS.has(lowName) &&
          !Array.from(excludeNames).some((ex) => lowName.includes(ex))
        ) {
          return name;
        }
      }
    }
  }

  return null;
}
