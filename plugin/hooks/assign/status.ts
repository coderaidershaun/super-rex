// The decisions section of rex_status: each placement, answer and grid agent the job's record holds, with its source and reason, so the challenger checks what was recorded.
import type { RexDecision } from '../../types'
import type { StatusContext, StatusSection } from '../parts'

const PREFIXES = ['open_when.', 'file.', 'language.', 'no.', 'answer.'] as const

/** The part of a decision's key after `decision.<task or role>.`: a skill, a skill's other file, `<row>.<criterion>` of an answer recorded before record 2, or the item itself. */
function itemKey(decision: RexDecision): string {
  if (decision.item === 'skill') return decision.value
  const prefix = PREFIXES.find(each => decision.item.startsWith(each))
  return prefix === undefined ? decision.item : decision.item.slice(prefix.length)
}

function placementOf(decision: RexDecision): string {
  if (decision.item === 'skill') return 'read first'
  if (decision.item.startsWith('language.')) return `read first (language ${decision.value})`
  if (decision.item.startsWith('open_when.') || decision.item.startsWith('file.')) return `open when ${decision.value}`
  if (decision.item.startsWith('no.')) return 'left out'
  return decision.value
}

export function decisionLine(decision: RexDecision): string {
  const subject = decision.subject.slice(decision.subject.indexOf(':') + 1)
  return `decision.${subject}.${itemKey(decision)}=${decision.source}: ${placementOf(decision)}; ${decision.reason}`
}

function decisionLines(ctx: StatusContext): readonly string[] {
  return ctx.job?.decisions.map(decisionLine) ?? []
}

export const DECISIONS_SECTION: StatusSection = { name: 'decisions', order: 40, lines: decisionLines }
