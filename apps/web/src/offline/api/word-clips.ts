/** Load a word clip. The service worker answers from the device when it has the clip. */
export async function loadWordClip(id: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(`/api/word-clips/${id}/`, { signal });

  if (!response.ok) throw new Error('Could not load the word clip.');

  return response.blob();
}
