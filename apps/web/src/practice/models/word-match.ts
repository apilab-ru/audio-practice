// A changed word costs slightly more, so an equal choice credits more of the spoken words.
const GAP_COST = 100;
const CHANGE_COST = 101;

export type WordResultKind = 'match' | 'missing' | 'unexpected' | 'different';

export interface WordResult {
  kind: WordResultKind;
  expected?: string;
  heard?: string;
}

interface Word {
  text: string;
  key: string;
}

export interface PhrasePart {
  text: string;
  matched: boolean;
}

/** Split a phrase at spaces and dashes and keep the separators for display. */
function splitPhrase(phrase: string): string[] {
  return phrase.split(/([\s\u2010-\u2015-]+)/u).filter(Boolean);
}

/** Drop the differences that a listener cannot hear. Punctuation alone has an empty key. */
function wordKey(part: string): string {
  return part
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** List the words of a phrase without the punctuation around them. */
function splitWords(phrase: string): Word[] {
  return splitPhrase(phrase)
    .map((part) => ({
      text: part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''),
      key: wordKey(part),
    }))
    .filter(({ key }) => key);
}

/** Mark the parts of a phrase that the learner has said. The parts join into the full phrase. */
export function markMatchedWords(phrase: string, results: WordResult[]): PhrasePart[] {
  const expected = results.filter((result) => result.expected !== undefined);
  let index = 0;

  return splitPhrase(phrase).map((text) => ({
    text,
    matched: Boolean(wordKey(text)) && expected[index++]?.kind === 'match',
  }));
}

/** Find the lowest cost of aligning each pair of phrase endings. */
function measureCosts(expected: Word[], heard: Word[]): number[][] {
  const costs = Array.from({ length: expected.length + 1 }, () =>
    new Array<number>(heard.length + 1).fill(0),
  );

  for (let row = expected.length; row >= 0; row--) {
    for (let column = heard.length; column >= 0; column--) {
      if (row === expected.length || column === heard.length) {
        costs[row][column] = (expected.length - row + heard.length - column) * GAP_COST;
      } else {
        const changed = expected[row].key === heard[column].key ? 0 : CHANGE_COST;
        costs[row][column] = Math.min(
          costs[row + 1][column + 1] + changed,
          costs[row + 1][column] + GAP_COST,
          costs[row][column + 1] + GAP_COST,
        );
      }
    }
  }

  return costs;
}

/** Align the heard words with the expected phrase and label each difference. */
export function matchWords(expectedPhrase: string, heardPhrase: string): WordResult[] {
  const expected = splitWords(expectedPhrase);
  const heard = splitWords(heardPhrase);
  const costs = measureCosts(expected, heard);
  const results: WordResult[] = [];
  let row = 0;
  let column = 0;

  while (row < expected.length || column < heard.length) {
    const target = expected[row];
    const word = heard[column];
    const remaining = costs[row][column];

    if (target && word && target.key === word.key) {
      results.push({ kind: 'match', expected: target.text, heard: word.text });
      row++;
      column++;
    } else if (target && word && remaining === costs[row + 1][column + 1] + CHANGE_COST) {
      results.push({ kind: 'different', expected: target.text, heard: word.text });
      row++;
      column++;
    } else if (target && remaining === costs[row + 1][column] + GAP_COST) {
      results.push({ kind: 'missing', expected: target.text });
      row++;
    } else {
      results.push({ kind: 'unexpected', heard: word.text });
      column++;
    }
  }

  return results;
}
