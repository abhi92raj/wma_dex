/**
 * The predefined skill catalogue — the skills a person can give an agent
 * by picking, instead of hoping a hire manifest happens to carry them.
 *
 * Until now capabilities were not a user field at all: they only rode an
 * imported hire manifest (shared/hire.ts validates them as routing hints,
 * at most 12 tags). This catalogue is the pickable source: every skill
 * grants a small set of those same capability tags, and picking skills in
 * Add Agent merges their tags (deduped, capped at the same 12) into the
 * agent's hive capabilities, where the orchestrator's routing reads them.
 *
 * The catalogue is keyed to the Kraken Village houses
 * (renderer scene/office/krakenVillage.ts): each skill names the village
 * house it belongs to, so the skill you pick, the house the builder sits
 * in, and the gear the character wears all tell the same story.
 *
 * Added 2026-11-29 by Muse (Meta AI).
 */
export interface SkillDef {
  /** Stable id, also the routing-friendly short name. */
  id: string;
  /** What the picker calls it. */
  label: string;
  /** One line for the picker: what this skill makes the agent good at. */
  blurb: string;
  /** The Kraken Village house this skill belongs to ('' for none). */
  house: string;
  /** Capability tags granted, in the hire validator's shape (≤40 chars). */
  tags: readonly string[];
}

export const SKILL_CATALOG: readonly SkillDef[] = [
  { id: 'orchestrator', label: 'Orchestrator', house: 'Town Hall', blurb: 'Plans the work, delegates it, audits the results.', tags: ['planning', 'delegation', 'audit'] },
  { id: 'backend-engineer', label: 'Backend Builder', house: 'The Forge', blurb: 'APIs, services and server-side logic, built to last.', tags: ['backend', 'api', 'services'] },
  { id: 'frontend', label: 'Frontend Builder', house: 'The Lantern Studio', blurb: 'Interfaces people actually enjoy using.', tags: ['frontend', 'react', 'css'] },
  { id: 'ui-ux-expert', label: 'UI / UX Designer', house: 'The Lantern Studio', blurb: 'Layout, flow and the feel of the thing.', tags: ['ui', 'ux', 'design'] },
  { id: 'data-engineer', label: 'Data Engineer', house: 'The Pearl Archive', blurb: 'Pipelines, SQL and models that stay trustworthy.', tags: ['data', 'sql', 'pipelines'] },
  { id: 'chief-architect', label: 'Chief Architect', house: "The Architect's Tower", blurb: 'System design and the decisions that shape everything after.', tags: ['architecture', 'system-design', 'code-review'] },
  { id: 'product-manager', label: 'Product Manager', house: "Harbourmaster's House", blurb: 'Requirements, priorities and what ships next.', tags: ['product', 'requirements'] },
  { id: 'team-lead', label: 'Team Lead', house: "Foreman's House", blurb: 'Coordinates builders and keeps delivery honest.', tags: ['coordination', 'delivery', 'testing'] },
  { id: 'project-manager', label: 'Project Manager', house: 'The Ledger House', blurb: 'Schedules, tracking and reporting that match reality.', tags: ['scheduling', 'tracking', 'reporting'] },
  { id: 'market-researcher', label: 'Market Researcher', house: 'The Lookout', blurb: 'Finds, checks and summarises what the team needs to know.', tags: ['research', 'analysis'] },
  { id: 'agent-organizer', label: 'Agent Organizer', house: 'The Roster Hut', blurb: 'Rosters, routing and who should take which job.', tags: ['routing', 'triage'] },
  { id: 'builder', label: 'Builder', house: "Builder's Cottage", blurb: 'General-purpose making: code, fixes and features.', tags: ['coding', 'implementation'] },
  { id: 'docs', label: 'Documenter', house: 'The Pearl Archive', blurb: 'Docs and notes the next person can actually use.', tags: ['docs', 'writing'] },
  { id: 'devops', label: 'DevOps', house: 'The Forge', blurb: 'Builds, CI and the machinery that ships the work.', tags: ['devops', 'ci', 'infra'] },
] as const;

export function skillById(id: string): SkillDef | undefined {
  return SKILL_CATALOG.find((s) => s.id === id);
}

/** The capability tags a set of picked skills grants: unioned in catalogue
 *  order, deduped, capped at the hire validator's 12. Existing tags (from
 *  a hire manifest) come first and are never dropped by picking skills. */
export function capabilitiesForSkills(picked: readonly string[], existing: readonly string[] = []): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (tag: string): void => {
    const t = tag.trim().slice(0, 40);
    if (t && !seen.has(t) && out.length < 12) { seen.add(t); out.push(t); }
  };
  for (const t of existing) add(t);
  for (const skill of SKILL_CATALOG) {
    if (picked.includes(skill.id)) for (const t of skill.tags) add(t);
  }
  return out;
}
