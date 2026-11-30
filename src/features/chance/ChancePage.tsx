import { AnimatePresence, motion } from 'framer-motion'
import {
  Lock,
  Package,
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar, FadeInItem, Modal, PageHeader } from '@/components/ui'
import { areDailyContributionsAwaitingConfirmation } from '@/domain/actions'
import { fmtDateTime, vnd } from '@/domain/format'
import { getMonthlyAdjustments } from '@/domain/stats'
import type { ChanceEvent, FortuneCard, MemberId } from '@/domain/types'
import { useStore } from '@/hooks/useStore'

function chanceDeltaFor(event: ChanceEvent, member: MemberId): number {
  const openerDelta = event.transfer === 'opener_to_partner' ? -event.amount : event.amount
  return member === event.member ? openerDelta : -openerDelta
}

export default function ChancePage() {
  const { state, repo, run, myMemberId, myMember, partnerMemberId, partnerMember, celebrate, toast, today } = useStore()
  const nav = useNavigate()

  const [activeTab, setActiveTab] = useState<'draw' | 'inventory' | 'history'>('draw')
  const [drawing, setDrawing] = useState(false)
  const [revealModal, setRevealModal] = useState<{
    open: boolean
    type: 'chance' | 'fortune'
    chance?: ChanceEvent
    fortune?: FortuneCard
    flipped: boolean
    loading: boolean
  }>({ open: false, type: 'chance', flipped: false, loading: false })

  const [activatingCard, setActivatingCard] = useState<FortuneCard | null>(null)
  const [usingFortuneCard, setUsingFortuneCard] = useState(false)
  const [targetMember, setTargetMember] = useState<MemberId>('b')
  const [inventoryFilter, setInventoryFilter] = useState<'unused' | 'used' | 'all'>('unused')

  const monthKey = today.slice(0, 7) // 'YYYY-MM'
  const myChanceEvents = (state.chanceEvents ?? []).filter((e) => e.member === myMemberId && e.date.startsWith(monthKey))
  const myFortuneCards = (state.fortuneCards ?? []).filter((c) => c.member === myMemberId && c.date.startsWith(monthKey))

  const chanceCount = myChanceEvents.length
  const fortuneCount = myFortuneCards.length

  // Rule: Only 1 person in the couple can open Chance per day!
  const todayChance = (state.chanceEvents ?? []).find((e) => e.date === today)
  const todayFortune = (state.fortuneCards ?? []).find((c) => c.date === today)
  const iOpenedChanceToday = !!todayChance && todayChance.member === myMemberId
  const anyCardOpenedToday = Boolean(todayChance || todayFortune)
  const todayCardOpener = todayChance?.member ?? todayFortune?.member
  const todayMyChanceDelta = todayChance ? chanceDeltaFor(todayChance, myMemberId) : 0
  const canOpenChanceCard = areDailyContributionsAwaitingConfirmation(state, today)
  const canUseFortuneCard = canOpenChanceCard

  // Individual daily draw limit for Fortune
  const myFortuneToday = (state.fortuneCards ?? []).some((c) => c.member === myMemberId && c.date === today)

  const allMyCards = (state.fortuneCards ?? []).filter((c) => c.member === myMemberId)
  const unusedCards = allMyCards.filter((c) => !c.used)
  const usedCards = allMyCards.filter((c) => c.used)

  const displayedCards =
    inventoryFilter === 'unused' ? unusedCards : inventoryFilter === 'used' ? usedCards : allMyCards

  // Monthly balance adjustments
  const monthlyAdj = getMonthlyAdjustments(state, monthKey)
  const myAdj = monthlyAdj[myMemberId]
  const partnerAdj = monthlyAdj[partnerMemberId]

  // Handle Draw Chance
  const handleDrawChance = async () => {
    if (todayFortune) {
      toast(`${state.journey?.members[todayFortune.member]?.name ?? 'Người ấy'} đã mở Thẻ Khí Vận hôm nay. Mỗi ngày chỉ mở được 1 thẻ!`)
      return
    }
    if (todayChance) {
      if (iOpenedChanceToday) {
        toast('Hôm nay bạn đã mở thẻ cơ hội rồi.')
      } else {
        toast(`Hôm nay ${partnerMember?.name || 'Người ấy'} đã mở thẻ cơ hội rồi. (Bạn không bị mất lượt tháng)`)
      }
      return
    }
    if (chanceCount >= 5) {
      toast('Bạn đã dùng hết 5 lượt cơ hội tháng này.')
      return
    }

    setDrawing(true)
    setRevealModal({ open: true, type: 'chance', flipped: false, loading: true })
    try {
      const res = await run(repo.drawChance(myMemberId))
      if (res) {
        setRevealModal({
          open: true,
          type: 'chance',
          chance: res.event,
          flipped: false,
          loading: false,
        })
        setTimeout(() => {
          setRevealModal((prev) => ({ ...prev, flipped: true }))
          celebrate()
          toast(`Bạn chuyển -${vnd(res.event.amount)}, ${partnerMember?.name} nhận +${vnd(res.event.amount)}!`)
        }, 90)
      } else setRevealModal((prev) => ({ ...prev, open: false, loading: false }))
    } catch {
      setRevealModal((prev) => ({ ...prev, open: false, loading: false }))
    } finally {
      setDrawing(false)
    }
  }

  // Handle Draw Fortune
  const handleDrawFortune = async () => {
    if (anyCardOpenedToday) {
      const openerName = todayCardOpener ? state.journey?.members[todayCardOpener]?.name : null
      const cardName = todayChance ? 'Cơ Hội' : 'Khí Vận'
      toast(`${openerName ?? 'Hai bạn'} đã mở thẻ ${cardName} hôm nay. Mỗi ngày chỉ mở được 1 thẻ!`)
      return
    }
    if (fortuneCount >= 5) {
      toast('Bạn đã dùng hết 5 lượt khí vận tháng này.')
      return
    }

    setDrawing(true)
    setRevealModal({ open: true, type: 'fortune', flipped: false, loading: true })
    try {
      const res = await run(repo.drawFortune(myMemberId))
      if (res) {
        setRevealModal({
          open: true,
          type: 'fortune',
          fortune: res.card,
          flipped: false,
          loading: false,
        })
        setTimeout(() => {
          setRevealModal((prev) => ({ ...prev, flipped: true }))
          celebrate()
          toast(`Đã lưu ${res.card.name} vào túi đồ.`)
        }, 90)
      } else setRevealModal((prev) => ({ ...prev, open: false, loading: false }))
    } catch {
      setRevealModal((prev) => ({ ...prev, open: false, loading: false }))
    } finally {
      setDrawing(false)
    }
  }

  // Handle Activate Fortune Card
  const handleActivateCard = async () => {
    if (!activatingCard || usingFortuneCard) return
    if (!canUseFortuneCard) {
      toast('Chỉ sử dụng thẻ khi khoản góp của cả hai hôm nay vẫn đang chờ xác nhận 2/2.', 'error')
      return
    }
    const target = targetMember
    setUsingFortuneCard(true)
    try {
      const ok = await run(repo.useFortuneCard(activatingCard.id, myMemberId, target))
      if (ok) {
        const targetName = state.journey?.members[target]?.name ?? 'Người ấy'
        celebrate()
        toast(`Đã kích hoạt ${activatingCard.name} lên ${targetName}.`)
        setActivatingCard(null)
      }
    } finally {
      setUsingFortuneCard(false)
    }
  }

  const allChanceEvents = state.chanceEvents ?? []
  const allFortuneCards = state.fortuneCards ?? []

  return (
    <div
      className="relative min-h-[100dvh] overflow-hidden px-4 pb-[calc(108px+env(safe-area-inset-bottom))] text-white"
      style={{
        paddingTop: 'calc(14px + env(safe-area-inset-top, 0px))',
        backgroundColor: '#100b2b',
        backgroundImage: 'radial-gradient(circle at 8% 7%, rgba(124,58,237,.32), transparent 26%), radial-gradient(circle at 92% 26%, rgba(219,39,119,.2), transparent 24%), radial-gradient(circle at 12% 74%, rgba(99,102,241,.2), transparent 25%), linear-gradient(180deg,#100b2b 0%,#1b1240 54%,#21123e 100%)',
      }}
    >
      {/* Page Header */}
      <PageHeader
        title={<span className="!text-white">Cơ Hội & Khí Vận</span>}
        onBack={() => nav('/')}
        right={
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className="relative flex items-center gap-1.5 rounded-full border border-fuchsia-200/30 bg-white/10 px-3 py-1.5 text-xs font-black text-white shadow-[0_0_18px_rgba(192,132,252,.16)] backdrop-blur-md transition-transform active:scale-95"
          >
            <span>Túi đồ</span>
            {unusedCards.length > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-pink-500 px-1 text-[10px] font-black text-white">
                {unusedCards.length}
              </span>
            )}
          </button>
        }
      />

      <FadeInItem delay={0.025} y={14}>
        <section className="relative mt-3 overflow-hidden rounded-[32px] border border-fuchsia-200/35 bg-gradient-to-br from-[#271658] via-[#602bd0] to-[#bf267f] p-5 text-white shadow-[0_20px_48px_rgba(124,58,237,.38)]">
          <div aria-hidden className="absolute -right-8 -top-12 h-48 w-48 rounded-full border border-white/15" />
          <div aria-hidden className="absolute -right-1 -top-5 h-36 w-36 rounded-full border border-white/20" />
          <div aria-hidden className="absolute right-7 top-2 h-24 w-24 rounded-full border border-dashed border-white/25" />
          <div aria-hidden className="absolute right-[4.3rem] top-[3.35rem] h-10 w-10 rounded-full bg-gradient-to-br from-amber-200 to-pink-200 shadow-[0_0_28px_rgba(251,207,232,.75)]" />
          <div className="relative z-10 max-w-[75%]">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[9px] font-black uppercase tracking-[.17em] text-violet-100 backdrop-blur-sm"><Sparkles size={11} /> Vòng quay tháng {monthKey.slice(5)}</div>
            <h2 className="mt-3 text-[22px] font-black leading-tight tracking-tight">Mỗi ngày một bất ngờ</h2>
            <p className="mt-1.5 text-[11px] font-bold leading-relaxed text-white/80">Chọn vận may chung hoặc tích lũy thẻ chiến thuật cho riêng mình.</p>
          </div>
          <div className="relative z-10 mt-4 flex items-center gap-2">
            <div className="flex -space-x-2"><Avatar value={myMember?.avatar || 'girl'} size={27} className="ring-2 ring-white/80" /><Avatar value={partnerMember?.avatar || 'boy'} size={27} className="ring-2 ring-white/80" /></div>
            <p className="text-[10px] font-extrabold text-white/85">{myMember?.name} & {partnerMember?.name}</p>
          </div>
          <div className="absolute bottom-4 right-5 z-10 grid h-10 w-10 place-items-center rounded-2xl border border-white/20 bg-white/15 text-white shadow-lg backdrop-blur-md"><Sparkles size={19} /></div>
        </section>
      </FadeInItem>

      {/* Couple luck dashboard */}
      <FadeInItem delay={0.05} y={12}>
        <section className="relative mt-3 overflow-hidden rounded-[30px] border border-violet-200/20 bg-[#1c1540]/85 p-4 shadow-[0_16px_40px_rgba(0,0,0,.3)] backdrop-blur-xl">
          <div aria-hidden className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-sky-100/80 blur-2xl" />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex -space-x-2">
                <Avatar value={myMember?.avatar || 'girl'} size={38} className="ring-2 ring-white" />
                <Avatar value={partnerMember?.avatar || 'boy'} size={38} className="ring-2 ring-white" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[.16em] text-fuchsia-300">Trạm vận may</p>
                <h2 className="truncate text-sm font-black text-white">{myMember?.name} & {partnerMember?.name}</h2>
                <p className="text-[11px] font-bold text-violet-200/65">Tháng {monthKey.slice(5)} · tối đa 5 lượt mỗi loại</p>
              </div>
            </div>
            <div className="shrink-0 rounded-2xl border border-violet-200/20 bg-violet-300/10 px-3 py-2 text-center shadow-[0_0_22px_rgba(167,139,250,.12)]">
              <p className="text-[9px] font-black uppercase tracking-wide text-violet-200">Hôm nay</p>
              <p className="mt-0.5 text-[11px] font-black text-white">
                {anyCardOpenedToday ? 'Đã mở 1/1' : canOpenChanceCard ? 'Có thể mở' : 'Cần góp chờ 2/2'}
              </p>
            </div>
          </div>

          <div className="relative mt-4 rounded-[24px] border border-violet-200/15 bg-black/20 p-3.5 shadow-inner">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[.14em] text-violet-200">Ảnh hưởng số dư tháng này</p>
                <p className="mt-0.5 text-xs font-bold text-violet-100/60">Cơ Hội chia sẻ · Khí Vận là của bạn</p>
              </div>
              <span className="rounded-full border border-white/10 bg-white/10 px-2.5 py-1 text-[10px] font-black text-violet-100 shadow-sm">Đối xứng</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-2xl border border-emerald-200/15 bg-white/[.06] p-2.5 shadow-sm">
                <p className="truncate text-[10px] font-bold text-violet-100/60">Bạn · {myMember?.name}</p>
                <p className={`mt-0.5 text-base font-black tabular-nums ${myAdj.total > 0 ? 'text-emerald-300' : myAdj.total < 0 ? 'text-rose-300' : 'text-violet-100'}`}>
                  {myAdj.total > 0 ? `+${vnd(myAdj.total)}` : myAdj.total < 0 ? `-${vnd(Math.abs(myAdj.total))}` : '0đ'}
                </p>
              </div>
              <div className="rounded-2xl border border-pink-200/15 bg-white/[.06] p-2.5 shadow-sm">
                <p className="truncate text-[10px] font-bold text-violet-100/60">Người ấy · {partnerMember?.name}</p>
                <p className={`mt-0.5 text-base font-black tabular-nums ${partnerAdj.total > 0 ? 'text-emerald-300' : partnerAdj.total < 0 ? 'text-rose-300' : 'text-violet-100'}`}>
                  {partnerAdj.total > 0 ? `+${vnd(partnerAdj.total)}` : partnerAdj.total < 0 ? `-${vnd(Math.abs(partnerAdj.total))}` : '0đ'}
                </p>
              </div>
            </div>
          </div>

          <div className="relative mt-3 grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-amber-200/20 bg-gradient-to-br from-amber-300/10 to-orange-400/10 p-2.5 shadow-sm">
              <div className="flex items-center justify-between text-[11px] font-black text-amber-100"><span>Cơ Hội</span><span>{chanceCount}/5</span></div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-400 transition-all" style={{ width: `${(chanceCount / 5) * 100}%` }} /></div>
              <p className="mt-1 text-[10px] font-bold text-amber-100/65">{todayChance ? `Bạn ${todayMyChanceDelta < 0 ? 'chuyển' : 'nhận'} ${todayMyChanceDelta < 0 ? '−' : '+'}${vnd(Math.abs(todayMyChanceDelta))}` : todayFortune ? `${state.journey?.members[todayFortune.member]?.name} đã chọn Khí Vận` : 'Chọn 1 trong 2 thẻ mỗi ngày'}</p>
            </div>
            <div className="rounded-2xl border border-violet-200/20 bg-gradient-to-br from-violet-400/15 to-pink-400/10 p-2.5 shadow-sm">
              <div className="flex items-center justify-between text-[11px] font-black text-violet-100"><span>Khí Vận</span><span>{fortuneCount}/5</span></div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-violet-400 to-pink-400 transition-all" style={{ width: `${(fortuneCount / 5) * 100}%` }} /></div>
              <p className="mt-1 text-[10px] font-bold text-violet-100/65">{todayFortune ? (todayFortune.member === myMemberId ? 'Bạn đã rút hôm nay' : `${partnerMember?.name} đã rút hôm nay`) : todayChance ? 'Đã dùng lượt mở thẻ hôm nay' : 'Chọn 1 trong 2 thẻ mỗi ngày'}</p>
            </div>
          </div>
        </section>
      </FadeInItem>
      {/* 2. Mode Tabs */}
      <div className="mx-auto mt-4 grid max-w-[360px] grid-cols-3 gap-1 rounded-full border border-white/15 bg-[#21183f]/90 p-1 shadow-[0_8px_24px_rgba(0,0,0,.24)] backdrop-blur-md">
        <button
          type="button"
          onClick={() => setActiveTab('draw')}
          className={`flex-1 rounded-full py-2 px-1 text-[11.5px] font-black transition-all whitespace-nowrap text-center ${
            activeTab === 'draw'
              ? 'bg-gradient-to-r from-indigo-600 via-violet-600 to-pink-500 text-white shadow-md'
              : 'text-violet-100/65 hover:text-white'
          }`}
        >
          Bốc thẻ
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('inventory')}
          className={`relative flex-1 rounded-full py-2 px-1 text-[11.5px] font-black transition-all whitespace-nowrap text-center ${
            activeTab === 'inventory'
              ? 'bg-gradient-to-r from-indigo-600 via-violet-600 to-pink-500 text-white shadow-md'
              : 'text-violet-100/65 hover:text-white'
          }`}
        >
          Túi đồ ({unusedCards.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex-1 rounded-full py-2 px-1 text-[11.5px] font-black transition-all whitespace-nowrap text-center ${
            activeTab === 'history'
              ? 'bg-gradient-to-r from-indigo-600 via-violet-600 to-pink-500 text-white shadow-md'
              : 'text-violet-100/65 hover:text-white'
          }`}
        >
          Nhật ký
        </button>
      </div>

      {/* Two side-by-side luck cards */}
      {activeTab === 'draw' && (
        <div className="mt-4 space-y-3">
          <div className="px-1">
            <p className="text-[10px] font-black uppercase tracking-[.16em] text-fuchsia-300">Chọn một lối chơi</p>
            <p className="mt-0.5 text-xs font-bold text-violet-100/65">Mỗi ngày đôi mình mở một thẻ: Cơ Hội hoặc Khí Vận. Cơ Hội cần hai khoản góp chờ xác nhận 2/2.</p>
          </div>

          {!canOpenChanceCard && !anyCardOpenedToday && (
            <div className="flex items-start gap-2 rounded-2xl border border-amber-200/20 bg-amber-300/10 px-3 py-2.5 text-[11px] font-extrabold leading-relaxed text-amber-100">
              <Lock size={15} className="mt-0.5 shrink-0" />
              <span>Cơ Hội sẽ mở khi có kết quả hôm nay và khoản góp của mỗi người vẫn đang chờ xác nhận 2/2.</span>
            </div>
          )}

          <div className="grid grid-cols-2 items-stretch gap-3">
            <FadeInItem delay={0.08} y={12} className="h-full">
              <section className="flex h-full min-h-[330px] flex-col overflow-hidden rounded-[26px] border border-amber-200/25 bg-gradient-to-b from-[#2d1b45] to-[#1b1538] shadow-[0_14px_32px_rgba(249,115,22,.16)]">
                <div className="relative overflow-hidden bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500 p-3.5 text-white">
                  <div aria-hidden className="absolute -right-5 -top-8 h-24 w-24 rounded-full border border-white/25" />
                  <div className="relative flex items-center justify-between gap-1">
                    <span className="rounded-full border border-white/25 bg-white/15 px-2 py-0.5 text-[8px] font-black uppercase tracking-wider">CHANCE</span>
                    <Sparkles size={17} className="text-white/90" />
                  </div>
                  <h3 className="relative mt-2 text-[15px] font-black leading-tight">Thẻ Cơ Hội</h3>
                  <p className="relative mt-0.5 text-[9px] font-bold text-white/85">Lượt chung của đôi mình</p>
                </div>

                <div className="flex flex-1 flex-col p-3">
                  <p className="text-[10px] font-bold leading-relaxed text-violet-100/70">Chuyển một phần khoản random hôm nay của bạn cho người yêu.</p>
                  <div className="mt-2.5 rounded-2xl border border-amber-200/15 bg-gradient-to-br from-amber-300/10 to-orange-400/10 p-2 text-center">
                    <p className="text-[8px] font-black uppercase tracking-wide text-amber-200">Chuyển trong khoản góp hôm nay</p>
                    <p className="mt-0.5 text-[13px] font-black tabular-nums text-amber-100">Bạn − · Người ấy + 100.000đ</p>
                  </div>
                  {todayChance && (
                    <p className="mt-2 rounded-xl border border-white/10 bg-white/10 px-2 py-1.5 text-[9px] font-extrabold leading-relaxed text-white/80 shadow-sm">
                      {`Bạn ${todayMyChanceDelta < 0 ? 'chuyển' : 'nhận'} ${todayMyChanceDelta < 0 ? '−' : '+'}${vnd(Math.abs(todayMyChanceDelta))}`}
                    </p>
                  )}
                  <div className="mt-auto pt-3">
                    <div className="mb-1.5 flex items-center justify-between text-[9px] font-black text-violet-100/55"><span>Lượt tháng</span><span>{chanceCount}/5</span></div>
                    <div className="mb-2.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-400" style={{ width: `${Math.min(100, chanceCount / 5 * 100)}%` }} /></div>
                    <button type="button" disabled={drawing || !canOpenChanceCard || anyCardOpenedToday || chanceCount >= 5} onClick={handleDrawChance} className="w-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-2 py-2.5 text-[10px] font-black text-white shadow-[0_4px_16px_rgba(249,115,22,.32)] transition-transform active:scale-95 disabled:cursor-not-allowed disabled:from-slate-600 disabled:to-slate-700 disabled:shadow-none">
                      {drawing ? 'Đang mở…' : anyCardOpenedToday ? 'Đã mở 1/1 hôm nay' : chanceCount >= 5 ? 'Hết lượt tháng' : !canOpenChanceCard ? 'Cần góp chờ 2/2' : 'Mở Cơ Hội'}
                    </button>
                  </div>
                </div>
              </section>
            </FadeInItem>

            <FadeInItem delay={0.13} y={12} className="h-full">
              <section className="flex h-full min-h-[330px] flex-col overflow-hidden rounded-[26px] border border-violet-200/25 bg-gradient-to-b from-[#2b1a55] to-[#1b1538] shadow-[0_14px_32px_rgba(139,92,246,.2)]">
                <div className="relative overflow-hidden bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 p-3.5 text-white">
                  <div aria-hidden className="absolute -right-5 -top-8 h-24 w-24 rounded-full border border-white/25" />
                  <div className="relative flex items-center justify-between gap-1">
                    <span className="rounded-full border border-white/25 bg-white/15 px-2 py-0.5 text-[8px] font-black uppercase tracking-wider">FORTUNE</span>
                    <Package size={17} className="text-white/90" />
                  </div>
                  <h3 className="relative mt-2 text-[15px] font-black leading-tight">Thẻ Khí Vận</h3>
                  <p className="relative mt-0.5 text-[9px] font-bold text-white/85">Chiến thuật riêng của bạn</p>
                </div>

                <div className="flex flex-1 flex-col p-3">
                  <p className="text-[10px] font-bold leading-relaxed text-violet-100/70">Rút thẻ để dành, chọn lúc phù hợp để kích hoạt.</p>
                  <div className="mt-2.5 min-h-[54px] rounded-2xl border border-violet-200/15 bg-gradient-to-br from-violet-300/10 to-pink-300/10 p-2 text-center">
                    <p className="text-[8px] font-black uppercase tracking-wide text-violet-200">Có thể nhận</p>
                    <p className="mt-0.5 text-[10px] font-black leading-relaxed text-violet-100">Đòn bẩy · Hoán đổi · Đặc quyền</p>
                  </div>
                  {myFortuneToday && (
                    <p className="mt-2 rounded-xl border border-emerald-200/15 bg-emerald-300/10 px-2 py-1.5 text-[9px] font-extrabold leading-relaxed text-emerald-100">Bạn đã rút thẻ hôm nay.</p>
                  )}
                  <div className="mt-auto pt-3">
                    <div className="mb-1.5 flex items-center justify-between text-[9px] font-black text-violet-100/55"><span>Lượt tháng</span><span>{fortuneCount}/5</span></div>
                    <div className="mb-2.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-400" style={{ width: `${Math.min(100, fortuneCount / 5 * 100)}%` }} /></div>
                    <button type="button" disabled={drawing || anyCardOpenedToday || fortuneCount >= 5} onClick={handleDrawFortune} className="w-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 px-2 py-2.5 text-[10px] font-black text-white shadow-[0_4px_16px_rgba(139,92,246,.3)] transition-transform active:scale-95 disabled:cursor-not-allowed disabled:from-slate-600 disabled:to-slate-700 disabled:shadow-none">
                      {drawing ? 'Đang rút…' : anyCardOpenedToday ? 'Đã mở 1/1 hôm nay' : fortuneCount >= 5 ? 'Hết lượt tháng' : 'Rút Khí Vận'}
                    </button>
                  </div>
                </div>
              </section>
            </FadeInItem>
          </div>

          <div className="rounded-[22px] border border-violet-200/15 bg-[#21183f]/80 p-3 text-[10px] font-bold leading-relaxed text-violet-100/65 shadow-sm">
            <p className="font-black text-violet-100">Luật mở thẻ</p>
            <p className="mt-0.5">Mỗi ngày hai bạn chỉ mở một thẻ tổng cộng: Cơ Hội hoặc Khí Vận. Cơ Hội cần cả hai khoản góp hôm nay chờ xác nhận 2/2. Thẻ Khí Vận đã có trong túi vẫn dùng theo điều kiện 2/2.</p>
          </div>
        </div>
      )}
      {/* 4. Tab Túi Khí Vận (Inventory) */}
      {activeTab === 'inventory' && (
        <div className="mt-4 space-y-3.5">
          {/* Inventory Sub-filters */}
          <div className="flex gap-2">
            {[
              { id: 'unused', label: `Chưa dùng (${unusedCards.length})` },
              { id: 'used', label: `Đã dùng (${usedCards.length})` },
              { id: 'all', label: `Tất cả (${allMyCards.length})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setInventoryFilter(f.id as any)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-black transition-all ${
                  inventoryFilter === f.id
                    ? 'bg-purple-700 text-white shadow-sm'
                    : 'bg-white/[.06] text-violet-100/65 border border-white/10 hover:bg-white/10'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {!canUseFortuneCard && (
            <div className="flex items-start gap-2 rounded-2xl border border-violet-200/20 bg-violet-300/10 px-3 py-2.5 text-[11px] font-extrabold leading-relaxed text-violet-100">
              <Lock size={15} className="mt-0.5 shrink-0" />
              <span>Chỉ sử dụng thẻ khi khoản góp của cả hai hôm nay vẫn đang chờ xác nhận 2/2. Bạn vẫn có thể rút và cất thẻ trước.</span>
            </div>
          )}

          {displayedCards.length === 0 ? (
            <div className="mt-8 flex flex-col items-center justify-center rounded-[28px] border border-dashed border-violet-200/25 bg-[#21183f]/75 p-8 text-center shadow-[0_12px_32px_rgba(0,0,0,.22)]">
              <Package size={36} className="text-violet-300" />
              <h4 className="mt-3 text-sm font-black text-white">Túi đồ trống</h4>
              <p className="mt-1 max-w-[240px] text-xs font-bold text-violet-100/60">
                {inventoryFilter === 'unused'
                  ? 'Bạn chưa có Thẻ Khí Vận nào trong giỏ. Hãy bốc thẻ để tích lũy vật phẩm nhé.'
                  : 'Không có thẻ nào trong mục này.'}
              </p>
              {inventoryFilter === 'unused' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('draw')}
                  className="mt-3 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-4 py-2 text-xs font-black text-white shadow-sm active:scale-95"
                >
                  Bốc thẻ ngay
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedCards.map((card) => (
                <div
                  key={card.id}
                  className={`overflow-hidden rounded-[24px] border p-3.5 shadow-[0_10px_28px_rgba(0,0,0,.18)] transition-all ${
                    card.used
                      ? 'border-white/10 bg-white/[.04] opacity-55'
                      : 'border-violet-200/20 bg-gradient-to-br from-[#2b1b55] to-[#211638] shadow-[0_0_24px_rgba(124,58,237,.1)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-gradient-to-br from-violet-400/30 to-pink-400/20 text-2xl shadow-inner">
                        {card.icon}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-sm font-black text-white">{card.name}</h4>
                          {card.multiplier && (
                            <span className="rounded-full border border-amber-200/20 bg-amber-300/10 px-2 py-0.2 text-[10px] font-black text-amber-100">
                              x{card.multiplier}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs font-bold text-violet-100/65">{card.description}</p>
                        <p className="mt-1 text-[10px] font-semibold text-violet-200/45">
                          Thu thập: {card.date}
                          {card.used && card.usedAt && (
                            <span className="ml-1 text-emerald-300">· Đã dùng {fmtDateTime(card.usedAt)}</span>
                          )}
                        </p>
                      </div>
                    </div>

                    {!card.used && (
                      <button
                        type="button"
                        disabled={!canUseFortuneCard || usingFortuneCard}
                        title={!canUseFortuneCard ? 'Cả hai khoản góp hôm nay cần vẫn đang chờ xác nhận 2/2' : undefined}
                        onClick={() => {
                          setActivatingCard(card)
                          setTargetMember(myMemberId === 'a' ? 'b' : 'a')
                        }}
                        className="shrink-0 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-3.5 py-1.5 text-xs font-black text-white shadow-[0_0_18px_rgba(217,70,239,.25)] transition-transform active:scale-95 disabled:cursor-not-allowed disabled:from-slate-600 disabled:to-slate-700 disabled:shadow-none"
                      >
                        {canUseFortuneCard ? 'Sử dụng' : 'Chờ 2/2'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. Tab Nhật Ký (History) */}
      {activeTab === 'history' && (
        <div className="mt-4 space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wider text-violet-200">
            Lịch sử bốc thẻ & kích hoạt
          </h4>

          {allChanceEvents.length === 0 && allFortuneCards.length === 0 ? (
            <div className="rounded-[24px] border border-dashed border-violet-200/25 bg-[#21183f]/75 p-8 text-center text-xs font-bold text-violet-100/60">
              Chưa có lịch sử bốc bài nào. Hãy mở bát ngay hôm nay!
            </div>
          ) : (
            <div className="space-y-2">
              {[
                ...allChanceEvents.map((e) => ({
                  type: 'chance' as const,
                  id: e.id,
                  at: e.createdAt,
                  member: e.member,
                  partner: e.partner,
                  title: e.title,
                  desc: e.description,
                  amount: chanceDeltaFor(e, e.member),
                })),
                ...allFortuneCards.map((f) => ({
                  type: 'fortune' as const,
                  id: f.id,
                  at: f.acquiredAt,
                  member: f.member,
                  title: f.name,
                  desc: f.description,
                  used: f.used,
                  usedAt: f.usedAt,
                })),
              ]
                .sort((a, b) => b.at.localeCompare(a.at))
                .slice(0, 30)
                .map((item) => {
                  const m = state.journey?.members[item.member]
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-violet-200/15 bg-[#251a45]/90 p-3 shadow-[0_8px_24px_rgba(0,0,0,.2)]"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <Avatar value={m?.avatar || 'girl'} size={32} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-black text-white truncate">{m?.name}</span>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.2 text-[10px] font-black ${
                                item.type === 'chance'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-purple-100 text-purple-800'
                              }`}
                            >
                              {item.type === 'chance' ? 'Cơ Hội' : 'Khí Vận'}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs font-bold text-violet-100/70">{item.desc || item.title}</p>
                          <p className="mt-0.5 text-[10px] text-violet-200/40">{fmtDateTime(item.at)}</p>
                        </div>
                      </div>

                      {item.type === 'chance' && item.amount !== undefined && (
                        <div className="shrink-0 text-right whitespace-nowrap">
                          <span className={`block text-xs font-black ${item.amount < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>{item.amount < 0 ? '−' : '+'}{vnd(Math.abs(item.amount))}</span>
                          <span className="block text-[10px] font-bold text-rose-500 whitespace-nowrap">
                            {item.amount < 0 ? 'Người yêu +' : 'Người yêu −'}{vnd(Math.abs(item.amount))}
                          </span>
                        </div>
                      )}

                      {item.type === 'fortune' && (
                        <div className="shrink-0 text-right whitespace-nowrap">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-black ${
                              item.used ? 'bg-white/10 text-violet-100/45' : 'bg-emerald-300/15 text-emerald-200'
                            }`}
                          >
                            {item.used ? 'Đã dùng' : 'Trong túi'}
                          </span>
                        </div>
                      )}
                    </div>
                  )
                })}
            </div>
          )}
        </div>
      )}

      {/* Game-style instant reveal */}
      <AnimatePresence>
        {revealModal.open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-[#100b2b]/90 p-4 backdrop-blur-lg"
            style={{ backgroundImage: 'radial-gradient(circle at 50% 36%, rgba(124,58,237,.42), transparent 42%), radial-gradient(circle at 12% 85%, rgba(236,72,153,.25), transparent 32%)' }}
          >
            <div aria-hidden className="pointer-events-none absolute left-[12%] top-[13%] h-1 w-1 rounded-full bg-white shadow-[0_0_12px_4px_rgba(255,255,255,.7)]" />
            <div aria-hidden className="pointer-events-none absolute right-[17%] top-[22%] h-1.5 w-1.5 rounded-full bg-amber-200 shadow-[0_0_14px_5px_rgba(253,230,138,.65)]" />
            <div aria-hidden className="pointer-events-none absolute bottom-[18%] left-[24%] h-1.5 w-1.5 rounded-full bg-pink-200 shadow-[0_0_14px_5px_rgba(251,207,232,.65)]" />
            <div className="relative w-full max-w-[350px]">
              <div className="absolute -inset-3 rounded-[38px] bg-gradient-to-br from-amber-300/30 via-fuchsia-400/25 to-indigo-400/30 blur-xl" />
              <div
                className="relative h-[455px] w-full"
              >
                {/* Animated card back while the result is being prepared */}
                <div
                  className="absolute inset-0 flex flex-col items-center overflow-hidden rounded-[32px] border border-white/70 p-5 text-white shadow-[0_24px_80px_rgba(0,0,0,.45)]"
                  style={{
                    background: revealModal.type === 'chance' ? 'linear-gradient(145deg,#7c2d12 0%,#ea580c 45%,#fbbf24 100%)' : 'linear-gradient(145deg,#312e81 0%,#7c3aed 48%,#ec4899 100%)',
                    opacity: revealModal.flipped ? 0 : 1,
                    transform: revealModal.flipped ? 'scale(.78) rotate(-7deg)' : 'scale(1) rotate(0deg)',
                    zIndex: revealModal.flipped ? 0 : 2,
                    pointerEvents: revealModal.flipped ? 'none' : 'auto',
                    transition: 'opacity 260ms ease, transform 480ms cubic-bezier(.2,.75,.25,1)',
                  }}
                >
                  <div aria-hidden className="absolute inset-2 rounded-[26px] border border-white/35" />
                  <div aria-hidden className="absolute -right-12 -top-12 h-48 w-48 rounded-full border border-white/20" />
                  <div aria-hidden className="absolute -bottom-16 -left-14 h-52 w-52 rounded-full border border-white/15" />
                  <div className="relative z-10 flex w-full items-center justify-between text-[9px] font-black uppercase tracking-[.2em] text-white/80">
                    <span>Piggy Duo</span><span>{revealModal.type === 'chance' ? 'Chance Drop' : 'Fortune Drop'}</span>
                  </div>
                  <div className="relative z-10 my-auto flex flex-col items-center">
                    <motion.div
                      animate={revealModal.loading ? { rotate: [0, 8, -8, 0], scale: [1, 1.06, 1] } : { rotate: 0, scale: [1, 1.08, 1] }}
                      transition={revealModal.loading ? { duration: 1.25, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.5 }}
                      className="grid h-28 w-28 place-items-center rounded-[34px] border border-white/40 bg-white/15 shadow-[inset_0_1px_20px_rgba(255,255,255,.25),0_12px_35px_rgba(0,0,0,.18)] backdrop-blur-md"
                    >
                      <Sparkles size={52} strokeWidth={1.8} className="drop-shadow-lg" />
                    </motion.div>
                    <h3 className="mt-7 text-2xl font-black tracking-wide">{revealModal.loading ? 'Đang xào thẻ…' : 'Lật mở!'}</h3>
                    <p className="mt-2 text-center text-xs font-bold text-white/80">{revealModal.loading ? 'Vận may đang tìm đúng chủ nhân' : 'Kết quả đã sẵn sàng'}</p>
                    <div className="mt-5 flex gap-1.5">
                      {[0, 1, 2].map((i) => <motion.span key={i} animate={revealModal.loading ? { y: [0, -6, 0], opacity: [.45, 1, .45] } : { opacity: 1 }} transition={{ duration: .8, delay: i * .14, repeat: revealModal.loading ? Infinity : 0 }} className="h-1.5 w-1.5 rounded-full bg-white" />)}
                    </div>
                  </div>
                  <p className="relative z-10 w-full text-center text-[9px] font-black uppercase tracking-[.22em] text-white/65">Chạm vào vận may của hai bạn</p>
                </div>

                {/* Prize card */}
                <div
                  className="absolute inset-0 flex flex-col overflow-hidden rounded-[32px] border border-white/80 p-5 text-center text-white shadow-[0_24px_80px_rgba(0,0,0,.45)]"
                  style={{
                    background: revealModal.type === 'chance' ? 'linear-gradient(150deg,#fbbf24 0%,#f97316 48%,#e11d48 100%)' : 'linear-gradient(150deg,#6366f1 0%,#9333ea 48%,#db2777 100%)',
                    opacity: revealModal.flipped ? 1 : 0,
                    transform: revealModal.flipped ? 'scale(1) rotate(0deg)' : 'scale(.82) rotate(7deg)',
                    zIndex: revealModal.flipped ? 2 : 0,
                    pointerEvents: revealModal.flipped ? 'auto' : 'none',
                    transition: 'opacity 320ms ease 100ms, transform 500ms cubic-bezier(.2,.75,.25,1)',
                  }}
                >
                  <div aria-hidden className="absolute inset-2 rounded-[25px] border border-white/35" />
                  <div aria-hidden className="absolute -right-12 -top-12 h-44 w-44 rounded-full border border-white/20" />
                  <div className="relative z-10 flex items-center justify-between text-[9px] font-black uppercase tracking-[.18em] text-white/80">
                    <span>{revealModal.type === 'chance' ? 'Vận may gọi tên' : 'Thẻ chiến thuật'}</span><span>Tháng {monthKey.slice(5)}</span>
                  </div>
                  {revealModal.type === 'chance' && revealModal.chance && (
                    <div className="relative z-10 my-auto">
                      <p className="text-xs font-black uppercase tracking-[.18em] text-white/80">Bạn chuyển cho người yêu</p>
                      <h2 className="mt-2 text-[42px] font-black leading-none tabular-nums drop-shadow-lg">−{vnd(revealModal.chance.amount)}</h2>
                      <div className="mx-auto mt-3 h-1 w-12 rounded-full bg-white/70" />
                      <h3 className="mt-3 text-base font-black leading-tight">{revealModal.chance.title}</h3>
                      <p className="mt-2 text-[11px] font-bold leading-relaxed text-white/90">{revealModal.chance.description}</p>
                      <div className="mt-4 rounded-2xl border border-white/25 bg-black/15 px-3 py-2 text-[10px] font-black text-white/90 backdrop-blur-sm">{partnerMember?.name} được cộng +{vnd(revealModal.chance.amount)}</div>
                    </div>
                  )}
                  {revealModal.type === 'fortune' && revealModal.fortune && (
                    <div className="relative z-10 my-auto">
                      <div className="mx-auto grid h-20 w-20 place-items-center rounded-[26px] border border-white/35 bg-white/15 text-5xl shadow-lg backdrop-blur-sm">{revealModal.fortune.icon}</div>
                      <p className="mt-4 text-[9px] font-black uppercase tracking-[.2em] text-white/80">Thẻ mới nhận</p>
                      <h2 className="mt-1 text-xl font-black leading-tight">{revealModal.fortune.name}</h2>
                      <p className="mt-2 text-[11px] font-bold leading-relaxed text-white/90">{revealModal.fortune.description}</p>
                      <div className="mt-4 inline-flex rounded-full border border-white/25 bg-white/15 px-3 py-1.5 text-[10px] font-black backdrop-blur-sm">Đã thêm vào túi thẻ</div>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRevealModal((prev) => ({ ...prev, open: false }))
                      if (revealModal.type === 'fortune') setActiveTab('inventory')
                    }}
                    className="relative z-10 mt-auto w-full rounded-full border-0 bg-white py-3 text-xs font-black text-[#24144e] shadow-[0_8px_22px_rgba(38,17,79,.25)] transition-transform active:scale-95"
                  >
                    {revealModal.type === 'fortune' ? 'Mở túi thẻ' : 'Nhận vận may'}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* 7. USE FORTUNE CARD MODAL */}
      <Modal
        open={Boolean(activatingCard)}
        onClose={() => { if (!usingFortuneCard) setActivatingCard(null) }}
        title="Kích hoạt thẻ"
        dark
      >
        {activatingCard && (
          <div className="p-4">
            <div className="rounded-2xl border border-violet-200/20 bg-white/[.06] p-3.5">
              <h4 className="text-sm font-black text-violet-50">{activatingCard.name}</h4>
              <p className="mt-0.5 text-xs font-bold text-violet-100/65">{activatingCard.description}</p>
            </div>

            {!canUseFortuneCard && (
              <p className="mt-3 rounded-2xl border border-amber-200/20 bg-amber-300/10 p-3 text-[11px] font-bold leading-relaxed text-amber-100">
                Chưa thể sử dụng: khoản góp của cả hai người trong ngày phải vẫn ở trạng thái chờ xác nhận 2/2.
              </p>
            )}

            <div className="mt-4">
              <label className="block text-xs font-black text-violet-100">Chọn người áp dụng:</label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={usingFortuneCard}
                  onClick={() => setTargetMember(myMemberId === 'a' ? 'b' : 'a')}
                  className={`flex items-center gap-2.5 rounded-2xl border-2 p-3 text-left transition-all disabled:cursor-wait disabled:opacity-60 ${
                    targetMember !== myMemberId
                      ? 'border-fuchsia-300/60 bg-violet-300/15 text-white font-black shadow-[0_0_20px_rgba(217,70,239,.13)]'
                      : 'border-white/10 bg-white/[.04] text-violet-100/65 font-bold'
                  }`}
                >
                  <Avatar value={partnerMember?.avatar || 'boy'} size={32} />
                  <div>
                    <p className="text-xs font-black">{partnerMember?.name ?? 'Người ấy'}</p>
                    <p className="text-[10px] text-violet-200/50">Đối phương</p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={usingFortuneCard}
                  onClick={() => setTargetMember(myMemberId)}
                  className={`flex items-center gap-2.5 rounded-2xl border-2 p-3 text-left transition-all disabled:cursor-wait disabled:opacity-60 ${
                    targetMember === myMemberId
                      ? 'border-fuchsia-300/60 bg-violet-300/15 text-white font-black shadow-[0_0_20px_rgba(217,70,239,.13)]'
                      : 'border-white/10 bg-white/[.04] text-violet-100/65 font-bold'
                  }`}
                >
                  <Avatar value={myMember?.avatar || 'girl'} size={32} />
                  <div>
                    <p className="text-xs font-black">{myMember?.name ?? 'Bản thân'}</p>
                    <p className="text-[10px] text-violet-200/50">Bản thân mình</p>
                  </div>
                </button>
              </div>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={usingFortuneCard}
                onClick={() => setActivatingCard(null)}
                className="flex-1 rounded-full border border-white/15 bg-white/[.06] py-3 text-xs font-black text-violet-100 hover:bg-white/10 active:scale-95 transition-all disabled:cursor-wait disabled:opacity-40"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!canUseFortuneCard || usingFortuneCard}
                onClick={handleActivateCard}
                className="flex-1 rounded-full border-0 bg-gradient-to-r from-violet-500 to-fuchsia-500 py-3 text-xs font-black text-white shadow-[0_0_22px_rgba(217,70,239,.25)] transition-all hover:brightness-105 active:scale-95 disabled:cursor-not-allowed disabled:from-slate-600 disabled:to-slate-700 disabled:shadow-none"
              >
                {usingFortuneCard ? 'Đang xử lý…' : canUseFortuneCard ? 'Xác nhận dùng' : 'Chờ khoản góp 2/2'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
