export function absoluteJiraIssueUrl(
  siteUrl: unknown,
  issueKey: string,
  fallbackUrl?: string
): string | null {
  if (!/^[A-Z][A-Z0-9_]*-\d+$/i.test(issueKey)) return null;

  for (const candidate of [siteUrl, fallbackUrl]) {
    if (typeof candidate !== 'string') continue;
    try {
      const base = new URL(candidate);
      if (base.protocol !== 'https:' && base.hostname !== 'localhost') continue;
      if (base.hostname.endsWith('.cdn.prod.atlassian-dev.net')) continue;
      return new URL(`/browse/${encodeURIComponent(issueKey)}`, base.origin).toString();
    } catch {
      continue;
    }
  }
  return null;
}
