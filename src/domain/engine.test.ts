import { describe, expect, it, vi } from 'vitest'
import { confirmContribution, createInitialState, revealToday, saveJourney, addContribution, resetTodayReveal, drawChance, drawFortune, pickFortuneCardTemplate, useFortuneCard } from './actions'
import { generateDailyAmounts, monthRevealed, monthlyBudget, plannedShares, previewPlan, seededRand } from './engine'
import { defaultJourney, buildDemoState } from './seed'
import { confirmedTotals, currentStreak, progressPct, getMonthlyAdjustments } from './stats'
import { addDays } from './format'
import { recoverMissingReveals } from './recoverReveals'

const J = () => ({ ...defaultJourney('2026-03-01'), setupDone: true })

describe('plan', () => {
  it('splits proportional to income', () => {
    const s = plannedShares(J())
    expect(s.a).toBeCloseTo(0.6667, 3)
    expect(s.b).toBeCloseTo(0.3333, 3)
  })
  it('equal and custom modes', () => {
    expect(plannedShares({ ...J(), fairness: 'equal' }).a).toBe(0.5)
    expect(plannedShares({ ...J(), fairness: 'custom', customPctA: 30 }).b).toBeCloseTo(0.7)
  })
  it('budget priority: override > pct > goal/months', () => {
    expect(monthlyBudget(J())).toBe(Math.round(100_000_000 / 12))
    expect(monthlyBudget({ ...J(), savingsPct: 10 })).toBe(3_000_000)
    expect(monthlyBudget({ ...J(), savingsPct: 10, monthlyBudgetOverride: 5_000_000 })).toBe(5_000_000)
  })
  it('flags insufficient budgets', () => {
    expect(previewPlan({ ...J(), monthlyBudgetOverride: 1_000_000 }).feasibility).toBe('short')
  })
})

describe('daily engine', () => {
  it('never exceeds monthly budget, never negative, even over many seeds', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const j = { ...J(), monthlyBudgetOverride: 3_000_000 }
      const rand = seededRand(seed)
      let s = saveJourney(createInitialState(), j)
      const used = { a: 0, b: 0 }
      for (let d = 0; d < 31; d++) {
        const date = addDays('2026-03-01', d)
        const r = generateDailyAmounts({ journey: s.journey!, date, reveals: s.reveals, contributions: s.contributions, rand })
        expect(r.amounts.a).toBeGreaterThanOrEqual(0)
        expect(r.amounts.b).toBeGreaterThanOrEqual(0)
        s = revealToday(s, date, 'a', rand).state
      }
      for (const r of s.reveals) { used.a += r.amounts.a; used.b += r.amounts.b }
      const budget = plannedShares(j)
      expect(used.a).toBeLessThanOrEqual(Math.round(3_000_000 * budget.a) + 1)
      expect(used.b).toBeLessThanOrEqual(Math.round(3_000_000 * budget.b) + 1)
      // the budget is used up by month end (future days stay feasible)
      expect(used.a + used.b).toBeGreaterThanOrEqual(3_000_000 - 2000)
    }
  })
  it('never pushes total beyond the goal', () => {
    const j = { ...J(), goal: 50_000, months: 1, dailyMin: 0 }
    const rand = seededRand(7)
    let s = saveJourney(createInitialState(), j)
    for (let d = 0; d < 30; d++) { try { s = revealToday(s, addDays('2026-03-01', d), 'a', rand).state } catch { break } }
    expect(s.contributions.reduce((t, c) => t + c.amount, 0)).toBeLessThanOrEqual(50_000)
  })
})

describe('idempotency and confirmation', () => {
  it('returns the same reveal for the same date without creating duplicates', () => {
    let s = saveJourney(createInitialState(), J())
    const r1 = revealToday(s, '2026-03-02', 'a', seededRand(1))
    s = r1.state
    const r2 = revealToday(s, '2026-03-02', 'b', seededRand(99))
    expect(r2.created).toBe(false)
    expect(r2.reveal.amounts).toEqual(r1.reveal.amounts)
    expect(r2.state.reveals).toHaveLength(1)
    expect(r2.state.contributions).toHaveLength(2)
  })
  it('counts only confirmed money when confirmation is required', () => {
    let s = saveJourney(createInitialState(), J())
    s = revealToday(s, '2026-03-02', 'a', seededRand(1)).state
    expect(confirmedTotals(s.contributions).total).toBe(0)
    const a = s.contributions.find((c) => c.member === 'a')!
    s = confirmContribution(s, a.id)
    expect(confirmedTotals(s.contributions).total).toBe(a.amount)
    expect(confirmContribution(s, a.id)).toBe(s) // idempotent
  })
  it('manual top-up validates the amount', () => {
    const s = saveJourney(createInitialState(), J())
    expect(() => addContribution(s, 'a', -5, '', '2026-03-02')).toThrow()
  })
  it('disallows resetting today reveal once at least one person has confirmed', () => {
    let s = saveJourney(createInitialState(), J())
    s = revealToday(s, '2026-03-02', 'a', seededRand(1)).state
    const a = s.contributions.find((c) => c.member === 'a')!
    s = confirmContribution(s, a.id)
    expect(() => resetTodayReveal(s, '2026-03-02')).toThrow(/ALREADY_CONFIRMED|xác nhận/)
  })
  it('recovers a missing reveal from its linked contributions and keeps the daily roll idempotent', () => {
    const date = '2026-03-02'
    let s = saveJourney(createInitialState(), J())
    s = revealToday(s, date, 'a', seededRand(1), '2026-03-02T03:00:00.000Z').state
    const originalAmounts = { a: 142_600, b: 2_400 }
    s.contributions.forEach((item) => { item.amount = originalAmounts[item.member] })
    s.reveals = []

    const recovered = recoverMissingReveals(s)
    expect(recovered.reveals).toHaveLength(1)
    expect(recovered.reveals[0].amounts).toEqual(originalAmounts)
    const retry = revealToday(recovered, date, 'b', seededRand(99))
    expect(retry.created).toBe(false)
    expect(retry.reveal.amounts).toEqual(originalAmounts)
  })
  it('recovers a roll from the activity entry and local timezone date when contributions are absent', () => {
    const s = saveJourney(createInitialState(), J())
    s.journey!.timezone = 'Asia/Ho_Chi_Minh'
    s.journey!.members.a.name = 'Phú'
    s.journey!.members.b.name = 'Bé heo'
    s.activity = [{
      id: 'act_4no243q3rmqp',
      at: '2026-12-01T00:33:41.857Z',
      type: 'reveal',
      member: 'a',
      amount: 145_000,
      title: '🐷 Kết quả tiết kiệm hôm nay',
      description: 'Phú: +44.000đ · Bé heo: +101.000đ',
      status: 'done',
    }]

    const recovered = recoverMissingReveals(s)
    expect(recovered.reveals).toHaveLength(1)
    expect(recovered.reveals[0].date).toBe('2026-12-01')
    expect(recovered.reveals[0].amounts).toEqual({ a: 44_000, b: 101_000 })
    expect(revealToday(recovered, '2026-12-01', 'b', seededRand(99)).created).toBe(false)
  })
  it('does not restore a daily reveal after that date was intentionally reset', () => {
    const date = '2026-03-02'
    let s = saveJourney(createInitialState(), J())
    s = revealToday(s, date, 'a', seededRand(1), '2026-03-02T03:00:00.000Z').state
    s = resetTodayReveal(s, date, '2026-03-02T04:00:00.000Z')
    s.reveals = []

    const recovered = recoverMissingReveals(s)
    expect(recovered.reveals).toHaveLength(0)
    expect(revealToday(recovered, date, 'b', seededRand(2)).created).toBe(true)
  })
  it('requires both members (2/2 mutual confirmation) before approving money into fund when byMember is specified', () => {
    let s = saveJourney(createInitialState(), J())
    s = revealToday(s, '2026-03-02', 'a', seededRand(1)).state
    const a = s.contributions.find((c) => c.member === 'a')!
    // Member A reports depositing -> 1/2 confirmed, still pending!
    s = confirmContribution(s, a.id, '2026-03-02T10:00:00Z', 'a')
    expect(s.contributions.find((c) => c.id === a.id)!.status).toBe('pending')
    expect(s.contributions.find((c) => c.id === a.id)!.confirmedBy).toEqual(['a'])
    expect(confirmedTotals(s.contributions).total).toBe(0)
    // Member A clicking again is idempotent (cannot self-approve 2/2)
    s = confirmContribution(s, a.id, '2026-03-02T10:01:00Z', 'a')
    expect(s.contributions.find((c) => c.id === a.id)!.status).toBe('pending')
    // Member B cross-confirms -> 2/2 confirmed, now officially approved!
    s = confirmContribution(s, a.id, '2026-03-02T10:05:00Z', 'b')
    expect(s.contributions.find((c) => c.id === a.id)!.status).toBe('confirmed')
    expect(confirmedTotals(s.contributions).total).toBe(a.amount)
  })
})

describe('demo + stats', () => {
  it('seed builds history with progress and streak', async () => {
    const s = buildDemoState('2026-03-20', 14)
    expect(progressPct(s.journey!, s.contributions)).toBeGreaterThan(0)
    expect(s.reveals.length).toBe(12)
    expect(currentStreak(s.contributions, '2026-03-20')).toBeGreaterThanOrEqual(1)
  })
})

describe('chance & fortune system', () => {
  it('enforces 1 chance per couple per day while awaiting 2/2 confirmation, symmetrical impact, and single-use fortune cards', () => {
    let s = saveJourney(createInitialState(), J())

    // Blocked before today's daily reveal exists
    expect(() => drawChance(s, 'a', '2026-03-01')).toThrow(/chờ xác nhận 2\/2/)

    // Reveal today's contributions so both are pending 2/2 confirmation
    s = revealToday(s, '2026-03-01', 'a', seededRand(1)).state

    // 1st draw on 2026-03-01 by member 'a' succeeds
    const res1 = drawChance(s, 'a', '2026-03-01')
    s = res1.nextState
    const openerDelta = res1.event.transfer === 'opener_to_partner' ? -res1.event.amount : res1.event.amount
    expect(res1.event.amount).toBeGreaterThan(0)
    expect(res1.event.amount).toBeLessThanOrEqual(100000)
    expect(res1.event.partner).toBe('b')
    expect(s.contributions.every((c) => c.amount >= 0)).toBe(true)

    // 2nd draw by member 'a' on same day throws DAILY_DRAW_REACHED
    expect(() => drawChance(s, 'a', '2026-03-01')).toThrow(/Hôm nay bạn đã mở/)

    // Member 'b' trying to draw Chance on same day is blocked (only 1 person in couple per day), but does NOT lose quota!
    expect(() => drawChance(s, 'b', '2026-03-01')).toThrow(/đã mở Thẻ Cơ Hội/)

    // Symmetrical monthly adjustments match transfer direction and sum to zero
    const adj = getMonthlyAdjustments(s, '2026-03')
    expect(adj.a.chanceNet).toBe(openerDelta)
    expect(adj.b.chanceNet).toBe(-openerDelta)
    expect(adj.a.chanceNet + adj.b.chanceNet).toBe(0)

    // Member 'b' CAN still draw Fortune on 2026-03-01
    const resB = drawFortune(s, 'b', '2026-03-01')
    s = resB.nextState
    expect(resB.card.used).toBe(false)
    expect(resB.card.effect).not.toBe('penalty_shield') // Shield removed!

    // Member 'b' uses fortune card
    s = useFortuneCard(s, resB.card.id, 'b', 'a', '2026-03-01')
    expect(s.fortuneCards?.find((c) => c.id === resB.card.id)?.used).toBe(true)
    // Cannot reuse already used card
    expect(() => useFortuneCard(s, resB.card.id, 'b', 'a', '2026-03-01')).toThrow(/sử dụng/)

    // Once at least one daily contribution is confirmed 2/2, fortune cards cannot be used today
    const contribA = s.contributions.find((c) => c.date === '2026-03-01' && c.member === 'a')!
    s = confirmContribution(s, contribA.id)
    const resA = drawFortune(s, 'a', '2026-03-01')
    s = resA.nextState
    expect(() => useFortuneCard(s, resA.card.id, 'a', 'b', '2026-03-01')).toThrow(/chờ xác nhận 2\/2/)
  })

  it('treats multiplier cards as 1 of 3 fortune slots with weighted multiplier rates', () => {
    const seq = (values: number[]) => {
      let i = 0
      return () => values[i++] ?? 0
    }

    expect(pickFortuneCardTemplate(seq([0.0, 0.1])).multiplier).toBe(1.25)
    expect(pickFortuneCardTemplate(seq([0.1, 0.5])).multiplier).toBe(1.5)
    expect(pickFortuneCardTemplate(seq([0.2, 0.8])).multiplier).toBe(1.8)
    expect(pickFortuneCardTemplate(seq([0.3, 0.95])).multiplier).toBe(2.0)
    expect(pickFortuneCardTemplate(seq([0.5])).effect).toBe('swap')
    expect(pickFortuneCardTemplate(seq([0.8])).effect).toBe('sweet_reward')

    const rand = seededRand(42)
    const slotCounts = { multiplier: 0, swap: 0, sweet_reward: 0 }
    const multCounts = { '1.25': 0, '1.5': 0, '1.8': 0, '2': 0 }
    const draws = 3000
    for (let i = 0; i < draws; i++) {
      const card = pickFortuneCardTemplate(rand)
      slotCounts[card.effect]++
      if (card.effect === 'multiplier' && card.multiplier) {
        multCounts[String(card.multiplier) as keyof typeof multCounts]++
      }
    }

    expect(slotCounts.multiplier / draws).toBeGreaterThan(0.28)
    expect(slotCounts.multiplier / draws).toBeLessThan(0.39)
    expect(slotCounts.swap / draws).toBeGreaterThan(0.28)
    expect(slotCounts.swap / draws).toBeLessThan(0.39)
    expect(slotCounts.sweet_reward / draws).toBeGreaterThan(0.28)
    expect(slotCounts.sweet_reward / draws).toBeLessThan(0.39)

    expect(multCounts['1.25']).toBeGreaterThan(multCounts['1.5'])
    expect(multCounts['1.5']).toBeGreaterThan(multCounts['1.8'])
    expect(multCounts['1.8']).toBeGreaterThan(multCounts['2'])

    const s = saveJourney(createInitialState(), J())
    const drawn = drawFortune(s, 'a', '2026-03-01', '2026-03-01T10:00:00Z', seq([0.1, 0.95]))
    expect(drawn.card.effect).toBe('multiplier')
    expect(drawn.card.multiplier).toBe(2.0)
  })

  it('keeps Chance and Fortune multiplier effects from being clawed back at month end', () => {
    const seq = (values: number[]) => {
      let i = 0
      return () => values[i++] ?? 0
    }

    const j = { ...J(), monthlyBudgetOverride: 3_000_000 }
    let s = saveJourney(createInitialState(), j)
    const rand = seededRand(7)
    let chanceAmount = 0
    let fortuneBonus = 0

    for (let d = 0; d < 31; d++) {
      const date = addDays('2026-03-01', d)
      s = revealToday(s, date, 'a', rand).state

      if (d === 9) {
        const rolls = [0.5, 0.1, 0]
        let idx = 0
        const spy = vi.spyOn(Math, 'random').mockImplementation(() => rolls[idx++] ?? 0)
        try {
          const chanceRes = drawChance(s, 'a', date)
          s = chanceRes.nextState
          chanceAmount = chanceRes.event.amount
        } finally {
          spy.mockRestore()
        }
      }

      if (d === 14) {
        const fortuneRes = drawFortune(s, 'a', date, `${date}T08:00:00Z`, seq([0.1, 0.95]))
        s = useFortuneCard(fortuneRes.nextState, fortuneRes.card.id, 'a', 'b', date)
        fortuneBonus = s.fortuneCards?.find((c) => c.id === fortuneRes.card.id)?.contributionBonus ?? 0
      }
    }

    expect(chanceAmount).toBeGreaterThan(0)
    expect(fortuneBonus).toBeGreaterThan(0)

    const totals = s.contributions.reduce(
      (acc, c) => {
        acc[c.member] += c.amount
        return acc
      },
      { a: 0, b: 0 },
    )

    expect(totals.a).toBe(2_000_000 - chanceAmount)
    expect(totals.b).toBe(1_000_000 + chanceAmount + fortuneBonus)

    const adj = getMonthlyAdjustments(s, '2026-03')
    expect(adj.b.fortuneBonus).toBe(0)
    expect(adj.b.fortuneIncrease).toBe(fortuneBonus)
    expect(adj.b.total).toBe(adj.b.chanceNet + fortuneBonus)
    expect(adj.a.fortuneIncrease).toBe(0)
  })

  it('recovers exact pre-card reveal amounts in monthRevealed regardless of card order', () => {
    const seq = (values: number[]) => {
      let i = 0
      return () => values[i++] ?? 0
    }
    const date = '2026-03-05'
    const nextDate = '2026-03-06'
    const j = { ...J(), monthlyBudgetOverride: 3_000_000 }

    // Order 1: Chance (A -> B) before Fortune (x1.5 on B)
    let s1 = revealToday(saveJourney(createInitialState(), j), date, 'a', seededRand(3)).state
    const base1 = { ...s1.reveals[0].amounts }
    const f1 = drawFortune(s1, 'a', date, `${date}T08:00:00Z`, seq([0.1, 0.5]))
    s1 = f1.nextState
    const rolls1 = [0.25, 0.1, 0]
    let i1 = 0
    const spy1 = vi.spyOn(Math, 'random').mockImplementation(() => rolls1[i1++] ?? 0)
    try {
      s1 = drawChance(s1, 'a', date).nextState
    } finally {
      spy1.mockRestore()
    }
    s1 = useFortuneCard(s1, f1.card.id, 'a', 'b', date)
    expect(monthRevealed(s1.reveals, nextDate, s1.chanceEvents, s1.fortuneCards)).toEqual(base1)

    // Order 2: Fortune (x1.5 on B) before Chance (B -> A)
    let s2 = revealToday(saveJourney(createInitialState(), j), date, 'a', seededRand(3)).state
    const base2 = { ...s2.reveals[0].amounts }
    const f2 = drawFortune(s2, 'a', date, `${date}T08:00:00Z`, seq([0.1, 0.5]))
    s2 = useFortuneCard(f2.nextState, f2.card.id, 'a', 'b', date)
    const rolls2 = [0.25, 0.9, 0]
    let i2 = 0
    const spy2 = vi.spyOn(Math, 'random').mockImplementation(() => rolls2[i2++] ?? 0)
    try {
      s2 = drawChance(s2, 'a', date).nextState
    } finally {
      spy2.mockRestore()
    }
    expect(monthRevealed(s2.reveals, nextDate, s2.chanceEvents, s2.fortuneCards)).toEqual(base2)
  })

  it('recovers contributionBonus and usedDate for pre-upgrade used multiplier cards', () => {
    const s = saveJourney(createInitialState(), { ...J(), timezone: 'Asia/Ho_Chi_Minh' })
    s.journey!.members.a.name = 'Phú'
    s.fortuneCards = [
      {
        id: 'ftn_lw5coeglyjtu',
        member: 'b',
        date: '2026-12-02',
        effect: 'multiplier',
        multiplier: 1.8,
        name: '🚀 Đòn Bẩy x1.8',
        description: 'Kích hoạt nhân 1.8 lần tiền đóng trong ngày của người yêu (hoặc bản thân)!',
        icon: '🚀',
        acquiredAt: '2026-12-02T00:54:44.706Z',
        used: true,
        usedAt: '2026-12-03T01:36:12.507Z',
        usedOn: 'a',
        appliedBonus: 0,
      },
    ]
    s.activity = [
      {
        id: 'act_legacy_fortune',
        at: '2026-12-03T01:36:12.507Z',
        type: 'system',
        title: 'Bé heo kích hoạt 🚀 Đòn Bẩy x1.8',
        description: 'Kích hoạt nhân 1.8 lần tiền đóng! Phú góp 79.200đ hôm nay (tăng 35.200đ). Khoản góp cần xác nhận lại 2/2.',
        status: 'done',
      },
    ]

    const recovered = recoverMissingReveals(s)
    expect(recovered.fortuneCards?.[0].usedDate).toBe('2026-12-03')
    expect(recovered.fortuneCards?.[0].contributionBonus).toBe(35200)

    const adj = getMonthlyAdjustments(recovered, '2026-12')
    expect(adj.a.fortuneIncrease).toBe(35200)
    expect(adj.a.fortuneBonus).toBe(0)

    // Fallback when activity & notifications were trimmed, using the day's reveal amount
    const noLogsState = saveJourney(createInitialState(), { ...J(), timezone: 'Asia/Ho_Chi_Minh' })
    noLogsState.fortuneCards = [{ ...s.fortuneCards[0] }]
    noLogsState.reveals = [
      {
        id: 'rv_dec03',
        date: '2026-12-03',
        initiatedBy: 'a',
        status: 'revealed',
        amounts: { a: 79200, b: 50000 },
        metadata: {
          algorithm: 'bounded-v1',
          source: 'local-demo',
          daysLeft: 29,
          remaining: { a: 1000000, b: 1000000 },
          bounds: { a: [0, 100000], b: [0, 100000] },
          monthBudget: { a: 2000000, b: 1000000 },
        },
        createdAt: '2026-12-03T00:30:00.000Z',
      },
    ]

    const fallbackRecovered = recoverMissingReveals(noLogsState)
    expect(fallbackRecovered.fortuneCards?.[0].usedDate).toBe('2026-12-03')
    expect(fallbackRecovered.fortuneCards?.[0].contributionBonus).toBe(35200)
  })

  it('swaps daily amounts cleanly between partners without clawback and rejects equal amounts', () => {
    const seq = (values: number[]) => {
      let i = 0
      return () => values[i++] ?? 0
    }

    const date = '2026-12-05'
    const nextDate = '2026-12-06'
    let s = revealToday(saveJourney(createInitialState(), { ...J(), monthlyBudgetOverride: 3_000_000 }), date, 'a', seededRand(3)).state
    const oldA = s.reveals[0].amounts.a
    const oldB = s.reveals[0].amounts.b
    expect(oldA).not.toBe(oldB)

    // Pre-mark 1/2 on one contribution to confirm swap resets both to 0/2 pending
    const contribA0 = s.contributions.find((c) => c.date === date && c.member === 'a')!
    s = confirmContribution(s, contribA0.id, `${date}T09:00:00Z`, 'a')

    const drawn = drawFortune(s, 'a', date, `${date}T09:05:00Z`, seq([0.5]))
    expect(drawn.card.effect).toBe('swap')
    s = drawn.nextState

    // Equal amounts cannot be swapped and do not consume the card
    const equalState = structuredClone(s)
    equalState.reveals[0].amounts = { a: 50000, b: 50000 }
    for (const c of equalState.contributions) c.amount = 50000
    expect(() => useFortuneCard(equalState, drawn.card.id, 'a', 'b', date)).toThrow(/bằng nhau/)
    expect(equalState.fortuneCards?.find((c) => c.id === drawn.card.id)?.used).toBe(false)

    // Real swap: A <-> B cleanly without zeroing either side or adding them together
    s = useFortuneCard(s, drawn.card.id, 'a', 'b', date, `${date}T09:10:00Z`)
    const afterA = s.contributions.find((c) => c.date === date && c.member === 'a')!
    const afterB = s.contributions.find((c) => c.date === date && c.member === 'b')!
    expect(afterA.amount).toBe(oldB)
    expect(afterB.amount).toBe(oldA)
    expect(afterA.amount + afterB.amount).toBe(oldA + oldB)
    expect(s.reveals[0].amounts).toEqual({ a: oldB, b: oldA })
    expect(afterA.status).toBe('pending')
    expect(afterB.status).toBe('pending')
    expect(afterA.confirmedBy).toEqual([])
    expect(afterB.confirmedBy).toEqual([])

    const usedCard = s.fortuneCards?.find((c) => c.id === drawn.card.id)
    expect(usedCard?.used).toBe(true)
    expect(usedCard?.swapDelta).toEqual({ a: oldB - oldA, b: oldA - oldB })

    // monthRevealed recovers exact pre-swap base amounts
    expect(monthRevealed(s.reveals, nextDate, s.chanceEvents, s.fortuneCards)).toEqual({ a: oldA, b: oldB })

    // Stats report signed fortuneIncrease while keeping legacy fortuneBonus at 0
    const adj = getMonthlyAdjustments(s, '2026-12')
    expect(adj.a.fortuneBonus).toBe(0)
    expect(adj.b.fortuneBonus).toBe(0)
    expect(adj.a.fortuneIncrease).toBe(oldB - oldA)
    expect(adj.b.fortuneIncrease).toBe(oldA - oldB)
    expect(adj.a.fortuneIncrease + adj.b.fortuneIncrease).toBe(0)
  })
})

