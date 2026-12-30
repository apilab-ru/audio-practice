/** Check whether static catalog preview mode has been enabled. */
export function isCatalogPreviewEnabled(): boolean {
  return import.meta.env.VITE_CATALOG_PREVIEW === 'true';
}
