import type { Activity, AppNotification, AppState, ChanceEvent, ChatMessage, Contribution, FortuneCard, Reveal } from './types'

/**
 * Merges two AppState snapshots (local & remote) without losing either partner's actions:
 * - Reveals: union by `date` (earliest `createdAt` wins so both partners always see the exact same daily reveal!).
 * - Contributions: union by `id` (or by `revealId + member` for daily reveal contributions);
 *   status transitions are monotonic: `voided` > `confirmed` > `pending`.
 * - Activity & Notifications: union by `id`, sorted newest first.
 * - Challenges & Milestones: union of completed / active statuses.
 */
export function mergeStates(local: AppState, remote: AppState): AppState {
  const localResetAt = local.dataResetAt || ''
  const remoteResetAt = remote.dataResetAt || ''
  const resetAt = localResetAt >= remoteResetAt ? localResetAt : remoteResetAt
  const clearBeforeReset = (source: AppState): AppState => {
    if (!resetAt) return source
    return {
      ...source,
      reveals: source.reveals.filter((item) => item.createdAt >= resetAt),
      contributions: source.contributions.filter((item) => item.createdAt >= resetAt),
      activity: source.activity.filter((item) => item.at >= resetAt),
      notifications: source.notifications.filter((item) => item.at >= resetAt),
      challengeStatus: source.activity.some((item) => item.type === 'challenge' && item.at >= resetAt) ? source.challengeStatus : {},
      completedAt: Object.fromEntries(Object.entries(source.completedAt).filter(([, at]) => at >= resetAt)),
      customChallenges: (source.customChallenges || []).filter((item) => Boolean(item.createdAt && item.createdAt >= resetAt)),
      milestonesReached: source.activity.some((item) => item.type === 'milestone' && item.at >= resetAt) ? source.milestonesReached : [],
      messages: (source.messages || []).filter((item) => item.at >= resetAt),
      chanceEvents: (source.chanceEvents || []).filter((item) => item.createdAt >= resetAt),
      fortuneCards: (source.fortuneCards || []).filter((item) => item.acquiredAt >= resetAt),
    }
  }
  // A reset is a synchronization boundary. Data from snapshots predating the reset
  // must never participate in the usual union merge.
  local = clearBeforeReset(local)
  remote = clearBeforeReset(remote)
  // Determine which side has the most recent journey/settings update so name/role edits are never overwritten by stale remote state
  const localSettingsAt = local.activity?.find((a) => a.type === 'settings')?.at ?? ''
  const remoteSettingsAt = remote.activity?.find((a) => a.type === 'settings')?.at ?? ''
  const preferLocalJourney = localSettingsAt >= remoteSettingsAt

  const baseJourney =
    remote.journey?.setupDone && !local.journey?.setupDone
      ? remote.journey
      : local.journey?.setupDone && !remote.journey?.setupDone
        ? local.journey
        : preferLocalJourney
          ? local.journey || remote.journey
          : remote.journey || local.journey

  const pickNewestSub = (id: 'a' | 'b') => {
    const lSub = local.journey?.members?.[id]?.pushSubscription
    const rSub = remote.journey?.members?.[id]?.pushSubscription
    if (lSub && rSub) return lSub.updatedAt >= rSub.updatedAt ? lSub : rSub
    return lSub || rSub
  }

  let subA = pickNewestSub('a')
  let subB = pickNewestSub('b')
  // A single physical device endpoint can only belong to ONE member (either Male or Female), never both!
  // If both 'a' and 'b' somehow recorded the same endpoint (e.g. testing role switch on 1 phone), keep only the newer assignment.
  if (subA && subB && subA.endpoint === subB.endpoint) {
    if (subA.updatedAt >= subB.updatedAt) {
      subB = undefined
    } else {
      subA = undefined
    }
  }

  const journey = baseJourney
    ? {
        ...baseJourney,
        members: {
          a: {
            ...baseJourney.members.a,
            gender:
              (preferLocalJourney ? local.journey?.members?.a?.gender : remote.journey?.members?.a?.gender) ||
              local.journey?.members?.a?.gender ||
              remote.journey?.members?.a?.gender ||
              baseJourney.members.a.gender,
            pushSubscription: subA,
          },
          b: {
            ...baseJourney.members.b,
            gender:
              (preferLocalJourney ? local.journey?.members?.b?.gender : remote.journey?.members?.b?.gender) ||
              local.journey?.members?.b?.gender ||
              remote.journey?.members?.b?.gender ||
              baseJourney.members.b.gender,
            pushSubscription: subB,
          },
        },
      }
    : null

  // 1. Merge daily reveals by date. The first roll remains canonical, but edits
  // to that same reveal (e.g. Chance transfers) use the latest updatedAt.
  const revealByDate = new Map<string, Reveal>()
  for (const r of [...remote.reveals, ...local.reveals]) {
    const prev = revealByDate.get(r.date)
    const sameRoll = prev?.id === r.id
    const replaceSameRoll = sameRoll && (r.updatedAt || r.createdAt) >= (prev?.updatedAt || prev?.createdAt || '')
    if (!prev || r.createdAt < prev.createdAt || (r.createdAt === prev.createdAt && (sameRoll ? replaceSameRoll : true))) {
      revealByDate.set(r.date, r)
    }
  }
  const reveals = [...revealByDate.values()].sort((a, b) => a.date.localeCompare(b.date))
  const canonicalRevealIdByDate = new Map(reveals.map((r) => [r.date, r.id]))

  // 2. Merge contributions (with 2-person mutual confirmation union!)
  const rank: Record<Contribution['status'], number> = { pending: 0, confirmed: 1, voided: 2 }
  const contribMap = new Map<string, Contribution>()

  for (const raw of [...remote.contributions, ...local.contributions]) {
    // Normalize daily reveal contributions to the canonical reveal ID for that date
    const canonRevealId = raw.revealId ? (canonicalRevealIdByDate.get(raw.date) ?? raw.revealId) : null
    const canonicalReveal = canonRevealId ? revealByDate.get(raw.date) : null
    const c: Contribution = canonicalReveal
      ? {
          ...raw,
          id: `ct_${canonicalReveal.id}_${raw.member}`,
          revealId: canonicalReveal.id,
          amount: canonicalReveal.amounts[raw.member],
        }
      : raw

    const key = c.revealId ? `rev:${c.date}:${c.member}` : `id:${c.id}`
    const prev = contribMap.get(key)
    if (!prev) {
      contribMap.set(key, c)
    } else {
      const resetAt = [prev.confirmationResetAt, c.confirmationResetAt].filter(Boolean).sort().at(-1) ?? undefined
      const sameEpoch = (item: Contribution) => !resetAt || item.confirmationResetAt === resetAt
      const unionConfirmedBy = Array.from(
        new Set([
          ...(sameEpoch(prev) ? (prev.confirmedBy ?? (prev.status === 'confirmed' ? (['a', 'b'] as const) : [])) : []),
          ...(sameEpoch(c) ? (c.confirmedBy ?? (c.status === 'confirmed' ? (['a', 'b'] as const) : [])) : []),
        ]),
      )
      const bothConfirmed = unionConfirmedBy.includes('a') && unionConfirmedBy.includes('b')
      let winnerStatus = resetAt
        ? (sameEpoch(c) ? c.status : prev.status)
        : rank[c.status] >= rank[prev.status] ? c.status : prev.status
      if (winnerStatus !== 'voided' && bothConfirmed) {
        winnerStatus = 'confirmed'
      }
      const confirmedAt = sameEpoch(c) ? c.confirmedAt : sameEpoch(prev) ? prev.confirmedAt : null
      contribMap.set(key, {
        ...prev,
        ...c,
        status: winnerStatus,
        confirmedBy: unionConfirmedBy,
        confirmationResetAt: resetAt,
        confirmedAt: confirmedAt || (winnerStatus === 'confirmed' ? new Date().toISOString() : null),
        notes: c.notes || prev.notes,
      })
    }
  }
  const contributions = [...contribMap.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))

  // 3. Merge activity log (deduplicate by id and by daily reveal date)
  const actMap = new Map<string, Activity>()
  for (const a of [...remote.activity, ...local.activity]) {
    const key = a.type === 'reveal' ? `reveal:${a.at.slice(0, 10)}` : a.id
    if (!actMap.has(key)) actMap.set(key, a)
  }
  const activity = [...actMap.values()].sort((a, b) => b.at.localeCompare(a.at))

  // 4. Merge notifications
  const ntfMap = new Map<string, AppNotification>()
  for (const n of [...remote.notifications, ...local.notifications]) {
    const prev = ntfMap.get(n.id)
    ntfMap.set(n.id, prev ? { ...n, read: prev.read || n.read } : n)
  }
  const notifications = [...ntfMap.values()].sort((a, b) => b.at.localeCompare(a.at))

  // 5. Merge challenges & milestones
  const challengeStatus: AppState['challengeStatus'] = { ...remote.challengeStatus, ...local.challengeStatus }
  for (const k of Object.keys(challengeStatus)) {
    if (remote.challengeStatus[k] === 'completed' || local.challengeStatus[k] === 'completed') {
      challengeStatus[k] = 'completed'
    }
  }
  const completedAt = { ...remote.completedAt, ...local.completedAt }
  const customMap = new Map([...remote.customChallenges, ...local.customChallenges].map((c) => [c.id, c]))
  const milestonesReached = [...new Set([...remote.milestonesReached, ...local.milestonesReached])].sort((a, b) => a - b)

  // 6. Merge couple chat messages (union by id, union of readBy, sorted oldest -> newest, keep last 80)
  const msgMap = new Map<string, ChatMessage>()
  for (const m of [...(remote.messages ?? []), ...(local.messages ?? [])]) {
    const prev = msgMap.get(m.id)
    if (!prev) {
      msgMap.set(m.id, m)
    } else {
      const unionReadBy = Array.from(new Set([...(prev.readBy ?? [prev.sender]), ...(m.readBy ?? [m.sender])]))
      msgMap.set(m.id, { ...prev, ...m, readBy: unionReadBy })
    }
  }
  const messages = [...msgMap.values()].sort((a, b) => a.at.localeCompare(b.at)).slice(-80)

  // 7. Merge chance events (union by id, newest first, keep last 60)
  const chanceMap = new Map<string, ChanceEvent>()
  for (const c of [...(remote.chanceEvents ?? []), ...(local.chanceEvents ?? [])]) {
    if (!chanceMap.has(c.id)) {
      chanceMap.set(c.id, c)
    }
  }
  const chanceEvents = [...chanceMap.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 60)

  // 8. Merge fortune cards (union by id; used card state overrides unused)
  const fortuneMap = new Map<string, FortuneCard>()
  for (const f of [...(remote.fortuneCards ?? []), ...(local.fortuneCards ?? [])]) {
    const prev = fortuneMap.get(f.id)
    if (!prev) {
      fortuneMap.set(f.id, f)
    } else {
      const winner = f.used ? f : prev.used ? prev : f
      fortuneMap.set(f.id, {
        ...winner,
        usedDate: winner.usedDate ?? prev.usedDate ?? f.usedDate,
        contributionBonus: winner.contributionBonus ?? prev.contributionBonus ?? f.contributionBonus,
        swapDelta: winner.swapDelta ?? prev.swapDelta ?? f.swapDelta,
      })
    }
  }
  const fortuneCards = [...fortuneMap.values()].sort((a, b) => b.acquiredAt.localeCompare(a.acquiredAt)).slice(0, 80)

  return {
    version: 1,
    dataResetAt: resetAt || undefined,
    journey,
    draft: local.draft ?? remote.draft,
    reveals,
    contributions,
    activity,
    notifications,
    challengeStatus,
    completedAt,
    customChallenges: [...customMap.values()],
    milestonesReached,
    messages,
    chanceEvents,
    fortuneCards,
    settings: local.settings,
    invite: remote.invite ?? local.invite,
  }
}
