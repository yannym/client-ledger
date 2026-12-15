import { ClientRecord } from '../types';

const REFERRAL_STOP_WORDS = new Set([
  // Social / lead platforms & brands
  'instagram',
  'insta',
  'ig',
  'google',
  'honeybook',
  'facebook',
  'fb',
  'tiktok',
  'pinterest',
  'yelp',
  'reddit',
  'tumblr',
  'twitter',
  'x',
  'thumbtack',
  'the',
  'knot',
  'the knot',
  'weddingwire',
  'zola',
  'zillow',
  'youtube',
  'vimeo',
  'spotify',
  'carats',
  'style me pretty',
  'green wedding shoes',
  'junebug',
  // Photography / wedding domain nouns & roles
  'studio',
  'photography',
  'photographer',
  'photographers',
  'photo',
  'photos',
  'videographer',
  'videography',
  'video',
  'wedding',
  'weddings',
  'elopement',
  'elopements',
  'engagement',
  'session',
  'sessions',
  'shoot',
  'shoots',
  'gallery',
  'portfolio',
  'website',
  'blog',
  'magazine',
  'podcast',
  'vendor',
  'vendors',
  'planner',
  'coordinator',
  'florist',
  'venue',
  'venues',
  'dj',
  'officiant',
  'client',
  'clients',
  'couple',
  'couples',
  'partner',
  'partners',
  'bride',
  'groom',
  'fiance',
  'fiancee',
  'bridal',
  'bridesmaid',
  'groomsman',
  'friend',
  'friends',
  'coworker',
  'colleague',
  'family',
  'sister',
  'brother',
  'cousin',
  'mom',
  'dad',
  'mother',
  'father',
  'aunt',
  'uncle',
  'past',
  'previous',
  'recent',
  'super',
  'film',
  'editorial',
  'email',
  'phone',
  'text',
  'dm',
  // Pronouns, articles, transitions & sentence starters
  'i',
  'we',
  'our',
  'ours',
  'us',
  'my',
  'me',
  'you',
  'your',
  'yours',
  'he',
  'his',
  'him',
  'she',
  'her',
  'hers',
  'they',
  'their',
  'them',
  'it',
  'its',
  'this',
  'that',
  'these',
  'those',
  'there',
  'here',
  'who',
  'whom',
  'someone',
  'somebody',
  'anyone',
  'anybody',
  'everyone',
  'nobody',
  'another',
  'other',
  'a',
  'an',
  'and',
  'or',
  'but',
  'so',
  'if',
  'when',
  'while',
  'since',
  'because',
  'after',
  'before',
  'however',
  'actually',
  'honestly',
  'recently',
  'currently',
  'hopefully',
  'maybe',
  'probably',
  'definitely',
  'hi',
  'hey',
  'hello',
  'dear',
  'thank',
  'thanks',
  'please',
  'sorry',
  'yes',
  'no',
  'not',
  'also',
  'just',
  'really',
  'very',
  'much',
  'many',
  'more',
  'most',
  'some',
  'one',
  'two',
  'three',
  'four',
  'five',
  // Months & days
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
  'jan',
  'feb',
  'mar',
  'apr',
  'jun',
  'jul',
  'aug',
  'sep',
  'sept',
  'oct',
  'nov',
  'dec',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
  // Common states / places
  'california',
  'new york',
  'texas',
  'florida',
  'washington',
  'oregon',
  'colorado',
  'utah',
  'arizona',
  'nevada',
  'hawaii',
  'italy',
  'france',
  'paris',
  'mexico',
  'canada'
]);

function buildExcludedTokens(
  clientName?: string,
  partnerName?: string,
  location?: string
): Set<string> {
  const excluded = new Set<string>();
  const addParts = (raw?: string) => {
    if (!raw) return;
    const cleaned = raw.replace(/[^a-zA-Z0-9\s'’-]/g, ' ').toLowerCase();
    for (const part of cleaned.split(/\s+/)) {
      const normalized = part.replace(/['’]s$/i, '').trim();
      if (normalized.length > 1) {
        excluded.add(normalized);
      }
    }
  };
  addParts(clientName);
  addParts(partnerName);
  addParts(location);
  return excluded;
}

function isValidPersonCandidate(
  candidate: string,
  excludedTokens: Set<string>
): boolean {
  const trimmed = candidate.trim().replace(/[.,;:!?]+$/, '');
  if (!trimmed || trimmed.length < 2) return false;

  const words = trimmed.split(/\s+/);
  if (words.length === 0 || words.length > 2) return false;

  // Enforce strict Proper Case on every word so /i regexes never match lowercase pronouns ("who", "she", "a friend")
  for (const w of words) {
    if (!/^[A-Z][a-z'’-]{1,20}$/.test(w)) {
      return false;
    }
  }

  const lowFull = trimmed.toLowerCase();
  if (REFERRAL_STOP_WORDS.has(lowFull)) return false;

  const lowerWords = words.map((w) => w.replace(/['’]s$/i, '').toLowerCase());
  if (lowerWords.some((w) => REFERRAL_STOP_WORDS.has(w))) return false;
  if (lowerWords.some((w) => excludedTokens.has(w))) return false;

  return true;
}

export function detectReferralPerson(
  notes?: string,
  clientName?: string,
  partnerName?: string,
  location?: string
): string | null {
  if (!notes || !notes.trim()) return null;
  const text = notes.trim();
  const excludedTokens = buildExcludedTokens(clientName, partnerName, location);

  // 1. Explicit referral attribution patterns
  const explicitRegexes = [
    /\b(?:referred|recommend(?:ed)?|sent|introduced|connected|pointed)\s+(?:to\s+you\s+|us\s+|me\s+)?(?:by|from|through|via)\s+([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+)?)/gi,
    /\b(?:heard\s+about\s+(?:you|us|your\s+work)|found\s+you|got\s+your\s+(?:name|info|contact|number|email))\s+(?:from|through|via|by)\s+([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+)?)/gi,
    /\b(?:my|our)\s+(?:friend|friends|coworker|colleague|sister|brother|cousin|bridesmaid|planner|photographer|florist)\s+([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+)?)/gi,
    /\bfriend\s+of\s+([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+)?)/gi,
    /\b([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+)?)\s+(?:recommended|referred|suggested|told\s+(?:us|me)|sent\s+(?:us|me)|raved\s+about|passed\s+along)/gi,
    /\b(?:shoutout\s+to|courtesy\s+of)\s+([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+)?)/gi
  ];

  for (const regex of explicitRegexes) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      if (match[1] && isValidPersonCandidate(match[1], excludedTokens)) {
        return match[1].trim();
      }
    }
  }

  // 2. Scan sentences containing referral keywords for proper names not at index 0 (unless "First Last")
  const sentences = text.split(/(?<=[.!?])\s+|\n+/);
  const referralKeywordPattern =
    /\b(refer(?:red|ral)?|recommend(?:ed|ation)?|friend|friends|told\s+(?:us|me)|sent\s+(?:us|me)|shot\s+(?:their|her|his)|photographed)\b/i;

  for (const sentence of sentences) {
    if (!referralKeywordPattern.test(sentence)) continue;

    const nameRegex = /\b([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+)?)\b/g;
    let nameMatch: RegExpExecArray | null;
    while ((nameMatch = nameRegex.exec(sentence)) !== null) {
      const candidate = nameMatch[1];
      const atSentenceStart = nameMatch.index === 0;
      const isSingleWord = !candidate.includes(' ');
      if (atSentenceStart && isSingleWord) continue;
      if (isValidPersonCandidate(candidate, excludedTokens)) {
        return candidate;
      }
    }
  }

  return null;
}

export function getClientPossibleReferral(
  client: Pick<ClientRecord, 'notes' | 'whatStoodOut' | 'name' | 'partnerName' | 'location'>
): string | null {
  return (
    detectReferralPerson(client.notes, client.name, client.partnerName, client.location) ||
    detectReferralPerson(client.whatStoodOut, client.name, client.partnerName, client.location)
  );
}
