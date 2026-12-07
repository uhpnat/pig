export type MemberId = 'a' | 'b'
export const MEMBER_IDS: MemberId[] = ['a', 'b']

export type FairnessMode = 'proportional' | 'equal' | 'custom'

export type Gender = 'male' | 'female'

export interface WebPushSubscription {
  endpoint: string
  keys: {
    p256dh: string
    auth: string
  }
  updatedAt: string
}

export interface Member {
  id: MemberId
  name: string
  /** emoji, `img:<key>` (bundled asset) or http/data URL */
  avatar: string
  income: number
  role: 'owner' | 'member'
  gender?: Gender
  pushSubscription?: WebPushSubscription
  joinedAt: string
}

export type PigStyle = 'baby' | 'round' | 'glasses' | 'crown' | 'hat' | 'hoodie'
export type PigBackground = 'sky' | 'garden' | 'sunset' | 'night'

export interface PigConfig {
  name: string
  style: PigStyle
  color: string
  background: PigBackground
}

export interface Journey {
  id: string
  name: string
  startDate: string // yyyy-mm-dd
  months: number
  endDate: string
  timezone: string
  goal: number
  fairness: FairnessMode
  /** share (%) of member A when fairness === 'custom' */
  customPctA: number
  /** optional: % of combined income to save monthly */
  savingsPct: number | null
  /** optional explicit monthly target (overrides savingsPct and goal/months) */
  monthlyBudgetOverride: number | null
  /** combined daily bounds (split per member by planned share) */
  dailyMin: number
  dailyMax: number | null
  requireConfirmation: boolean
  revealEnabled: boolean
  members: Record<MemberId, Member>
  pig: PigConfig
  setupDone: boolean
  createdAt: string
}

export interface RevealMetadata {
  algorithm: string
  source: 'local-demo' | 'server'
  daysLeft: number
  remaining: Record<MemberId, number>
  bounds: Record<MemberId, [number, number]>
  monthBudget: Record<MemberId, number>
}

export interface Reveal {
  id: string
  date: string
  initiatedBy: MemberId
  status: 'revealed'
  amounts: Record<MemberId, number>
  metadata: RevealMetadata
  createdAt: string
  /** Latest in-place change (e.g. redistributing today's amount with a Chance card). */
  updatedAt?: string
}

export type ContributionStatus = 'pending' | 'confirmed' | 'voided'

export interface Contribution {
  id: string
  member: MemberId
  revealId: string | null
  amount: number
  date: string
  status: ContributionStatus
  notes: string
  createdAt: string
  confirmedAt: string | null
  /** Both 'a' and 'b' must confirm a contribution before status becomes 'confirmed'. */
  confirmedBy?: MemberId[]
    /** New confirmation epoch after a pending amount changes (e.g. Chance card). */
    confirmationResetAt?: string
}

export type ActivityType = 'reveal' | 'contribution' | 'confirmation' | 'milestone' | 'challenge' | 'settings' | 'system'

export interface Activity {
  id: string
  at: string
  type: ActivityType
  member?: MemberId
  amount?: number
  title: string
  description?: string
  status?: 'pending' | 'done'
  /** audit trail for settings changes */
  audit?: { old: Record<string, unknown>; next: Record<string, unknown> }
}

export type NotificationType = 'reveal' | 'partner_confirmed' | 'pending' | 'milestone' | 'challenge' | 'recap' | 'goal' | 'invite' | 'chat'

export interface ChatMessage {
  id: string
  sender: MemberId
  text: string
  at: string
  readBy?: MemberId[]
}

export interface AppNotification {
  id: string
  at: string
  type: NotificationType
  title: string
  message: string
  read: boolean
  /** Who triggered this notification ('a' or 'b') — never push or toast back to the actor! */
  actor?: MemberId
  /** Who should see & receive this notification: 'a' (only member A), 'b' (only member B), or 'all' (shared milestones/goals/challenges). */
  target?: MemberId | 'all'
}

export interface CustomChallenge {
  id: string
  title: string
  targetAmount: number
  createdAt?: string
}

export interface AppSettings {
  sound: boolean
  haptics: boolean
  animations: 'auto' | 'off'
  theme: 'light' | 'dark' | 'auto'
  notifyReveal: boolean
  notifyPartner: boolean
  notifyRecap: boolean
}

export interface DraftSetup {
  step: number
  values: Record<string, unknown>
}

export interface ChanceEvent {
  id: string
  member: MemberId // The opener
  partner: MemberId // The other partner
  date: string // YYYY-MM-DD
  amount: number // Transfer amount (positive value), e.g. 43,600
  /** Older events omitted this and transferred partner → opener. */
  transfer?: 'opener_to_partner' | 'partner_to_opener'
  /** Exact contribution totals after applying the card, for an unambiguous reveal. */
  resultingAmounts?: Record<MemberId, number>
  title: string
  description: string
  createdAt: string
}

export type FortuneEffect = 'multiplier' | 'swap' | 'sweet_reward'

export interface FortuneCard {
  id: string
  member: MemberId
  date: string // YYYY-MM-DD
  effect: FortuneEffect
  multiplier?: number // e.g. 1.1, 1.25, 1.5, 1.8, 2.0
  name: string
  description: string
  icon: string
  acquiredAt: string
  used: boolean
  usedAt?: string
  usedOn?: MemberId
  /** Local reveal date (YYYY-MM-DD) the card was applied to. */
  usedDate?: string
  /** Multiplier bonus added directly to that day's reveal/contribution (excluded from monthly budget clawback). */
  contributionBonus?: number
  /** Signed per-member delta applied by a swap card (excluded from monthly budget clawback). */
  swapDelta?: Record<MemberId, number>
  /** Legacy virtual multiplier bonus; new multipliers are added to the contribution itself. */
  appliedBonus?: number
}

export interface AppState {
  version: 1
  /** Timestamp of the latest intentional history reset; prevents stale devices restoring old rows. */
  dataResetAt?: string
  journey: Journey | null
  draft: DraftSetup | null
  reveals: Reveal[]
  contributions: Contribution[]
  activity: Activity[]
  notifications: AppNotification[]
  challengeStatus: Record<string, 'active' | 'completed'>
  completedAt: Record<string, string>
  customChallenges: CustomChallenge[]
  milestonesReached: number[]
  messages?: ChatMessage[]
  chanceEvents?: ChanceEvent[]
  fortuneCards?: FortuneCard[]
  settings: AppSettings
  invite: { code: string; expiresAt: string } | null
}

export type DomainErrorCode =
  | 'NO_JOURNEY'
  | 'GOAL_REACHED'
  | 'REVEAL_DISABLED'
  | 'NOT_FOUND'
  | 'INVALID'
  | 'OUT_OF_RANGE'
  | 'ALREADY_CONFIRMED'
  | 'CHANCE_LIMIT_REACHED'
  | 'FORTUNE_LIMIT_REACHED'
  | 'DAILY_DRAW_REACHED'
  | 'COUPLE_CHANCE_ALREADY_DRAWN_TODAY'

export class DomainError extends Error {
  code: DomainErrorCode
  constructor(code: DomainErrorCode, message: string) {
    super(message)
    this.code = code
  }
}
