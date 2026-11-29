// Merges the pages that several libraries answered for one request into one page: tier, then library priority, then rank in the library, then name.
// A skill that an earlier library also answers is shadowed and listed under dropped; the places say where each library goes on, so no item is lost or shown twice.
import type { LibraryPlace, RequestPlaces } from './cursor'

const TIERS = ['A', 'B', 'C'] as const
export type Tier = (typeof TIERS)[number]

/** One item as a library answered it: JSON from outside the mod, read field by field. */
export type Item = { readonly [key: string]: unknown }

/** One library's result for one request, read from its answer. */
export type LibraryResult = {
  readonly items: readonly Item[]
  readonly more: number
  readonly cursor: string | null
  readonly gaps: readonly Item[]
  readonly unrecognised: readonly Unrecognised[]
  readonly dropped: readonly Item[]
  readonly isOverBudget: boolean
}

/** What one library answered for the request, and the place that fetched it; libraries come in priority order. */
export type Fetched = { readonly library: string; readonly place: LibraryPlace; readonly result: LibraryResult }

export type Shown = { readonly library: string; readonly skill: string; readonly tier: Tier; readonly item: Item }
/** `item` is a library's own dropped entry; `rawSkill` the text in the place of the skill name of a malformed item, whose `skill` is then empty. */
export type Dropped = { readonly skill: string; readonly library: string; readonly reason: string; readonly item: Item | null; readonly rawSkill: string | null }
export type Gap = { readonly library: string; readonly gap: Item }
export type Unrecognised = { readonly library: string; readonly word: unknown }

export type MergedPage = {
  readonly shown: readonly Shown[]
  readonly dropped: readonly Dropped[]
  readonly gaps: readonly Gap[]
  readonly unrecognised: readonly Unrecognised[]
  readonly more: number
  readonly isOverBudget: boolean
  /** Where each library goes on; empty when no library has more. */
  readonly places: RequestPlaces
}

type Candidate = { readonly library: string; readonly priority: number; readonly rank: number; readonly item: Item; readonly skill: string; readonly tier: Tier | null }

const SKILL_NAME = /^[a-z0-9][a-z0-9-]*$/

function tierOf(value: unknown): Tier | null {
  return TIERS.find(tier => tier === value) ?? null
}

function tierRank(tier: Tier | null): number {
  return tier === null ? TIERS.length : TIERS.indexOf(tier)
}

/**
 * A library's fetched page in tier order, its own order kept inside a tier.
 * The same page fetched again sorts the same way, so `skip` counts a prefix of
 * this order even when a library answers out of tier order.
 */
function inTierOrder(items: readonly Item[]): readonly Item[] {
  return items.map((item, index) => ({ item, index, tier: tierRank(tierOf(item['tier'])) })).sort((a, b) => a.tier - b.tier || a.index - b.index).map(one => one.item)
}

function candidatesOf(fetched: readonly Fetched[]): Candidate[] {
  return fetched.flatMap((page, priority) =>
    inTierOrder(page.result.items)
      .slice(page.place.skip)
      .map((item, index) => {
        const skill = item['skill']
        return { library: page.library, priority, rank: page.place.skip + index, item, skill: typeof skill === 'string' ? skill : '', tier: tierOf(item['tier']) }
      }),
  )
}

function order(a: Candidate, b: Candidate): number {
  return tierRank(a.tier) - tierRank(b.tier) || a.priority - b.priority || a.rank - b.rank || (a.skill < b.skill ? -1 : a.skill > b.skill ? 1 : 0)
}

/** Why a candidate is not shown, or null when it is: an item not in the form of a search item, or a skill an earlier library also answers. */
function dropReason(candidate: Candidate, all: readonly Candidate[]): string | null {
  if (candidate.tier === null || !SKILL_NAME.test(candidate.skill)) {
    return 'the library answered an item with no skill name or no tier A, B or C'
  }
  const earlier = all.find(other => other.skill === candidate.skill && other.priority < candidate.priority)
  return earlier === undefined ? null : `shadowed by ${candidate.skill} of library ${earlier.library}, which comes first`
}

/** A gap that names no skill is about a need: it stays only when every library that answered reports it, in the words of the first. */
function mergedGaps(fetched: readonly Fetched[]): Gap[] {
  const isNeedGap = (gap: Item): boolean => gap['skill'] === undefined
  const gaps: Gap[] = []
  fetched.forEach((page, index) => {
    for (const gap of page.result.gaps) {
      const isAboutNeed = isNeedGap(gap)
      const isEverywhere = fetched.every(other => other.result.gaps.some(each => isNeedGap(each) && each['need'] === gap['need']))
      const isFirst = fetched.slice(0, index).every(other => !other.result.gaps.some(each => isNeedGap(each) && each['need'] === gap['need']))
      if (!isAboutNeed || (isEverywhere && isFirst)) {
        gaps.push({ library: page.library, gap })
      }
    }
  })
  return gaps
}

/** Each value once by its key, the first kept: the record keeps one row for each skill and library. */
function uniqueBy<T>(values: readonly T[], keyOf: (value: T) => string): T[] {
  const seen = new Set<string>()
  return values.filter(value => {
    const key = keyOf(value)
    const isNew = !seen.has(key)
    seen.add(key)
    return isNew
  })
}

/** Where a library goes on after this page: the same page past what it consumed, else its next page, else nowhere. */
function nextPlace(page: Fetched, consumed: number): LibraryPlace | null {
  const left = page.result.items.length - page.place.skip - consumed
  if (left > 0) {
    return { cursor: page.place.cursor, skip: page.place.skip + consumed }
  }
  return page.result.cursor === null ? null : { cursor: page.result.cursor, skip: 0 }
}

/**
 * The page of at most `limit` items. Each library's items come in its tier
 * order, so what this page consumed of each library is a prefix of that order.
 */
export function mergePage(fetched: readonly Fetched[], limit: number): MergedPage {
  const candidates = candidatesOf(fetched).sort(order)
  const shown: Shown[] = []
  const dropped: Dropped[] = []
  const consumed = new Map<string, number>()
  for (const candidate of candidates) {
    const reason = dropReason(candidate, candidates)
    if (reason === null && shown.length >= limit) {
      break
    }
    if (reason === null && candidate.tier !== null) {
      shown.push({ library: candidate.library, skill: candidate.skill, tier: candidate.tier, item: candidate.item })
    } else {
      const isNamed = SKILL_NAME.test(candidate.skill)
      dropped.push({ skill: isNamed ? candidate.skill : '', library: candidate.library, reason: reason ?? '', item: null, rawSkill: isNamed ? null : candidate.skill })
    }
    consumed.set(candidate.library, (consumed.get(candidate.library) ?? 0) + 1)
  }
  const ownDropped = fetched.flatMap(page => page.result.dropped.map(item => ({ skill: String(item['skill'] ?? ''), library: page.library, reason: String(item['reason'] ?? ''), item, rawSkill: null })))
  const places: { [library: string]: LibraryPlace } = {}
  let more = 0
  for (const page of fetched) {
    const used = consumed.get(page.library) ?? 0
    more += page.result.items.length - page.place.skip - used + page.result.more
    const next = nextPlace(page, used)
    if (next !== null) {
      places[page.library] = next
    }
  }
  return {
    shown,
    dropped: uniqueBy([...ownDropped, ...dropped], one => JSON.stringify([one.skill, one.library])),
    gaps: mergedGaps(fetched),
    unrecognised: uniqueBy(
      fetched.flatMap(page => page.result.unrecognised.map(word => ({ library: page.library, word }))),
      one => JSON.stringify(one.word) ?? '',
    ),
    more,
    isOverBudget: fetched.some(page => page.result.isOverBudget),
    places,
  }
}
