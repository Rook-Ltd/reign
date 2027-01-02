import type { OfficialSkillInfo, SkillInfo, StarmapGraph } from '@/types/reign'
import type { ActionResponse } from '@/types/reign'
import type { CatalogSource } from '@/types/skill-catalog'
import type { SkillHubPreview, SkillHubScanResult, SkillHubSearchResponse, SkillHubSourcesResponse } from '@/types/skill-hub'

import { capabilityScoped, type ProfileScope, profileScoped, reignApi } from './client'

export function getSkills(profile?: ProfileScope): Promise<SkillInfo[]> {
  return window.reignDesktop.api<SkillInfo[]>({
    ...capabilityScoped(profile),
    path: '/api/skills'
  })
}

/** Raw SKILL.md text (frontmatter included) for ANY skill — bundled, hub, or
 *  learned — backing the Capabilities detail pane's full-skill view. */
export function getSkillContent(
  name: string,
  profile?: ProfileScope,
  /** The row's own folder: the name alone may resolve to another skill. */
  folder?: string
): Promise<{ content: string; name: string; path: string }> {
  return window.reignDesktop.api<{ content: string; name: string; path: string }>({
    ...capabilityScoped(profile),
    path: `/api/skills/content?name=${encodeURIComponent(name)}${folder ? `&path=${encodeURIComponent(folder)}` : ''}`
  })
}

export function setSkillEnabled(
  name: string,
  enabled: boolean,
  profile?: ProfileScope
): Promise<{ ok: boolean; name: string; enabled: boolean }> {
  return window.reignDesktop.api<{ ok: boolean; name: string; enabled: boolean }>({
    ...capabilityScoped(profile),
    path: '/api/skills/toggle',
    method: 'PUT',
    body: { name, enabled }
  })
}

/** Lock/unlock a skill against AGENT edits (`reign curator lock`); the user's own edits stay allowed. */
export function setSkillLocked(
  name: string,
  locked: boolean,
  profile?: ProfileScope
): Promise<{ ok: boolean; name: string; locked: boolean }> {
  return window.reignDesktop.api<{ ok: boolean; name: string; locked: boolean }>({
    ...capabilityScoped(profile),
    path: '/api/skills/lock',
    method: 'PUT',
    body: { name, locked }
  })
}

export function getStarmapGraph(): Promise<StarmapGraph> {
  return reignApi<StarmapGraph>({
    ...profileScoped(),
    // Backend REST contract — stays /api/learning even though the UI feature is
    // now "star map". Renaming this would break against an un-upgraded backend.
    path: '/api/learning/graph'
  })
}

export interface LearningNodeDetail {
  content: string
  kind: 'memory' | 'skill'
  label: string
  ok: boolean
}

export function getLearningNode(id: string, profile?: ProfileScope): Promise<LearningNodeDetail> {
  return window.reignDesktop.api<LearningNodeDetail>({
    ...capabilityScoped(profile),
    path: `/api/learning/node?id=${encodeURIComponent(id)}`
  })
}

export function deleteLearningNode(id: string, profile?: ProfileScope): Promise<{ message: string; ok: boolean }> {
  return window.reignDesktop.api<{ message: string; ok: boolean }>({
    ...capabilityScoped(profile),
    path: '/api/learning/node',
    method: 'DELETE',
    body: { id }
  })
}

export function editLearningNode(
  id: string,
  content: string,
  profile?: ProfileScope
): Promise<{ message: string; ok: boolean }> {
  return window.reignDesktop.api<{ message: string; ok: boolean }>({
    ...capabilityScoped(profile),
    path: '/api/learning/node',
    method: 'PUT',
    body: { content, id }
  })
}

// ---------------------------------------------------------------------------
// Skills hub — search / preview / scan / install (parity with `reign skills`
// and the dashboard's Browse-hub tab). Installs spawn background actions whose
// logs are tailed via getActionStatus().
// ---------------------------------------------------------------------------

const HUB_REQUEST_TIMEOUT_MS = 45_000

/** The full built-in optional-skills catalog (local checkout scan — fast),
 *  with per-profile installed flags. Feeds the Capabilities Skills list's
 *  "available to install" rows. */
export function getOfficialSkills(profile?: ProfileScope): Promise<{ skills: OfficialSkillInfo[]; provider_sources?: CatalogSource[] }> {
  return window.reignDesktop.api<{ skills: OfficialSkillInfo[]; provider_sources?: CatalogSource[] }>({
    ...capabilityScoped(profile),
    path: '/api/skills/hub/official'
  })
}

export interface SkillHubUpdate {
  /** Stock hub rows: a hub skill whose upstream source has a newer version. */
  name?: string
  identifier: string
  source?: string
  /** Provider check rows (`check` method, keyed by identifier): only `update_available` rows are listed. */
  installed_version?: string | null
  latest_version?: string | null
  state?: 'current' | 'update_available' | 'removed' | 'pending' | 'unavailable' | 'blocked'
  installation_revision?: string | null
}

export interface SkillHubUpdatesResponse {
  updates: SkillHubUpdate[]
  /** A provider source whose check failed; its managed installs have no verdict. */
  provider_errors?: { source: string; code: string; message: string }[]
}

/** Hub skills with a newer upstream version (`reign skills check`), plus provider check rows. Slow: fetches every source. */
export function getSkillHubUpdates(profile?: ProfileScope): Promise<SkillHubUpdatesResponse> {
  return window.reignDesktop.api<SkillHubUpdatesResponse>({
    ...capabilityScoped(profile),
    path: '/api/skills/hub/updates',
    timeoutMs: 120_000
  })
}

export function getSkillHubSources(profile?: null | string): Promise<SkillHubSourcesResponse> {
  return reignApi<SkillHubSourcesResponse>({
    ...profileScoped(profile),
    path: '/api/skills/hub/sources',
    timeoutMs: HUB_REQUEST_TIMEOUT_MS
  })
}

export function searchSkillsHub(
  query: string,
  source = 'all',
  limit = 20,
  profile?: null | string
): Promise<SkillHubSearchResponse> {
  const params = new URLSearchParams({ q: query, source, limit: String(limit) })

  return reignApi<SkillHubSearchResponse>({
    ...profileScoped(profile),
    path: `/api/skills/hub/search?${params.toString()}`,
    timeoutMs: HUB_REQUEST_TIMEOUT_MS
  })
}

export function previewSkillHub(identifier: string, profile?: ProfileScope): Promise<SkillHubPreview> {
  return window.reignDesktop.api<SkillHubPreview>({
    ...capabilityScoped(profile),
    path: `/api/skills/hub/preview?identifier=${encodeURIComponent(identifier)}`,
    timeoutMs: HUB_REQUEST_TIMEOUT_MS
  })
}

export function scanSkillHub(identifier: string, profile?: ProfileScope): Promise<SkillHubScanResult> {
  return window.reignDesktop.api<SkillHubScanResult>({
    ...capabilityScoped(profile),
    path: `/api/skills/hub/scan?identifier=${encodeURIComponent(identifier)}`,
    timeoutMs: HUB_REQUEST_TIMEOUT_MS
  })
}

export function installSkillFromHub(identifier: string, profile?: ProfileScope): Promise<ActionResponse> {
  return window.reignDesktop.api<ActionResponse>({
    ...capabilityScoped(profile),
    path: '/api/skills/hub/install',
    method: 'POST',
    body: { identifier }
  })
}

export function uninstallSkillFromHub(name: string, profile?: ProfileScope): Promise<ActionResponse> {
  return window.reignDesktop.api<ActionResponse>({
    ...capabilityScoped(profile),
    path: '/api/skills/hub/uninstall',
    method: 'POST',
    body: { name }
  })
}

export function updateSkillsFromHub(profile?: ProfileScope): Promise<ActionResponse> {
  return window.reignDesktop.api<ActionResponse>({
    ...capabilityScoped(profile),
    path: '/api/skills/hub/update',
    method: 'POST',
    body: {}
  })
}

/** Update the one hub skill recorded under `name`. An older Reign has no such route and refuses. */
export function updateSkillFromHub(name: string, profile?: ProfileScope): Promise<ActionResponse> {
  return window.reignDesktop.api<ActionResponse>({
    ...capabilityScoped(profile),
    path: '/api/skills/hub/update-one',
    method: 'POST',
    body: { name }
  })
}
