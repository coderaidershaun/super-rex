// Proves the repo facts on a fixture repo: root files and manifests at any depth, the names of the dependency tables of Cargo.toml and package.json, and the cap of 200 that the record names.
import { expect, test } from 'claude-code/testing'

import { CONFIG_ON, ROOT, world } from '../book/kit'
import { JOB, scripted } from '../tools/act-kit'
import { cargoDependencies, FACTS_CAP, packageDependencies, repoHasOf } from './facts'
import { at, bookWithAgent, events, lsFiles, MATCHING_REQUEST, repoFiles } from './search-kit'
import { REPO_DEPENDENCIES, REPO_FILES, REPO_HAS, REPO_TEXTS } from './search-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const

test('repo_has holds the tracked files at the root and each tracked manifest at any depth, sorted, once each', () => {
  expect(repoHasOf(REPO_FILES)).toEqual(REPO_HAS)
  expect(repoHasOf(['b/go.mod', 'a/pyproject.toml', 'x/y/Gemfile', 'x/pom.xml', 'x/build.gradle.kts', 'x/notes.md', 'z.txt'])).toEqual(['a/pyproject.toml', 'b/go.mod', 'x/build.gradle.kts', 'x/pom.xml', 'x/y/Gemfile', 'z.txt'])
})

test('a Cargo.toml gives the names of its four dependency tables, in table and dotted form, and nothing of other tables', () => {
  expect(cargoDependencies(REPO_TEXTS[`${ROOT}/Cargo.toml`] ?? '')).toEqual(['crossbeam-channel', 'serde', 'criterion', 'bytes'])
  expect(cargoDependencies('[dependencies.tokio]\nversion = "1"\n[workspace.dependencies.anyhow]\nversion = "1"\n[features]\ndefault = []\n')).toEqual(['tokio', 'anyhow'])
})

test('a package.json gives the names of dependencies, devDependencies and peerDependencies, and one that is not JSON gives none', () => {
  expect(packageDependencies(REPO_TEXTS[`${ROOT}/web/package.json`] ?? '')).toEqual(['react', 'typescript', 'react-dom'])
  expect(packageDependencies('{ not json')).toEqual([])
})

test('the record of a search in the fixture repo pins both facts as code read them', async ($, on) => {
  repoFiles(on)
  const session = world(on, { config: CONFIG_ON, seed: bookWithAgent('d1', 'decision-maker'), processAnswer: scripted([lsFiles()]), mcpAnswer: () => ({ reject: 'no library in this test' }) })
  await $.session.start(START)

  await $.tool.call({ tool: 'mcp__super-rex__rex_skill_search', agentId: 'd1', requests: [MATCHING_REQUEST] })

  const request = at(events(session, 'search.record')[0]?.data, 'requests', 0)
  expect([at(request, 'form', 'facts', 'repo_has'), at(request, 'form', 'facts', 'repo_dependencies'), at(request, 'facts_capped')]).toEqual([REPO_HAS, REPO_DEPENDENCIES, undefined])
})

test('a repo with more than 200 root files sends the first 200 in sort order, and the record says facts_capped without marking the job degraded', async ($, on) => {
  const many = Array.from({ length: FACTS_CAP + 50 }, (_unused, index) => `file-${String(index).padStart(3, '0')}.txt`)
  repoFiles(on, {})
  const session = world(on, { config: CONFIG_ON, seed: bookWithAgent('d1', 'decision-maker'), processAnswer: scripted([lsFiles(many)]), mcpAnswer: () => ({ reject: 'no library in this test' }) })
  await $.session.start(START)

  await $.tool.call({ tool: 'mcp__super-rex__rex_skill_search', agentId: 'd1', requests: [MATCHING_REQUEST] })

  const sent = at(events(session, 'search.record')[0]?.data, 'requests', 0, 'form', 'facts', 'repo_has')
  expect(sent).toEqual([...many].sort().slice(0, FACTS_CAP))
  expect(at(events(session, 'search.record')[0]?.data, 'requests', 0, 'facts_capped')).toBe(true)
  expect(events(session, 'job.degraded')).toEqual([])
  expect(session.book().jobs.find(job => job.id === JOB)?.degraded).toEqual([])
})
