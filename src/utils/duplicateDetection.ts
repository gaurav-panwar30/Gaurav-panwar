import { Complaint, ComplaintCategory } from '../types/jalmitra';

const DAY_MS = 24 * 60 * 60 * 1000;

const CATEGORY_GROUPS: Record<ComplaintCategory, string> = {
  'No Water': 'supply_failure',
  'Pump Damaged': 'supply_failure',
  'Mechanical Failure': 'supply_failure',
  Leakage: 'leak_tap',
  'Broken Tap': 'leak_tap',
  'Low Supply': 'supply_failure',
  'Water Quality Concern': 'quality',
  Other: 'other',
};

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'this',
  'that',
  'there',
  'here',
  'water',
  'pump',
  'hand',
  'not',
  'are',
  'was',
  'has',
  'have',
  'hai',
  'nahi',
  'mein',
  'aur',
  'pani',
]);

// Basic bilingual keyword normalization for Hindi/Hinglish + English overlap
const SYNONYMS: Record<string, string> = {
  broken: 'damage',
  damaged: 'damage',
  toota: 'damage',
  tuta: 'damage',
  kharab: 'damage',
  handle: 'handle',
  hattha: 'handle',
  dry: 'dry',
  sukha: 'dry',
  band: 'dry',
  leak: 'leak',
  leaking: 'leak',
  leakage: 'leak',
  risav: 'leak',
  tap: 'tap',
  nal: 'tap',
  dirty: 'dirty',
  ganda: 'dirty',
  smell: 'smell',
  badbu: 'smell',
  slow: 'low',
  low: 'low',
  kam: 'low',
  chain: 'chain',
  bolt: 'bolt',
};

export function extractKeywords(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
    .map((w) => SYNONYMS[w] || w);
  return new Set(tokens);
}

export interface DuplicateCandidateMatch {
  complaint: Complaint;
  sharedKeywords: string[];
  sameCategory: boolean;
  score: number;
}

/**
 * Rule-based duplicate detection:
 * Same water point + similar category + unresolved + within 14 days + keyword overlap
 */
export function findDuplicateCandidates(
  waterPointId: string,
  category: ComplaintCategory,
  description: string,
  complaints: Complaint[],
  currentTime: number
): DuplicateCandidateMatch[] {
  const inputKeywords = extractKeywords(description);
  const inputGroup = CATEGORY_GROUPS[category];

  const matches: DuplicateCandidateMatch[] = [];

  for (const c of complaints) {
    if (c.waterPointId !== waterPointId) continue;
    if (c.status === 'Resolved' || c.status === 'Rejected' || c.status === 'Duplicate') continue;
    if (currentTime - c.createdAt > 14 * DAY_MS) continue;

    const sameCategory = c.category === category;
    const sameGroup = CATEGORY_GROUPS[c.category] === inputGroup;
    if (!sameCategory && !sameGroup) continue;

    const existingKeywords = extractKeywords(c.description);
    const shared: string[] = [];
    for (const kw of inputKeywords) {
      if (existingKeywords.has(kw)) shared.push(kw);
    }

    // Require keyword overlap, OR exact same category when description is short
    if (shared.length >= 1 || (sameCategory && inputKeywords.size <= 2)) {
      matches.push({
        complaint: c,
        sharedKeywords: shared,
        sameCategory,
        score: (sameCategory ? 2 : 1) + shared.length,
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score);
}
