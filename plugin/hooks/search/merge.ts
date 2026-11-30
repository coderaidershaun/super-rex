// Merges the pages that several libraries answered for one request into one page: tier, then library priority, then rank in the library, then name.
// A skill that an earlier library holds or an earlier page showed is listed under dropped, an open_when target listed before is left out, and the places say where each library goes on, so no item is lost or shown twice.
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

/** `item` is the card whole, as the book keeps it; `pageItem` is what the agent reads, with each open_when target listed before left out. */
export type Shown = { readonly library: string; readonly skill: string; readonly tier: Tier; readonly item: Item; readonly pageItem: Item }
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
  /** The keys this page showed, in order: `skill:<name>` for each item and `open:<skill>/<file>` for each open_when target. */
  readonly shownKeys: readonly string[]
}

/**
 * Which libraries hold which skills beyond the pages of this request: `order`
 * names every library of the search in priority order, and `held` gives for a
 * library the skills it holds as files or by the names its head listed.
 */
export type Holders = { readonly order: readonly string[]; readonly held: ReadonlyMap<string, ReadonlySet<string>> }

type Candidate = { readonly library: string; readonly priority: number; readonly rank: number; readonly item: Item; readonly skill: string; readonly tier: Tier | null }

/** A skill name as a search item gives one; an item with any other text in its place is dropped. */
export const SKILL_NAME = /^[a-z0-9][a-z0-9-]*$/
const SKILL_FILE = 'SKILL.md'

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

/** The priority of a page's library: its place in the order of the search when one is given, else its place among the pages. */
function priorityOf(library: string, index: number, holders: Holders | null): number {
  const place = holders === null ? -1 : holders.order.indexOf(library)
  return place === -1 ? index : place
}

function candidatesOf(fetched: readonly Fetched[], holders: Holders | null): Candidate[] {
  return fetched.flatMap((page, index) =>
    inTierOrder(page.result.items)
      .slice(page.place.skip)
      .map((item, rank) => {
        const skill = item['skill']
        return { library: page.library, priority: priorityOf(page.library, index, holders), rank: page.place.skip + rank, item, skill: typeof skill === 'string' ? skill : '', tier: tierOf(item['tier']) }
      }),
  )
}

/** The first library in priority order before the candidate's own that holds its skill: by an item of its answer, as a file, or by a name of its head; null when none does. */
function earlierHolder(candidate: Candidate, all: readonly Candidate[], holders: Holders | null): string | null {
  const answered = all.filter(other => other.skill === candidate.skill && other.priority < candidate.priority).sort((a, b) => a.priority - b.priority)[0]
  const place = holders === null ? -1 : holders.order.findIndex((library, priority) => priority < candidate.priority && holders.held.get(library)?.has(candidate.skill) === true)
  const byName = holders?.order[place]
  if (byName !== undefined && (answered === undefined || place < answered.priority)) {
    return byName
  }
  return answered?.library ?? null
}

function order(a: Candidate, b: Candidate): number {
  return tierRank(a.tier) - tierRank(b.tier) || a.priority - b.priority || a.rank - b.rank || (a.skill < b.skill ? -1 : a.skill > b.skill ? 1 : 0)
}

/** Why a candidate is not shown, or null when it is: an item not in the form of a search item, a skill an earlier page showed, or a skill an earlier library holds. */
function dropReason(candidate: Candidate, all: readonly Candidate[], earlierPages: ReadonlySet<string>, holders: Holders | null): string | null {
  if (candidate.tier === null || !SKILL_NAME.test(candidate.skill)) {
    return 'the library answered an item with no skill name or no tier A, B or C'
  }
  if (earlierPages.has(skillKey(candidate.skill))) {
    return `shadowed: ${candidate.skill} was shown on an earlier page`
  }
  const earlier = earlierHolder(candidate, all, holders)
  return earlier === null ? null : `shadowed by ${candidate.skill} of library ${earlier}, which comes first`
}

function skillKey(skill: string): string {
  return `skill:${skill}`
}

/** The target of an open_when entry as `<skill>/<file>`: the card's own skill when the entry names only a file, `SKILL.md` when it names only a skill; null when it names neither. */
function targetOf(entry: unknown, ownSkill: string): string | null {
  const skill: unknown = typeof entry === 'object' && entry !== null ? Reflect.get(entry, 'skill') : undefined
  const file: unknown = typeof entry === 'object' && entry !== null ? Reflect.get(entry, 'file') : undefined
  if (typeof skill !== 'string' && typeof file !== 'string') {
    return null
  }
  return `${typeof skill === 'string' ? skill : ownSkill}/${typeof file === 'string' ? file : SKILL_FILE}`
}

/** A target is listed when an open_when entry named it before, or, for a `SKILL.md`, when its skill was shown as an item. */
function isListed(target: string, listed: ReadonlySet<string>): boolean {
  const isSkillFile = target.endsWith(`/${SKILL_FILE}`)
  return listed.has(`open:${target}`) || (isSkillFile && listed.has(skillKey(target.slice(0, -`/${SKILL_FILE}`.length))))
}

/** Every key that a page of these items could hold or ask about, so the hashes of a cursor can be matched against them. */
export function pageKeys(fetched: readonly Fetched[]): readonly string[] {
  return fetched.flatMap(page =>
    page.result.items.flatMap(item => {
      const skill = typeof item['skill'] === 'string' ? item['skill'] : ''
      const entries: unknown = item['open_when']
      const targets = Array.isArray(entries) ? entries.flatMap(entry => targetOf(entry, skill) ?? []) : []
      return [skillKey(skill), ...targets.flatMap(target => [`open:${target}`, ...(target.endsWith(`/${SKILL_FILE}`) ? [skillKey(target.slice(0, -`/${SKILL_FILE}`.length))] : [])])]
    }),
  )
}

/** The item as this page shows it: each open_when entry whose target was listed before is left out; the item's own key and each new target are listed. */
function pageItemOf(item: Item, skill: string, listed: Set<string>, shownKeys: string[]): Item {
  listed.add(skillKey(skill))
  shownKeys.push(skillKey(skill))
  const entries: unknown = item['open_when']
  if (!Array.isArray(entries)) {
    return item
  }
  const kept = entries.filter(entry => {
    const target = targetOf(entry, skill)
    if (target === null) {
      return true
    }
    if (isListed(target, listed)) {
      return false
    }
    listed.add(`open:${target}`)
    shownKeys.push(`open:${target}`)
    return true
  })
  return { ...item, open_when: kept }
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
 * `earlierPages` holds the keys that the earlier pages of the same search showed,
 * and `holders` what each library of the search holds beyond these pages.
 */
export function mergePage(fetched: readonly Fetched[], limit: number, earlierPages: ReadonlySet<string> = new Set(), holders: Holders | null = null): MergedPage {
  const candidates = candidatesOf(fetched, holders).sort(order)
  const shown: Shown[] = []
  const dropped: Dropped[] = []
  const consumed = new Map<string, number>()
  const listed = new Set(earlierPages)
  const shownKeys: string[] = []
  for (const candidate of candidates) {
    const reason = dropReason(candidate, candidates, earlierPages, holders)
    if (reason === null && shown.length >= limit) {
      break
    }
    if (reason === null && candidate.tier !== null) {
      const pageItem = pageItemOf(candidate.item, candidate.skill, listed, shownKeys)
      shown.push({ library: candidate.library, skill: candidate.skill, tier: candidate.tier, item: candidate.item, pageItem })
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
    shownKeys,
  }
}
