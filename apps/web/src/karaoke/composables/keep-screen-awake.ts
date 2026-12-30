/** Keep the screen on until the returned action runs. Browsers without support ignore the request. */
export function keepScreenAwake(): () => void {
  const request = navigator.wakeLock?.request('screen').catch((): undefined => undefined);

  return (): void => {
    void request?.then((lock) => lock?.release());
  };
}
