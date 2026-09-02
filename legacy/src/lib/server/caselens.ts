import type { DocumentItem, User } from '@/types';
import { evaluateDocumentAccess } from '../access-policy';

/**
 * CaseLens retrieval engine.
 *
 * Answers are assembled from passages actually present in the case corpus and
 * every claim carries a citation back to the document and offset it came from.
 * Scoring is TF-IDF over passages — deliberately transparent, because an
 * investigator has to be able to justify in court why a passage was surfaced.
 *
 * The corpus is filtered by the same access policy that guards the document
 * endpoints, so the assistant cannot leak content the officer cannot open.
 */

export interface Citation {
  documentId: string;
  documentTitle: string;
  documentType: string;
  passage: string;
  charOffset: number;
  score: number;
}

export interface CaseLensAnswer {
  question: string;
  answer: string;
  citations: Citation[];
  corpusSize: number;
  excludedForClearance: number;
  confidence: number;
  groundedIn: 'CASE_CORPUS' | 'NO_MATCH';
}

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'is', 'are', 'was', 'were', 'be', 'been',
  'what', 'which', 'who', 'whom', 'whose', 'when', 'where', 'why', 'how', 'that', 'this', 'these', 'those',
  'with', 'from', 'by', 'at', 'as', 'it', 'its', 'do', 'does', 'did', 'can', 'could', 'any', 'all', 'about',
  'me', 'my', 'we', 'us', 'you', 'your', 'there', 'has', 'have', 'had', 'between', 'exist', 'exists',
]);

interface Passage {
  documentId: string;
  documentTitle: string;
  documentType: string;
  text: string;
  charOffset: number;
  terms: string[];
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2 && !STOPWORDS.has(token));
}

/** Splits a document into sentence-ish passages, keeping each one's offset. */
function toPassages(document: DocumentItem): Passage[] {
  const text = document.ocrText ?? '';
  const passages: Passage[] = [];
  const pattern = /[^.!?\n]+[.!?]?/g;

  for (const match of text.matchAll(pattern)) {
    const raw = match[0].trim();
    if (raw.length < 30) continue;

    passages.push({
      documentId: document.id,
      documentTitle: document.title,
      documentType: document.documentType,
      text: raw.replace(/\s+/g, ' '),
      charOffset: match.index ?? 0,
      terms: tokenize(raw),
    });
  }
  return passages;
}

export function answerCaseQuestion(question: string, documents: DocumentItem[], user: User): CaseLensAnswer {
  const readable = documents.filter((document) => evaluateDocumentAccess(user, document).allowed);
  const excludedForClearance = documents.length - readable.length;

  const passages = readable.flatMap(toPassages);
  const queryTerms = tokenize(question);

  if (!queryTerms.length || !passages.length) {
    return {
      question,
      answer: 'That question does not contain enough searchable terms to ground an answer in the case corpus. Try naming a person, vehicle, location or document type.',
      citations: [],
      corpusSize: readable.length,
      excludedForClearance,
      confidence: 0,
      groundedIn: 'NO_MATCH',
    };
  }

  // Inverse document frequency across passages, so common words carry less weight.
  const idf = new Map<string, number>();
  for (const term of new Set(queryTerms)) {
    const hits = passages.filter((passage) => passage.terms.includes(term)).length;
    idf.set(term, Math.log((passages.length + 1) / (hits + 1)) + 1);
  }

  const ranked = passages
    .map((passage) => {
      let score = 0;
      for (const term of queryTerms) {
        const occurrences = passage.terms.filter((candidate) => candidate === term).length;
        if (occurrences) score += (idf.get(term) ?? 1) * (1 + Math.log(occurrences));
      }
      // Normalise by length so a long passage does not win on volume alone.
      return { passage, score: score / Math.sqrt(passage.terms.length || 1) };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  if (!ranked.length) {
    return {
      question,
      answer: `No passage in the ${readable.length} document(s) you are cleared to read matches that question. ${
        excludedForClearance > 0
          ? `${excludedForClearance} further document(s) in this case are above your clearance and were excluded from the search.`
          : ''
      }`.trim(),
      citations: [],
      corpusSize: readable.length,
      excludedForClearance,
      confidence: 0,
      groundedIn: 'NO_MATCH',
    };
  }

  // Keep the best passage per document so citations span sources.
  const seen = new Set<string>();
  const top = ranked.filter((entry) => {
    if (seen.has(entry.passage.documentId)) return false;
    seen.add(entry.passage.documentId);
    return true;
  }).slice(0, 4);

  const citations: Citation[] = top.map((entry) => ({
    documentId: entry.passage.documentId,
    documentTitle: entry.passage.documentTitle,
    documentType: entry.passage.documentType,
    passage: entry.passage.text,
    charOffset: entry.passage.charOffset,
    score: Number(entry.score.toFixed(3)),
  }));

  const best = ranked[0].score;
  const confidence = Math.min(0.99, Number((best / (best + 1.2)).toFixed(2)));

  const answer = [
    `Found ${ranked.length} matching passage(s) across ${seen.size} document(s) in this case file.`,
    '',
    ...citations.map((citation, index) => `${index + 1}. **${citation.documentTitle}** — "${citation.passage}"`),
    '',
    excludedForClearance > 0
      ? `Note: ${excludedForClearance} document(s) in this case sit above your clearance and were excluded from retrieval.`
      : 'All documents in this case were within your clearance and were searched.',
  ].join('\n');

  return {
    question,
    answer,
    citations,
    corpusSize: readable.length,
    excludedForClearance,
    confidence,
    groundedIn: 'CASE_CORPUS',
  };
}
