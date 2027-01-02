import {
  areSimilar,
  matchLetters,
  measureDifference,
  soundKey,
  type LetterPart,
} from './letter-match';

const GAP_COST = 100;
const MAX_JOINED_WORDS = 3;

export type WordResultKind = 'match' | 'missing' | 'unexpected' | 'different';

export interface WordResult {
  kind: WordResultKind;
  expected?: string;
  heard?: string;
}

export interface PhrasePart {
  text: string;
  matched: boolean;
  /** Letter results for a word that was heard differently but is similar. */
  letters?: LetterPart[];
}

interface Word {
  text: string;
  key: string;
}

interface Step {
  cost: number;
  expectedCount: number;
  heardCount: number;
  heardParts?: Word[];
}

/** Split a phrase at spaces and dashes and keep the separators for display. */
function splitPhrase(phrase: string): string[] {
  return phrase.split(/([\s\u2010-\u2015-]+)/u).filter(Boolean);
}

/** List the words of a phrase without the punctuation around them. */
function splitWords(phrase: string): Word[] {
  return splitPhrase(phrase)
    .map((part) => ({
      text: part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''),
      key: soundKey(part),
    }))
    .filter(({ key }) => key);
}

/** Join the words into one key, because recognition can place spaces differently. */
function joinKeys(words: Word[]): string {
  return words.map(({ key }) => key).join('');
}

/** Find the cost of hearing one group of words as another. Closer spelling costs less. */
function measureChange(expected: Word[], heard: Word[]): number {
  const target = joinKeys(expected);
  const difference = measureDifference(target, joinKeys(heard));

  if (difference === 0) return 0;

  if (expected.length > 1) return Infinity;

  if (heard.length > 1) {
    // Join the heard words only when together they are closer than any one of them.
    const closest = Math.min(...heard.map(({ key }) => measureDifference(target, key)));

    if (!areSimilar(difference) || difference >= closest) return Infinity;
  }

  return 1 + Math.round(difference * GAP_COST);
}

/** Split a merged token at an intact word and compare the remaining letters. */
function splitMergedWord(first: Word, second: Word, merged: Word): Word[] | undefined {
  const { key } = merged;

  if (key === first.key + second.key) return undefined;

  const candidates: string[][] = [];

  if (key.startsWith(first.key)) candidates.push([first.key, key.slice(first.key.length)]);

  if (key.endsWith(second.key)) candidates.push([key.slice(0, -second.key.length), second.key]);

  let best: Word[] | undefined;
  let bestDifference = Infinity;

  for (const [left, right] of candidates) {
    if (!left || !right) continue;

    const difference = measureDifference(first.key, left) + measureDifference(second.key, right);

    if (areSimilar(difference) && difference < bestDifference) {
      best = [left, right].map((part) => ({ text: part, key: part }));
      bestDifference = difference;
    }
  }

  return best;
}

/** List the ways to continue the alignment from one position. */
function listSteps(expected: Word[], heard: Word[], costs: number[][]): Step[] {
  const row = costs.length - 1 - expected.length;
  const column = costs[0].length - 1 - heard.length;
  const steps: Step[] = [];
  const add = (
    cost: number,
    expectedCount: number,
    heardCount: number,
    heardParts?: Word[],
  ): void => {
    steps.push({
      cost: cost + costs[row + expectedCount][column + heardCount],
      expectedCount,
      heardCount,
      heardParts,
    });
  };

  for (let count = 1; count <= MAX_JOINED_WORDS; count++) {
    if (expected.length && heard.length >= count) {
      add(measureChange(expected.slice(0, 1), heard.slice(0, count)), 1, count);
    }

    if (count > 1 && heard.length && expected.length >= count) {
      add(measureChange(expected.slice(0, count), heard.slice(0, 1)), count, 1);
    }
  }

  if (expected.length >= 2 && heard.length) {
    const [first, second] = expected;
    const parts = splitMergedWord(first, second, heard[0]);

    if (parts) {
      const cost = measureChange([first], [parts[0]]) + measureChange([second], [parts[1]]);
      add(cost + 1, 2, 1, parts);
    }
  }

  if (expected.length) add(GAP_COST, 1, 0);

  if (heard.length) add(GAP_COST, 0, 1);

  return steps;
}

/** Choose the best next step for each pair of phrase endings. */
function planSteps(expected: Word[], heard: Word[]): (Step | undefined)[][] {
  const costs = Array.from({ length: expected.length + 1 }, () =>
    new Array<number>(heard.length + 1).fill(0),
  );
  const plan = costs.map((line) => line.map((): Step | undefined => undefined));

  for (let row = expected.length; row >= 0; row--) {
    for (let column = heard.length; column >= 0; column--) {
      const steps = listSteps(expected.slice(row), heard.slice(column), costs);

      if (steps.length) {
        const best = steps.reduce((first, step) => (step.cost < first.cost ? step : first));
        plan[row][column] = best;
        costs[row][column] = best.cost;
      }
    }
  }

  return plan;
}

/** Label the words covered by one step. */
function describeStep(expected: Word[], heard: Word[]): WordResult[] {
  const heardText = heard.map(({ text }) => text).join(' ');

  if (!expected.length) return [{ kind: 'unexpected', heard: heardText }];

  if (!heard.length) return [{ kind: 'missing', expected: expected[0].text }];

  const kind = joinKeys(expected) === joinKeys(heard) ? 'match' : 'different';

  return expected.map(({ text }) => ({ kind, expected: text, heard: heardText }));
}

/** Align the heard words with the expected phrase and label each difference. */
export function matchWords(expectedPhrase: string, heardPhrase: string): WordResult[] {
  const expected = splitWords(expectedPhrase);
  const heard = splitWords(heardPhrase);
  const plan = planSteps(expected, heard);
  const results: WordResult[] = [];
  let row = 0;
  let column = 0;
  let step = plan[row][column];

  while (step) {
    const nextRow = row + step.expectedCount;
    const nextColumn = column + step.heardCount;
    if (step.heardParts) {
      step.heardParts.forEach((part, index): void => {
        results.push(...describeStep([expected[row + index]], [part]));
      });
    } else {
      results.push(...describeStep(expected.slice(row, nextRow), heard.slice(column, nextColumn)));
    }
    row = nextRow;
    column = nextColumn;
    step = plan[row][column];
  }

  return results;
}

/** Mark the parts of a phrase that the learner has said. The parts join into the full phrase. */
export function markMatchedWords(phrase: string, results: WordResult[]): PhrasePart[] {
  const expected = results.filter((result) => result.expected !== undefined);
  let index = 0;

  return splitPhrase(phrase).map((text) => {
    const result = soundKey(text) ? expected[index++] : undefined;

    if (result?.kind === 'different' && result.heard) {
      return { text, matched: false, letters: matchLetters(text, result.heard)?.expected };
    }

    return { text, matched: result?.kind === 'match' };
  });
}
