// The portable build inlines these same files so file:// needs no web server.
export function assetUrl(path) {
  return globalThis.sunrushAssets?.[path] ?? import.meta.env.BASE_URL + path
}
