import { allChallenges } from './challenges'
import { committedTotal, generateDailyAmounts, plannedShares } from './engine'
import { addMonths, fmtDate, todayIn, uid, vnd } from './format'
import { MILESTONES, progressPct, confirmedTotals } from './stats'
import { recoverMissingReveals } from './recoverReveals'
import {
  DomainError,
  type Activity,
  type AppNotification,
  type AppSettings,
  type AppState,
  type ChanceEvent,
  type Contribution,
  type FortuneCard,
  type FortuneEffect,
  type Journey,
  type MemberId,
  type NotificationType,
  type Reveal,
} from './types'

export const DEFAULT_SETTINGS: AppSettings = {
  sound: false,
  haptics: true,
  animations: 'auto',
  theme: 'light',
  notifyReveal: true,
  notifyPartner: true,
  notifyRecap: true,
}

export function createInitialState(): AppState {
  return {
    version: 1,
    journey: null,
    draft: null,
    reveals: [],
    contributions: [],
    activity: [],
    notifications: [],
    challengeStatus: {},
    completedAt: {},
    customChallenges: [],
    milestonesReached: [],
    messages: [],
    settings: { ...DEFAULT_SETTINGS },
    invite: null,
  }
}

const clone = <T,>(v: T): T => structuredClone(v)

function pushActivity(s: AppState, a: Omit<Activity, 'id'>) {
  s.activity.unshift({ id: uid('act'), ...a })
}

function pushNotification(
  s: AppState,
  type: NotificationType,
  title: string,
  message: string,
  at: string,
  actor?: MemberId,
  target: MemberId | 'all' = actor ? (actor === 'a' ? 'b' : 'a') : 'all',
) {
  const n: AppNotification = {
    id: uid('ntf'),
    at,
    type,
    title,
    message,
    read: false,
    ...(actor ? { actor } : {}),
    target,
  }
  s.notifications.unshift(n)
}

export function requireJourney(s: AppState): Journey {
  if (!s.journey || !s.journey.setupDone) throw new DomainError('NO_JOURNEY', 'Chưa có hành trình tiết kiệm.')
  return s.journey
}

export function isGoalReached(s: AppState): boolean {
  return !!s.journey && committedTotal(s.contributions) >= s.journey.goal
}

export function endDateOf(startDate: string, months: number) {
  return addMonths(startDate, months)
}

/** After any confirmation: milestones, challenges and goal state. */
function afterConfirmation(s: AppState, at: string) {
  const j = s.journey
  if (!j) return
  const p = progressPct(j, s.contributions)
  for (const m of MILESTONES) {
    if (p >= m && !s.milestonesReached.includes(m)) {
      s.milestonesReached.push(m)
      pushActivity(s, { at, type: 'milestone', title: m === 100 ? 'Đã đạt mục tiêu' : `Đạt mốc ${m}%`, description: `Đã tích lũy ${vnd(confirmedTotals(s.contributions).total)}.`, status: 'done' })
      pushNotification(s, m === 100 ? 'goal' : 'milestone', m === 100 ? 'Hoàn thành mục tiêu' : `Đạt mốc ${m}%`, `Tổng tiết kiệm đạt ${m}% mục tiêu`, at)
    }
  }
  const today = todayIn(j.timezone, new Date(at))
  for (const def of allChallenges(s)) {
    if (s.challengeStatus[def.id] === 'active' && def.value(s, today) >= def.target) completeChallenge(s, def.id, def.title, def.reward.label, at)
  }
}

function completeChallenge(s: AppState, id: string, title: string, reward: string, at: string) {
  s.challengeStatus[id] = 'completed'
  s.completedAt[id] = at
  pushActivity(s, { at, type: 'challenge', title: `🏅 Hoàn thành: ${title}`, description: `Phần thưởng: ${reward}`, status: 'done' })
  pushNotification(s, 'challenge', 'Hoàn thành thử thách!', `${title} – nhận ${reward}`, at)
}

export function saveJourney(state: AppState, journey: Journey, now = new Date().toISOString()): AppState {
  const s = clone(state)
  const first = !s.journey || !s.journey.setupDone
  s.journey = { ...journey, endDate: endDateOf(journey.startDate, journey.months) }
  s.draft = null
  if (first && s.journey.setupDone) {
    pushActivity(s, { at: now, type: 'system', title: `🌱 Bắt đầu hành trình “${journey.name}”`, status: 'done' })
    s.invite = s.invite ?? { code: Math.random().toString(36).slice(2, 8).toUpperCase(), expiresAt: new Date(Date.parse(now) + 7 * 864e5).toISOString() }
    pushNotification(s, 'invite', 'Mời người ấy tham gia', 'Chia sẻ mã mời trong tab “Của chúng mình” để chơi trên hai thiết bị.', now)
  }
  return s
}

export interface UpdateOptions { reason?: string }

/** Updates shared rules and records an audit entry (old → new). Confirmed transactions are never modified. */
export function updateJourney(state: AppState, patch: Partial<Journey>, now = new Date().toISOString()): AppState {
  const s = clone(state)
  const j = requireJourney(s)
  const old: Record<string, unknown> = {}
  const next: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(patch)) {
    const ov = (j as unknown as Record<string, unknown>)[k]
    if (JSON.stringify(ov) !== JSON.stringify(v)) { old[k] = ov; next[k] = v }
  }
  if (!Object.keys(next).length) return state
  s.journey = { ...j, ...patch }
  s.journey.endDate = endDateOf(s.journey.startDate, s.journey.months)
  const changedKeys = Object.keys(next)
  const isSilentMemberSync =
    changedKeys.length === 1 &&
    changedKeys[0] === 'members' &&
    j.members.a.name === s.journey.members.a.name &&
    j.members.b.name === s.journey.members.b.name &&
    j.members.a.income === s.journey.members.a.income &&
    j.members.b.income === s.journey.members.b.income &&
    j.members.a.gender === s.journey.members.a.gender &&
    j.members.b.gender === s.journey.members.b.gender
  if (!isSilentMemberSync) {
    pushActivity(s, { at: now, type: 'settings', title: '⚙️ Đã cập nhật quy tắc chung', description: `Thay đổi: ${changedKeys.join(', ')}. Các giao dịch đã xác nhận được giữ nguyên.`, status: 'done', audit: { old, next } })
    if (!('pig' in next && changedKeys.length === 1)) {
      pushNotification(s, 'recap', '⚙️ Quy tắc chung vừa được cập nhật', `Mục thay đổi: ${changedKeys.join(', ')}`, now)
    }
  }
  return s
}

export interface RevealOutcome { state: AppState; reveal: Reveal; created: boolean }

/**
 * Idempotent: at most one reveal per journey per date. If it already exists it is returned unchanged.
 * (Server implementation: SQL function `reveal_today` with a unique (journey_id, reveal_date) constraint.)
 */
export function revealToday(state: AppState, date: string, by: MemberId, rand: () => number, now = new Date().toISOString()): RevealOutcome {
  const recoveredState = recoverMissingReveals(state)
  const j = requireJourney(recoveredState)
  const existing = recoveredState.reveals.find((r) => r.date === date)
  if (existing) return { state: recoveredState, reveal: existing, created: false }
  if (!j.revealEnabled) throw new DomainError('REVEAL_DISABLED', 'Tính năng mở số tiền hàng ngày đang tắt.')
  if (isGoalReached(recoveredState)) throw new DomainError('GOAL_REACHED', 'Mục tiêu đã hoàn thành, không cần mở thêm nữa.')

  const s = clone(recoveredState)
  const { amounts, metadata } = generateDailyAmounts({
    journey: j,
    date,
    reveals: s.reveals,
    contributions: s.contributions,
    chanceEvents: s.chanceEvents,
    fortuneCards: s.fortuneCards,
    rand,
  })
  const reveal: Reveal = { id: uid('rv'), date, initiatedBy: by, status: 'revealed', amounts, metadata, createdAt: now }
  s.reveals.push(reveal)
  const names = j.members
  pushActivity(s, { at: now, type: 'reveal', member: by, amount: amounts.a + amounts.b, title: '🐷 Kết quả tiết kiệm hôm nay', description: `${names.a.name}: +${vnd(amounts.a)} · ${names.b.name}: +${vnd(amounts.b)}`, status: 'done' })
  for (const k of ['a', 'b'] as MemberId[]) {
    if (amounts[k] <= 0) continue
    const c: Contribution = {
      id: `ct_${reveal.id}_${k}`,
      member: k,
      revealId: reveal.id,
      amount: amounts[k],
      date,
      status: j.requireConfirmation ? 'pending' : 'confirmed',
      notes: '',
      createdAt: now,
      confirmedAt: j.requireConfirmation ? null : now,
      confirmedBy: j.requireConfirmation ? [] : ['a', 'b'],
    }
    s.contributions.push(c)
  }
  const other: MemberId = by === 'a' ? 'b' : 'a'
  pushNotification(s, 'reveal', `${names[by].name} đã mở số`, `Cần nạp ${vnd(amounts[other])}`, now, by)
  if (!j.requireConfirmation) afterConfirmation(s, now)
  return { state: s, reveal, created: true }
}

export function confirmContribution(
  state: AppState,
  contributionId: string,
  now = new Date().toISOString(),
  byMember?: MemberId,
): AppState {
  const c0 = state.contributions.find((c) => c.id === contributionId)
  if (!c0) throw new DomainError('NOT_FOUND', 'Không tìm thấy khoản góp.')
  if (c0.status !== 'pending') return state // idempotent
  const existingBy = c0.confirmedBy ?? []
  if (byMember && existingBy.includes(byMember)) return state // already confirmed by this member

  const s = clone(state)
  const j = requireJourney(s)
  const c = s.contributions.find((x) => x.id === contributionId)!
  const ownerName = j.members[c.member].name

  // Legacy / unit-test call without byMember -> confirm immediately by both
  if (!byMember) {
    c.confirmedBy = ['a', 'b']
    c.status = 'confirmed'
    c.confirmedAt = now
    pushActivity(s, { at: now, type: 'confirmation', member: c.member, amount: c.amount, title: `💰 ${ownerName} đã xác nhận góp`, description: c.notes || (c.revealId ? 'Khoản góp từ kết quả mở số' : 'Khoản nạp thêm'), status: 'done' })
    pushNotification(s, 'partner_confirmed', `${ownerName} đã xác nhận ${vnd(c.amount)}`, 'Heo cảm ơn bạn! 🐷', now)
    afterConfirmation(s, now)
    return s
  }

  const nextBy = Array.from(new Set([...(c.confirmedBy ?? []), byMember]))
  c.confirmedBy = nextBy
  const bothDone = nextBy.includes('a') && nextBy.includes('b')
  const actorName = j.members[byMember].name
  const otherId: MemberId = byMember === 'a' ? 'b' : 'a'
  const otherName = j.members[otherId].name

  if (!bothDone) {
    // Step 1 of 2: One person confirmed, waiting for the other person to cross-confirm!
    const isOwner = byMember === c.member
    const actTitle = isOwner
      ? `⏳ ${ownerName} báo đã nạp ${vnd(c.amount)} (1/2)`
      : `⏳ ${actorName} đã xác nhận cho ${ownerName} (1/2)`
    const actDesc = isOwner
      ? `Đang chờ ${otherName} kiểm tra và xác nhận chéo để duyệt vào quỹ.`
      : `Đang chờ ${ownerName} bấm xác nhận đã nạp.`
    pushActivity(s, { at: now, type: 'confirmation', member: byMember, amount: c.amount, title: actTitle, description: actDesc, status: 'pending' })
    pushNotification(
      s,
      'pending',
      isOwner ? `${ownerName} đã nạp ${vnd(c.amount)}` : `${actorName} đã duyệt nạp`,
      isOwner ? `Chờ ${otherName} xác nhận` : `Chờ ${ownerName} xác nhận`,
      now,
      byMember,
    )
    return s
  }

  // Step 2 of 2: Both people have confirmed! Officially approved into the fund!
  c.status = 'confirmed'
  c.confirmedAt = now
  pushActivity(s, {
    at: now,
    type: 'confirmation',
    member: c.member,
    amount: c.amount,
    title: `Đã duyệt ${vnd(c.amount)} của ${ownerName}`,
    description: `${j.members.a.name} & ${j.members.b.name} đã xác nhận hoàn tất.`,
    status: 'done',
  })
  pushNotification(
    s,
    'partner_confirmed',
    `Đã duyệt ${vnd(c.amount)} của ${ownerName}`,
    'Đã cộng vào quỹ',
    now,
    byMember,
    'all',
  )
  if (c.revealId) {
    const mates = s.contributions.filter((x) => x.revealId === c.revealId)
    if (mates.length > 1 && mates.every((x) => x.status === 'confirmed')) {
      pushActivity(s, { at: now, type: 'confirmation', title: '🎉 Cả hai đã duyệt xong quỹ hôm nay', description: `Tổng ${vnd(mates.reduce((t, x) => t + x.amount, 0))} đã được cộng vào heo.`, status: 'done' })
    }
  }
  afterConfirmation(s, now)
  return s
}

export function addContribution(state: AppState, member: MemberId, amount: number, notes: string, date: string, now = new Date().toISOString()): AppState {
  const j = requireJourney(state)
  if (!Number.isFinite(amount) || amount <= 0) throw new DomainError('INVALID', 'Số tiền phải lớn hơn 0.')
  const remaining = j.goal - committedTotal(state.contributions)
  if (remaining <= 0) throw new DomainError('GOAL_REACHED', 'Mục tiêu đã hoàn thành.')
  if (amount > remaining) throw new DomainError('OUT_OF_RANGE', `Chỉ còn thiếu ${vnd(remaining)} để đạt mục tiêu.`)
  const s = clone(state)
  const pending = j.requireConfirmation
  const otherId: MemberId = member === 'a' ? 'b' : 'a'
  const c: Contribution = {
    id: uid('ct'),
    member,
    revealId: null,
    amount: Math.round(amount),
    date,
    status: pending ? 'pending' : 'confirmed',
    notes: notes.trim(),
    createdAt: now,
    confirmedAt: pending ? null : now,
    confirmedBy: pending ? [member] : ['a', 'b'],
  }
  s.contributions.push(c)
  pushActivity(s, { at: now, type: 'contribution', member, amount: c.amount, title: `➕ ${j.members[member].name} nạp thêm (1/2)`, description: c.notes ? `${c.notes} · Chờ ${j.members[otherId].name} xác nhận` : `Chờ ${j.members[otherId].name} xác nhận chéo`, status: pending ? 'pending' : 'done' })
  pushNotification(
    s,
    pending ? 'pending' : 'partner_confirmed',
    `${j.members[member].name} nạp ${vnd(c.amount)}`,
    pending ? `Chờ ${j.members[otherId].name} xác nhận` : 'Đã cộng vào quỹ',
    now,
    member,
  )
  if (!pending) afterConfirmation(s, now)
  return s
}

/** Never delete: a mistaken pending contribution can be voided, which is logged. */
export function voidContribution(state: AppState, id: string, now = new Date().toISOString()): AppState {
  const c0 = state.contributions.find((c) => c.id === id)
  if (!c0 || c0.status !== 'pending') throw new DomainError('INVALID', 'Chỉ có thể huỷ khoản đang chờ xác nhận.')
  const s = clone(state)
  s.contributions.find((c) => c.id === id)!.status = 'voided'
  pushActivity(s, { at: now, type: 'contribution', member: c0.member, amount: c0.amount, title: '↩️ Đã huỷ khoản chờ xác nhận', description: 'Bản ghi được giữ lại trong nhật ký.', status: 'done' })
  return s
}

export function startChallenge(state: AppState, id: string, now = new Date().toISOString()): AppState {
  const def = allChallenges(state).find((c) => c.id === id)
  if (!def) throw new DomainError('NOT_FOUND', 'Không tìm thấy thử thách.')
  if (state.challengeStatus[id]) return state
  const s = clone(state)
  s.challengeStatus[id] = 'active'
  pushActivity(s, { at: now, type: 'challenge', title: `🚀 Bắt đầu thử thách: ${def.title}`, status: 'pending' })
  const today = s.journey ? todayIn(s.journey.timezone, new Date(now)) : todayIn()
  if (def.value(s, today) >= def.target) completeChallenge(s, id, def.title, def.reward.label, now)
  return s
}

export function addCustomChallenge(state: AppState, title: string, targetAmount: number, now = new Date().toISOString()): AppState {
  if (!title.trim() || targetAmount <= 0) throw new DomainError('INVALID', 'Nhập tên và số tiền mục tiêu hợp lệ.')
  const s = clone(state)
  s.customChallenges.push({ id: uid('cc'), title: title.trim(), targetAmount: Math.round(targetAmount), createdAt: now })
  pushActivity(s, { at: now, type: 'challenge', title: `✏️ Tạo thử thách: ${title.trim()}`, status: 'pending' })
  return s
}

export function markNotificationsRead(state: AppState, forMember?: MemberId): AppState {
  const s = clone(state)
  s.notifications.forEach((n) => {
    if (!forMember || !n.target || n.target === 'all' || n.target === forMember) {
      n.read = true
    }
  })
  return s
}

export function updateSettings(state: AppState, patch: Partial<AppSettings>): AppState {
  return { ...clone(state), settings: { ...state.settings, ...patch } }
}

export function saveDraft(state: AppState, draft: AppState['draft']): AppState {
  return { ...clone(state), draft }
}

export function regenerateInvite(state: AppState, now = new Date().toISOString()): AppState {
  const s = clone(state)
  s.invite = { code: Math.random().toString(36).slice(2, 8).toUpperCase(), expiresAt: new Date(Date.parse(now) + 7 * 864e5).toISOString() }
  return s
}

/** Resets today's daily reveal & its linked contributions so the couple can re-roll today if needed. */
export function resetTodayReveal(state: AppState, date: string, now = new Date().toISOString()): AppState {
  const s = clone(recoverMissingReveals(state))
  const reveals = s.reveals.filter((r) => r.date === date)
  if (!reveals.length) return state
  const removedIds = new Set(reveals.map((r) => r.id))
  const hasConfirmed = s.contributions.some((c) => c.revealId && removedIds.has(c.revealId) && c.status === 'confirmed')
  if (hasConfirmed) {
    throw new DomainError('ALREADY_CONFIRMED', 'Đã có người xác nhận bỏ heo hôm nay, không thể quay lại nữa.')
  }
  s.reveals = s.reveals.filter((r) => r.date !== date)
  s.contributions = s.contributions.filter((c) => !(c.revealId && removedIds.has(c.revealId)))
  pushActivity(s, { at: now, type: 'system', title: `🔄 Đã đặt lại lượt mở số ngày ${fmtDate(date)}`, description: `date:${date}`, status: 'done' })
  return s
}

/**
 * Clears all savings transactions (reveals, contributions, activity, challenges, milestones, notifications)
 * while preserving the initial journey configuration (journey name, goal, duration, members, incomes, avatars, pig config, settings).
 */
export function clearSavingsDataKeepConfig(state: AppState, now = new Date().toISOString()): AppState {
  const s = clone(state)
  s.dataResetAt = now
  s.reveals = []
  s.contributions = []
  s.activity = []
  s.notifications = []
  s.challengeStatus = {}
  s.completedAt = {}
  s.customChallenges = []
  s.milestonesReached = []
  s.chanceEvents = []
  s.fortuneCards = []
  s.messages = []
  if (s.journey) {
    pushActivity(s, {
      at: now,
      type: 'system',
      title: `🌱 Đã làm mới toàn bộ dữ liệu tiết kiệm của “${s.journey.name}” (giữ nguyên cấu hình ban đầu)`,
      status: 'done',
    })
  }
  return s
}

export function sendChatMessage(
  state: AppState,
  sender: MemberId,
  text: string,
  now = new Date().toISOString(),
): AppState {
  const j = requireJourney(state)
  const clean = text.trim()
  if (!clean) throw new DomainError('INVALID', 'Hãy nhập nội dung tin nhắn nhé.')
  const s = clone(state)
  const list = s.messages ?? []
  list.push({
    id: uid('msg'),
    sender,
    text: clean.slice(0, 300),
    at: now,
    readBy: [sender],
  })
  s.messages = list.slice(-80)
  pushNotification(
    s,
    'chat',
    j.members[sender].name,
    clean.slice(0, 80),
    now,
    sender,
  )
  return s
}

export function markChatRead(state: AppState, by: MemberId): AppState {
  const s = clone(state)
  let changed = false
  for (const m of s.messages ?? []) {
    const rb = m.readBy ?? [m.sender]
    if (!rb.includes(by)) {
      m.readBy = [...rb, by]
      changed = true
    }
  }
  for (const n of s.notifications) {
    if (n.type === 'chat' && !n.read) {
      n.read = true
      changed = true
    }
  }
  return changed ? s : state
}

const CHANCE_LUCKY_SCENARIOS = [
  { title: 'Trúng vé số cào mini', desc: 'Mua vui vẻ mà trúng thật, lộc bất ngờ bỏ thêm vào quỹ heo!' },
  { title: 'Người yêu khao trà sữa', desc: 'Hôm nay được người ấy bao trọn gói, dôi ra một khoản tiết kiệm!' },
  { title: 'Lộc lá túi áo cũ', desc: 'Mò trúng tờ tiền cất kỹ từ năm ngoái trong áo khoác!' },
  { title: 'Thanh lý đồ cũ được giá', desc: 'Dọn phòng cuối tuần, bán được món đồ cũ giá hời!' },
  { title: 'Sếp thưởng nóng', desc: 'Hoàn thành công việc xuất sắc, được sếp lì xì tiền tươi mừng công!' },
  { title: 'Bữa cơm ấm cúng', desc: 'Hai đứa tự nấu ăn ngon rẻ tại nhà, tiết kiệm được kha khá chi phí!' },
  { title: 'Trả giá siêu đỉnh', desc: 'Ra chợ khéo miệng được cô bán hàng bớt tiền mua đồ!' },
  { title: 'Heo đất nhả lộc', desc: 'Chăm heo béo tốt, hôm nay heo nhả lộc may mắn cho hai bạn!' },
]

const CHANCE_UNLUCKY_SCENARIOS = [
  { title: 'Vận may ghé nhầm bên', desc: 'Lượt này thẻ nghiêng về phía người ấy một chút.' },
  { title: 'Thử thách nho nhỏ', desc: 'Khoản góp hôm nay nhích lên một chút — xem như thử thách nhỏ nha!' },
  { title: 'Người ấy được ưu tiên', desc: 'Hôm nay vận may ưu ái người ấy hơn một chút.' },
  { title: 'Xí ngầu chưa về phía bạn', desc: 'Lượt này người ấy nhận phần thuận lợi hơn.' },
]

/** Both revealed contributions must still be pending (not yet mutually approved 2/2). */
export function areDailyContributionsAwaitingConfirmation(state: AppState, today: string): boolean {
  const reveal = state.reveals.find((item) => item.date === today)
  if (!reveal) return false
  return (['a', 'b'] as MemberId[]).every((member) => {
    const contribution = state.contributions.find((item) => item.revealId === reveal.id && item.member === member)
    return contribution?.status === 'pending'
  })
}

function requireDailyContributionsAwaitingConfirmation(state: AppState, today: string): void {
  if (!areDailyContributionsAwaitingConfirmation(state, today)) {
    throw new DomainError('INVALID', 'Chỉ dùng lượt/thẻ khi khoản góp của cả hai trong hôm nay vẫn đang chờ xác nhận 2/2.')
  }
}

export function drawChance(
  state: AppState,
  member: MemberId,
  today: string,
  now = new Date().toISOString(),
): { nextState: AppState; event: ChanceEvent } {
  const s = clone(state)
  const j = requireJourney(s)
  requireDailyContributionsAwaitingConfirmation(s, today)
  const monthKey = today.slice(0, 7)
  const partnerId: MemberId = member === 'a' ? 'b' : 'a'
  const partnerName = j.members[partnerId]?.name ?? 'Người ấy'

  // Chance is a shared once-per-day draw and can coexist with personal Fortune draws.
  const todayChance = (s.chanceEvents ?? []).find((e) => e.date === today)
  if (todayChance) {
    if (todayChance.member === member) {
      throw new DomainError('DAILY_DRAW_REACHED', 'Hôm nay bạn đã mở Thẻ Cơ Hội rồi!')
    } else {
      throw new DomainError(
        'COUPLE_CHANCE_ALREADY_DRAWN_TODAY',
        `Hôm nay ${partnerName} đã mở Thẻ Cơ Hội rồi. Lượt Cơ Hội dùng chung cho cả hai.`,
      )
    }
  }

  // Monthly quota check: Max 5 chances per month for `member`
  const monthlyCount = (s.chanceEvents ?? []).filter((e) => e.member === member && e.date.startsWith(monthKey)).length
  if (monthlyCount >= 5) {
    throw new DomainError('CHANCE_LIMIT_REACHED', 'Bạn đã dùng hết 5 lượt Thẻ Cơ Hội của tháng này rồi!')
  }

  const reveal = s.reveals.find((item) => item.date === today)!
  const openerContribution = s.contributions.find((item) => item.revealId === reveal.id && item.member === member)!
  const partnerContribution = s.contributions.find((item) => item.revealId === reveal.id && item.member === partnerId)!

  // Randomly move part of today's randomized deposit in either direction.
  const rawAbs = Math.floor(20000 + Math.random() * 80000)
  const requestedAmount = Math.round(rawAbs / 100) * 100
  const transfer: Exclude<ChanceEvent['transfer'], undefined> = Math.random() < 0.5 ? 'opener_to_partner' : 'partner_to_opener'
  const donorContribution = transfer === 'opener_to_partner' ? openerContribution : partnerContribution
  const amount = Math.min(requestedAmount, donorContribution.amount)
  const openerDelta = transfer === 'opener_to_partner' ? -amount : amount
  reveal.amounts[member] += openerDelta
  reveal.amounts[partnerId] -= openerDelta
  reveal.updatedAt = now
  openerContribution.amount += openerDelta
  partnerContribution.amount -= openerDelta

  // The amount changed, so any earlier 1/2 approval must be repeated against
  // the updated daily amounts.
  for (const contribution of [openerContribution, partnerContribution]) {
    contribution.confirmedBy = []
    contribution.confirmedAt = null
    contribution.status = 'pending'
    contribution.confirmationResetAt = now
  }

  const scenarios = transfer === 'opener_to_partner' ? CHANCE_LUCKY_SCENARIOS : CHANCE_UNLUCKY_SCENARIOS
  const scenario = scenarios[Math.floor(Math.random() * scenarios.length)]
  const resultingAmounts: Record<MemberId, number> = { a: 0, b: 0 }
  resultingAmounts[member] = openerContribution.amount
  resultingAmounts[partnerId] = partnerContribution.amount

  const event: ChanceEvent = {
    id: uid('chn'),
    member,
    partner: partnerId,
    date: today,
    amount,
    transfer,
    title: scenario.title,
    description: scenario.desc,
    createdAt: now,
    resultingAmounts,
  }

  s.chanceEvents = [event, ...(s.chanceEvents ?? [])].slice(0, 80)

  const memberName = j.members[member].name

  pushActivity(s, {
    at: now,
    type: 'system',
    title: transfer === 'opener_to_partner'
      ? `🎉 ${memberName} được giảm ${vnd(amount)} tiền góp hôm nay`
      : `🥲 ${memberName} cần góp thêm ${vnd(amount)} hôm nay`,
    description: `${scenario.title} · Hôm nay ${memberName} góp ${vnd(openerContribution.amount)}, ${partnerName} góp ${vnd(partnerContribution.amount)}. Hai khoản cần xác nhận lại 2/2.`,
    status: 'done',
  })

  pushNotification(
    s,
    'milestone',
    transfer === 'opener_to_partner' ? `${memberName} được giảm tiền góp!` : `${memberName} cần góp thêm hôm nay`,
    `${transfer === 'opener_to_partner' ? 'Chúc mừng' : 'Ôi'} ${memberName}, Thẻ Cơ Hội ${transfer === 'opener_to_partner' ? 'giảm' : 'tăng'} ${vnd(amount)} tiền góp. Hôm nay ${memberName} góp ${vnd(openerContribution.amount)}, ${partnerName} góp ${vnd(partnerContribution.amount)}. Cả hai cần xác nhận lại 2/2.`,
    now,
    member,
    'all',
  )

  return { nextState: s, event }
}

export interface FortuneCardTemplate {
  effect: FortuneEffect
  name: string
  description: string
  icon: string
  multiplier?: number
}

const FORTUNE_MULTIPLIER_TIERS: (FortuneCardTemplate & { weight: number })[] = [
  {
    effect: 'multiplier',
    multiplier: 1.25,
    weight: 45,
    name: '⚡ Đòn Bẩy x1.25',
    description: 'Kích hoạt nhân 1.25 lần tiền đóng trong ngày của người yêu (hoặc bản thân)!',
    icon: '⚡',
  },
  {
    effect: 'multiplier',
    multiplier: 1.5,
    weight: 30,
    name: '🔥 Đòn Bẩy x1.5',
    description: 'Kích hoạt nhân 1.5 lần tiền đóng trong ngày của người yêu (hoặc bản thân)!',
    icon: '🔥',
  },
  {
    effect: 'multiplier',
    multiplier: 1.8,
    weight: 15,
    name: '🚀 Đòn Bẩy x1.8',
    description: 'Kích hoạt nhân 1.8 lần tiền đóng trong ngày của người yêu (hoặc bản thân)!',
    icon: '🚀',
  },
  {
    effect: 'multiplier',
    multiplier: 2.0,
    weight: 10,
    name: '🌟 Đòn Bẩy x2.0',
    description: 'Cực phẩm! Kích hoạt nhân đôi (x2) tiền đóng trong ngày của người ấy hoặc chính mình!',
    icon: '🌟',
  },
]

const FORTUNE_SPECIAL_TEMPLATES: Record<Exclude<FortuneEffect, 'multiplier'>, FortuneCardTemplate> = {
  swap: {
    effect: 'swap',
    name: '🔄 Hoán Đổi Định Mệnh',
    description: 'Hoán đổi số tiền góp ngày hôm nay giữa bạn và người ấy!',
    icon: '🔄',
  },
  sweet_reward: {
    effect: 'sweet_reward',
    name: '☕ Đặc Quyền Vòi Vĩnh',
    description: 'Bắt người yêu phải mua cho bạn 1 ly trà sữa / cà phê hoặc mát-xa 15 phút!',
    icon: '☕',
  },
}

const FORTUNE_CARD_SLOTS: readonly FortuneEffect[] = ['multiplier', 'swap', 'sweet_reward']

/** Picks a fortune card template from 3 equal slots, rolling weighted tiers for multiplier cards. */
export function pickFortuneCardTemplate(rand: () => number = Math.random): FortuneCardTemplate {
  const clampRoll = (v: number) => Math.min(0.999999999, Math.max(0, v))
  const slot = FORTUNE_CARD_SLOTS[Math.floor(clampRoll(rand()) * FORTUNE_CARD_SLOTS.length)]

  if (slot !== 'multiplier') {
    return FORTUNE_SPECIAL_TEMPLATES[slot]
  }

  const totalWeight = FORTUNE_MULTIPLIER_TIERS.reduce((sum, tier) => sum + tier.weight, 0)
  let remaining = clampRoll(rand()) * totalWeight
  for (const tier of FORTUNE_MULTIPLIER_TIERS) {
    remaining -= tier.weight
    if (remaining < 0) {
      const { weight: _weight, ...template } = tier
      return template
    }
  }
  const { weight: _weight, ...fallback } = FORTUNE_MULTIPLIER_TIERS[FORTUNE_MULTIPLIER_TIERS.length - 1]
  return fallback
}

export function drawFortune(
  state: AppState,
  member: MemberId,
  today: string,
  now = new Date().toISOString(),
  rand: () => number = Math.random,
): { nextState: AppState; card: FortuneCard } {
  const s = clone(state)
  const j = requireJourney(s)
  const monthKey = today.slice(0, 7)
  const todayFortune = (s.fortuneCards ?? []).find((card) => card.date === today && card.member === member)
  if (todayFortune) {
    throw new DomainError('DAILY_DRAW_REACHED', 'Hôm nay bạn đã mở Thẻ Khí Vận rồi. Mỗi người có một lượt riêng mỗi ngày!')
  }
  const monthlyCount = (s.fortuneCards ?? []).filter((c) => c.member === member && c.date.startsWith(monthKey)).length
  if (monthlyCount >= 5) {
    throw new DomainError('FORTUNE_LIMIT_REACHED', 'Bạn đã dùng hết 5 lượt Thẻ Khí Vận của tháng này rồi!')
  }

  const template = pickFortuneCardTemplate(rand)
  const card: FortuneCard = {
    id: uid('ftn'),
    member,
    date: today,
    effect: template.effect,
    multiplier: template.multiplier,
    name: template.name,
    description: template.description,
    icon: template.icon,
    acquiredAt: now,
    used: false,
  }

  s.fortuneCards = [card, ...(s.fortuneCards ?? [])].slice(0, 80)

  const memberName = j.members[member].name
  pushActivity(s, {
    at: now,
    type: 'system',
    title: `🔮 ${memberName} nhận Thẻ Khí Vận: ${card.name}`,
    description: card.description,
    status: 'done',
  })

  pushNotification(
    s,
    'milestone',
    `${memberName} nhận thẻ khí vận`,
    card.name,
    now,
    member,
  )

  return { nextState: s, card }
}

export function useFortuneCard(
  state: AppState,
  cardId: string,
  member: MemberId,
  targetMember: MemberId,
  today: string,
  now = new Date().toISOString(),
): AppState {
  const s = clone(state)
  const j = requireJourney(s)
  const card = (s.fortuneCards ?? []).find((c) => c.id === cardId)
  if (!card) throw new DomainError('NOT_FOUND', 'Không tìm thấy thẻ khí vận này.')
  if (card.used) throw new DomainError('INVALID', 'Thẻ khí vận này đã được sử dụng rồi.')
  requireDailyContributionsAwaitingConfirmation(s, today)

  card.used = true
  card.usedAt = now
  card.usedOn = targetMember
  card.usedDate = today

  const memberName = j.members[member].name
  const targetName = j.members[targetMember].name

  let effectDesc = ''
  if (card.effect === 'multiplier') {
    const mult = card.multiplier || 1.25
    const todayReveal = s.reveals.find((r) => r.date === today)
    const targetContribution = todayReveal
      ? s.contributions.find((item) => item.revealId === todayReveal.id && item.member === targetMember)
      : undefined
    if (!todayReveal || !targetContribution) {
      throw new DomainError('INVALID', 'Không tìm thấy khoản góp hôm nay để áp dụng thẻ Đòn Bẩy.')
    }
    const baseAmount = targetContribution.amount
    const bonus = Math.round(baseAmount * (mult - 1))
    targetContribution.amount += bonus
    targetContribution.confirmedBy = []
    targetContribution.confirmedAt = null
    targetContribution.status = 'pending'
    targetContribution.confirmationResetAt = now
    todayReveal.amounts[targetMember] += bonus
    todayReveal.updatedAt = now
    card.contributionBonus = bonus
    // New multiplier effects are included in the contribution itself, not
    // counted as a separate virtual amount in the savings total.
    card.appliedBonus = 0
    effectDesc = `${targetName} góp ${vnd(targetContribution.amount)} hôm nay (tăng ${vnd(bonus)}). Khoản góp cần xác nhận lại 2/2.`
  } else if (card.effect === 'swap') {
    const todayReveal = s.reveals.find((r) => r.date === today)
    const contribA = todayReveal
      ? s.contributions.find((item) => item.revealId === todayReveal.id && item.member === 'a')
      : undefined
    const contribB = todayReveal
      ? s.contributions.find((item) => item.revealId === todayReveal.id && item.member === 'b')
      : undefined
    if (!todayReveal || !contribA || !contribB) {
      throw new DomainError('INVALID', 'Không tìm thấy khoản góp hôm nay của hai bạn để hoán đổi.')
    }
    const oldA = contribA.amount
    const oldB = contribB.amount
    if (oldA === oldB) {
      throw new DomainError('INVALID', 'Số tiền góp hôm nay của hai bạn đang bằng nhau, chưa cần dùng thẻ Hoán Đổi.')
    }
    contribA.amount = oldB
    contribB.amount = oldA
    for (const contribution of [contribA, contribB]) {
      contribution.confirmedBy = []
      contribution.confirmedAt = null
      contribution.status = 'pending'
      contribution.confirmationResetAt = now
    }
    todayReveal.amounts = { a: oldB, b: oldA }
    todayReveal.updatedAt = now
    card.swapDelta = { a: oldB - oldA, b: oldA - oldB }
    card.appliedBonus = 0
    effectDesc = `Đã đổi tiền góp hôm nay: ${j.members.a.name} ${vnd(oldA)} → ${vnd(oldB)}, ${j.members.b.name} ${vnd(oldB)} → ${vnd(oldA)}. Cả hai cần xác nhận lại 2/2.`
  }

  pushActivity(s, {
    at: now,
    type: 'system',
    title: `${memberName} kích hoạt ${card.name}`,
    description: effectDesc ? `${card.description} ${effectDesc}` : `Áp dụng lên ${targetName}: ${card.description}`,
    status: 'done',
  })

  pushNotification(
    s,
    'challenge',
    `${memberName} dùng ${card.name}`,
    effectDesc || `Áp dụng lên ${targetName}`,
    now,
    member,
  )

  return s
}

export { plannedShares, fmtDate }
