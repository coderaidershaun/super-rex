// Proves the one order of skill libraries that search, the plan, the brief and rex_skill share, from the repo's own folders to the person's.
import { expect, test } from 'claude-code/testing'

import type { RexLibrary, RexLibraryPlace } from '../../types'
import { LIBRARIES, orderOf } from './libraries'

const REPO = '/home/person/repo'
const PLUGIN = '/home/person/.claude/plugins/super-rex'
const TEAM: RexLibrary = { name: 'team-skills', server: 'team-skills', reach: { kind: 'server', server: 'team-skills' }, place: 'outside', pin: null }
const REVIEWED_ARGV = ['rex', 'skills', 'serve', '--name', 'reviewed', '--library', '../reviewed-library']
const REVIEWED: RexLibrary = { name: 'reviewed', server: `command: ${REVIEWED_ARGV.join(' ')}`, reach: { kind: 'command', argv: REVIEWED_ARGV }, place: 'outside', pin: `sha256:${'6'.repeat(64)}` }

function folder(name: string, place: RexLibraryPlace, dir: string): RexLibrary {
  return { name, server: `folder: ${dir}`, reach: { kind: 'folder', dir }, place }
}

test('the one order of libraries: main, worktree, the plugin library, the listed skills, the outside libraries in config order, project, user', () => {
  const inJob = { repo: REPO, worktree: `${REPO}.worktrees/0gaq820001`, pluginRoot: PLUGIN, home: '/home/person' }
  const noJob = { repo: REPO, worktree: null, pluginRoot: PLUGIN, home: null }
  const house: RexLibrary = { name: 'super-rex', server: 'plugin:super-rex:library', reach: { kind: 'server', server: 'plugin:super-rex:library' }, place: 'house' }

  expect(orderOf(inJob, [...LIBRARIES, TEAM, REVIEWED])).toEqual([
    folder('local-main', 'main', `${REPO}/.rex/skills`),
    folder('local-worktree', 'worktree', `${REPO}.worktrees/0gaq820001/.rex/skills`),
    house,
    folder('super-rex-listed', 'listed', `${PLUGIN}/skills`),
    TEAM,
    REVIEWED,
    folder('local-project', 'project', `${REPO}/.claude/skills`),
    folder('local-user', 'user', '/home/person/.claude/skills'),
  ])
  expect(orderOf(noJob, LIBRARIES)).toEqual([folder('local-main', 'main', `${REPO}/.rex/skills`), house, folder('super-rex-listed', 'listed', `${PLUGIN}/skills`), folder('local-project', 'project', `${REPO}/.claude/skills`)])
  expect(orderOf(noJob, [TEAM]).map(one => one.name)).toEqual(['local-main', 'super-rex-listed', 'team-skills', 'local-project'])
})
