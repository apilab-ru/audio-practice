import { describe, expect, it } from 'vitest';
import { matchWords } from './word-match';

/** Describe each result in a short form for comparison. */
function describeMatch(expected: string, heard: string): string[] {
  return matchWords(expected, heard).map((word) =>
    [word.kind, word.expected, word.heard].filter(Boolean).join(' '),
  );
}

describe('matchWords', () => {
  it('ignores case, punctuation, line breaks and apostrophe style', () => {
    const results = matchWords(
      'I’ll meet you,\nby the well-lit station.',
      "I'LL MEET YOU BY THE WELL LIT STATION",
    );

    expect(results.every(({ kind }) => kind === 'match')).toBe(true);
    expect(results).toHaveLength(8);
  });

  it('labels missing, unexpected and different words', () => {
    expect(describeMatch('We have time', 'we time')).toEqual([
      'match We we',
      'missing have',
      'match time time',
    ]);
    expect(describeMatch('We have time', 'we have more time')).toEqual([
      'match We we',
      'match have have',
      'unexpected more',
      'match time time',
    ]);
    expect(describeMatch('We have time', 'we had time')).toEqual([
      'match We we',
      'different have had',
      'match time time',
    ]);
  });

  it('keeps later matches aligned after a missing first word', () => {
    expect(describeMatch('The morning train is waiting.', 'morning train is waiting')).toEqual([
      'missing The',
      'match morning morning',
      'match train train',
      'match is is',
      'match waiting waiting',
    ]);
  });

  it('marks every word as missing when nothing was heard', () => {
    expect(describeMatch('Watch it', '')).toEqual(['missing Watch', 'missing it']);
  });
});
