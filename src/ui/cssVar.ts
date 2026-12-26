const cache = new Map<string, string>();

/** A CSS custom property from :root in styles.css (cached), for canvas drawing. */
export function cssVar(name: string, fallback = '#000'): string {
  let v = cache.get(name);
  if (v === undefined) {
    v = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
    cache.set(name, v);
  }
  return v;
}
