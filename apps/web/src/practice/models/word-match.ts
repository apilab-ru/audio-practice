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

/** Split a phrase into words and drop the differences that a listener cannot hear. */
function splitWords(phrase: string): Word[] {
  return phrase
    .normalize('NFKC')
    .split(/[\s\u2010-\u2015-]+/u)
    .map((part) => ({
      text: part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''),
      key: part.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''),
    }))
    .filter(({ key }) => key);
}

/** Count the smallest number of edits between each pair of phrase endings. */
function countEdits(expected: Word[], heard: Word[]): number[][] {
  const edits = Array.from({ length: expected.length + 1 }, () =>
    new Array<number>(heard.length + 1).fill(0),
  );

  for (let row = expected.length; row >= 0; row--) {
    for (let column = heard.length; column >= 0; column--) {
      if (row === expected.length || column === heard.length) {
        edits[row][column] = expected.length - row + heard.length - column;
      } else {
        const changed = expected[row].key === heard[column].key ? 0 : 1;
        edits[row][column] = Math.min(
          edits[row + 1][column + 1] + changed,
          edits[row + 1][column] + 1,
          edits[row][column + 1] + 1,
        );
      }
    }
  }

  return edits;
}

/** Align the heard words with the expected phrase and label each difference. */
export function matchWords(expectedPhrase: string, heardPhrase: string): WordResult[] {
  const expected = splitWords(expectedPhrase);
  const heard = splitWords(heardPhrase);
  const edits = countEdits(expected, heard);
  const results: WordResult[] = [];
  let row = 0;
  let column = 0;

  while (row < expected.length || column < heard.length) {
    const target = expected[row];
    const word = heard[column];
    const remaining = edits[row][column];

    if (target && word && target.key === word.key) {
      results.push({ kind: 'match', expected: target.text, heard: word.text });
      row++;
      column++;
    } else if (target && word && remaining === edits[row + 1][column + 1] + 1) {
      results.push({ kind: 'different', expected: target.text, heard: word.text });
      row++;
      column++;
    } else if (target && remaining === edits[row + 1][column] + 1) {
      results.push({ kind: 'missing', expected: target.text });
      row++;
    } else {
      results.push({ kind: 'unexpected', heard: word.text });
      column++;
    }
  }

  return results;
}
