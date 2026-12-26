import type { LogEntry } from './store';

/**
 * The newest change in the log. Several tracks often change on the same bar;
 * `more` counts the other changes at that bar.
 */
export function latestChange(log: LogEntry[]): { entry: LogEntry; more: number } | undefined {
  const entry = log[0];
  if (!entry) return undefined;
  const same = new Set<string>();
  for (const e of log) {
    if (e.bar !== entry.bar) break;
    same.add(e.text);
  }
  return { entry, more: same.size - 1 };
}
