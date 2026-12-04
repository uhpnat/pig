import { todayIn } from './format'
import type { AppState, FortuneCard, MemberId, Reveal } from './types'

/**
 * Older or partially written AppState snapshots can retain the reveal activity and
 * its linked contributions while losing the reveal record itself. Rebuild that record
 * so the daily gate and the idempotent reveal action still recognize the completed roll.
 */
export function recoverMissingReveals(state: AppState): AppState {
  const reveals = [...(state.reveals ?? [])]
  const knownDates = new Set(reveals.map((reveal) => reveal.date))
  const resetAt = state.dataResetAt || ''
  const groups = new Map<string, { date: string; id: string; contributions: typeof state.contributions }>()
  const explicitlyResetDates = new Set<string>()

  for (const activity of state.activity ?? []) {
    if (activity.type !== 'system' || (resetAt && activity.at < resetAt)) continue
    const explicitDate = activity.description?.match(/^date:(\d{4}-\d{2}-\d{2})$/)?.[1]
    const legacyDate = activity.title.match(/đặt lại lượt mở số ngày\s+(\d{2})\/(\d{2})\/(\d{4})/i)
    if (explicitDate) explicitlyResetDates.add(explicitDate)
    else if (legacyDate) explicitlyResetDates.add(`${legacyDate[3]}-${legacyDate[2]}-${legacyDate[1]}`)
  }

  for (const contribution of state.contributions ?? []) {
    if (!contribution.revealId || (resetAt && contribution.createdAt < resetAt)) continue
    const key = `${contribution.date}:${contribution.revealId}`
    const group = groups.get(key) ?? { date: contribution.date, id: contribution.revealId, contributions: [] }
    group.contributions.push(contribution)
    groups.set(key, group)
  }

  const revealActivities = (state.activity ?? []).filter(
    (activity) => activity.type === 'reveal' && (!resetAt || activity.at >= resetAt),
  )
  const closeTo = (left: string, right: string) => {
    const a = Date.parse(left)
    const b = Date.parse(right)
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 120_000
  }

  const orderedGroups = [...groups.values()].sort((left, right) => {
    const dateOrder = left.date.localeCompare(right.date)
    if (dateOrder) return dateOrder
    const leftCreatedAt = left.contributions.map((item) => item.createdAt).sort()[0] ?? ''
    const rightCreatedAt = right.contributions.map((item) => item.createdAt).sort()[0] ?? ''
    return leftCreatedAt.localeCompare(rightCreatedAt)
  })
  for (const group of orderedGroups) {
    if (knownDates.has(group.date) || explicitlyResetDates.has(group.date)) continue
    const amounts: Record<MemberId, number> = { a: 0, b: 0 }
    const latestByMember = new Map<MemberId, (typeof group.contributions)[number]>()
    for (const contribution of group.contributions) {
      const previous = latestByMember.get(contribution.member)
      const contributionVersion = contribution.confirmationResetAt || contribution.createdAt
      const previousVersion = previous?.confirmationResetAt || previous?.createdAt || ''
      if (!previous || contributionVersion >= previousVersion) latestByMember.set(contribution.member, contribution)
    }
    for (const [member, contribution] of latestByMember) amounts[member] = contribution.amount
    const activity = revealActivities.find((item) => group.contributions.some((contribution) => closeTo(item.at, contribution.createdAt)))
      ?? revealActivities.find((item) => todayIn(state.journey?.timezone, new Date(item.at)) === group.date)
    const createdAt = activity?.at ?? group.contributions.map((item) => item.createdAt).sort()[0]
    const reveal: Reveal = {
      id: group.id,
      date: group.date,
      initiatedBy: activity?.member ?? group.contributions[0]?.member ?? 'a',
      status: 'revealed',
      amounts,
      metadata: {
        algorithm: 'recovered-from-contributions',
        source: 'server',
        daysLeft: 0,
        remaining: { a: 0, b: 0 },
        bounds: { a: [0, 0], b: [0, 0] },
        monthBudget: { a: 0, b: 0 },
      },
      createdAt,
      updatedAt: createdAt,
    }
    reveals.push(reveal)
    knownDates.add(group.date)
  }

  // If legacy data has the reveal activity but its linked contribution rows are also
  // absent, recover the two displayed amounts from the activity description itself.
  for (const activity of revealActivities) {
    const date = todayIn(state.journey?.timezone, new Date(activity.at))
    if (knownDates.has(date) || explicitlyResetDates.has(date) || !state.journey) continue
    // Synthetic/legacy entries may use a local savings date that differs from their
    // UTC timestamp. If matching contributions already identify this event, don't
    // create a second reveal from the activity timestamp's calendar date.
    if ([...groups.values()].some((group) => group.contributions.some((contribution) => closeTo(activity.at, contribution.createdAt)))) continue
    const description = activity.description ?? ''
    const readAmount = (member: MemberId) => {
      const name = state.journey!.members[member].name
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const match = description.match(new RegExp(`${escaped}\\s*:\\s*\\+?([\\d.,]+)`, 'i'))
      return match ? Number(match[1].replace(/\D/g, '')) : null
    }
    const amountA = readAmount('a')
    const amountB = readAmount('b')
    if (amountA === null || amountB === null) continue
    const createdAt = activity.at
    reveals.push({
      id: `rv_recovered_${date}`,
      date,
      initiatedBy: activity.member ?? 'a',
      status: 'revealed',
      amounts: { a: amountA, b: amountB },
      metadata: {
        algorithm: 'recovered-from-activity',
        source: 'server',
        daysLeft: 0,
        remaining: { a: 0, b: 0 },
        bounds: { a: [0, 0], b: [0, 0] },
        monthBudget: { a: 0, b: 0 },
      },
      createdAt,
      updatedAt: createdAt,
    })
    knownDates.add(date)
  }

  const parseMultiplierIncrease = (text?: string): number | null => {
    const match = text?.match(/\(tăng\s+([\d.,]+)\s*đ\)/i)
    if (!match) return null
    const value = Number(match[1].replace(/\D/g, ''))
    return Number.isFinite(value) && value > 0 ? value : null
  }

  let fortuneChanged = false
  const fortuneCards: FortuneCard[] = (state.fortuneCards ?? []).map((card) => {
    if (
      !card.used ||
      card.effect !== 'multiplier' ||
      card.contributionBonus !== undefined ||
      (card.appliedBonus ?? 0) !== 0 ||
      !card.usedAt
    ) {
      return card
    }

    const usedDate = card.usedDate || todayIn(state.journey?.timezone, new Date(card.usedAt))
    const matchedActivity = (state.activity ?? []).find(
      (a) => a.at === card.usedAt || (closeTo(a.at, card.usedAt!) && a.title.includes(card.name)),
    )
    let recoveredBonus = parseMultiplierIncrease(matchedActivity?.description)

    if (recoveredBonus === null) {
      const matchedNotification = (state.notifications ?? []).find(
        (n) => n.at === card.usedAt || (closeTo(n.at, card.usedAt!) && n.title.includes(card.name)),
      )
      recoveredBonus = parseMultiplierIncrease(matchedNotification?.message)
    }

    if (recoveredBonus === null && card.multiplier && card.multiplier > 1) {
      const target: MemberId = card.usedOn || card.member
      const reveal = reveals.find((r) => r.date === usedDate && r.amounts[target] > 0)
      const hasChanceOnDay = (state.chanceEvents ?? []).some((e) => e.date === usedDate)
      const otherUsedMultiplierSameDay = (state.fortuneCards ?? []).some(
        (other) =>
          other.id !== card.id &&
          other.used &&
          other.effect === 'multiplier' &&
          (other.usedOn || other.member) === target &&
          (other.usedDate || (other.usedAt ? todayIn(state.journey?.timezone, new Date(other.usedAt)) : '')) === usedDate,
      )
      if (reveal && !hasChanceOnDay && !otherUsedMultiplierSameDay) {
        const estimatedBase = Math.round(reveal.amounts[target] / card.multiplier)
        const inferred = reveal.amounts[target] - estimatedBase
        if (inferred > 0) recoveredBonus = inferred
      }
    }

    if (recoveredBonus !== null && recoveredBonus > 0) {
      fortuneChanged = true
      return { ...card, usedDate, contributionBonus: recoveredBonus }
    }
    return card
  })

  const revealsChanged = reveals.length !== (state.reveals ?? []).length
  if (!revealsChanged && !fortuneChanged) return state
  return {
    ...state,
    ...(revealsChanged ? { reveals } : {}),
    ...(fortuneChanged ? { fortuneCards } : {}),
  }
}
