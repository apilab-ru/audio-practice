import { describe, expect, it } from 'vitest';
import { matchLetters, type LetterPart } from './letter-match';

/** Put the letters that differ in brackets. */
function showLetters(parts?: LetterPart[]): string | undefined {
  return parts?.map(({ text, matched }) => (matched ? text : `[${text}]`)).join('');
}

describe('matchLetters', () => {
  it.each([
    ['tonight', 'town night', 'tonight', 'to[wn] night'],
    ['train', 'brain', '[t]rain', '[b]rain'],
    ['city', 'cities', 'cit[y]', 'cit[ies]'],
    ['It’s', 'its', 'It’s', 'its'],
  ])('compares %s with %s', (expected, heard, expectedLetters, heardLetters) => {
    const result = matchLetters(expected, heard);

    expect(showLetters(result?.expected)).toBe(expectedLetters);
    expect(showLetters(result?.heard)).toBe(heardLetters);
  });

  it('does not compare the letters of unrelated words', () => {
    expect(matchLetters('time', 'seat')).toBeUndefined();
  });
});
