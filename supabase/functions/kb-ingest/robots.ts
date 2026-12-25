// Minimal robots.txt parser. Supports User-agent groups, Allow, Disallow,
// wildcards, the $ end anchor, and Crawl-delay.

export interface RobotsPolicy {
  isAllowed(path: string): boolean;
  crawlDelayMs: number | null;
}

interface RobotsRule {
  allow: boolean;
  pattern: string;
}

interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
  crawlDelaySeconds: number | null;
}

function escapeRobotsPattern(pattern: string): string {
  return pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
}

function ruleMatches(pattern: string, path: string): boolean {
  if (pattern === '') return false;
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = new RegExp('^' + escapeRobotsPattern(body) + (anchored ? '$' : ''));
  return regex.test(path);
}

export function parseRobots(text: string, userAgent: string): RobotsPolicy {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;

  for (const rawLine of text.split(/\r\n?|\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (line.length === 0) continue;
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === 'user-agent') {
      if (!current || current.rules.length > 0 || current.crawlDelaySeconds !== null) {
        current = { agents: [], rules: [], crawlDelaySeconds: null };
        groups.push(current);
      }
      if (value.length > 0) current.agents.push(value.toLowerCase());
      continue;
    }
    if (!current) continue;

    if (field === 'allow' || field === 'disallow') {
      if (value.length > 0) current.rules.push({ allow: field === 'allow', pattern: value });
      continue;
    }
    if (field === 'crawl-delay') {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds >= 0) {
        current.crawlDelaySeconds = seconds;
      }
    }
  }

  const agentToken = userAgent.toLowerCase().split('/')[0].trim();
  let bestSpecificity = -1;
  const matched: RobotsGroup[] = [];

  for (const group of groups) {
    let specificity = -1;
    for (const agent of group.agents) {
      if (agent === '*') {
        specificity = Math.max(specificity, 0);
      } else if (agent.length > 0 && (agentToken.includes(agent) || agent.includes(agentToken))) {
        specificity = Math.max(specificity, agent.length + 1);
      }
    }
    if (specificity < 0) continue;
    if (specificity > bestSpecificity) {
      bestSpecificity = specificity;
      matched.length = 0;
      matched.push(group);
    } else if (specificity === bestSpecificity) {
      matched.push(group);
    }
  }

  const rules: RobotsRule[] = [];
  let crawlDelaySeconds: number | null = null;
  for (const group of matched) {
    rules.push(...group.rules);
    if (group.crawlDelaySeconds !== null) {
      crawlDelaySeconds =
        crawlDelaySeconds === null
          ? group.crawlDelaySeconds
          : Math.max(crawlDelaySeconds, group.crawlDelaySeconds);
    }
  }

  return {
    isAllowed(path: string): boolean {
      if (!path.startsWith('/')) return false;
      let bestLength = -1;
      let bestAllow = true;
      for (const rule of rules) {
        if (!ruleMatches(rule.pattern, path)) continue;
        const length = rule.pattern.length;
        if (length > bestLength || (length === bestLength && rule.allow)) {
          bestLength = length;
          bestAllow = rule.allow;
        }
      }
      return bestLength < 0 ? true : bestAllow;
    },
    crawlDelayMs: crawlDelaySeconds === null ? null : Math.round(crawlDelaySeconds * 1000),
  };
}
