// A gate check that only a test adds, as another module adds one: its own closed hook on one tool, whose catch refuses when it throws.
import type { On } from 'claude-code'

const PROBE_NAME = 'probe'

export class ProbeBrokeError extends Error {
  constructor() {
    super('the probe check broke')
    this.name = 'ProbeBrokeError'
  }
}

export function registerProbeCheck(on: On): void {
  on('tool.call', { tool: 'mcp__probe__check' }, () => {
    throw new ProbeBrokeError()
  }).catch((_$, e, next) => (next.called ? next(e) : { deny: `rex gate: ${PROBE_NAME} failed (${next.error.message ?? next.error.kind}); refused` }))
}
