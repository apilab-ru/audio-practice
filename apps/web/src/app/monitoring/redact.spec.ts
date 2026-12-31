import { redact, redactText } from './redact';

const ID = '3f2b8c1e-7a4d-4f0b-9c55-0d1e2f3a4b5c';

describe('redact', () => {
  it('keeps the song ID and removes other IDs', () => {
    expect(redactText(`GET /api/songs/${ID}/media/`)).toBe(`GET /api/songs/${ID}/media/`);
    expect(redactText(`GET /api/uploads/${ID}/audio`)).toBe('GET /api/uploads/[id]/audio');
  });

  it('removes search text from page and request addresses', () => {
    expect(redactText('https://example.com/#/catalog?q=my%20song&genre=rock')).toBe(
      'https://example.com/#/catalog',
    );
    expect(redactText('/api/songs?q=secret failed')).toBe('/api/songs failed');
  });

  it('keeps ordinary questions in messages', () => {
    expect(redactText('Is the microphone on? Try again.')).toBe('Is the microphone on? Try again.');
  });

  it('removes labels that can contain lyrics', () => {
    expect(redactText('button.line[aria-label="Practice: some words"]')).toBe('button.line');
  });

  it('removes private attributes at any depth and keeps song tags and build IDs', () => {
    const event = {
      tags: { songId: ID },
      debug_meta: { images: [{ debug_id: ID }] },
      frames: [{ filename: 'index.js', debug_id: ID }],
      spans: [
        {
          attributes: {
            'query.q': 'secret',
            'user_agent.original': 'Browser 1.0',
            'params.songId': ID,
            upload: ID,
          },
        },
      ],
    };

    expect(redact(event)).toEqual({
      tags: { songId: ID },
      debug_meta: { images: [{ debug_id: ID }] },
      frames: [{ filename: 'index.js', debug_id: ID }],
      spans: [{ attributes: { 'params.songId': ID, upload: '[id]' } }],
    });
  });
});
