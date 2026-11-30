import { AnimatePresence, motion } from 'framer-motion'
import {
  CheckCircle2,
  Coins,
  History,
  Lock,
  Package,
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar, FadeInItem, Modal, PageHeader } from '@/components/ui'
import { fmtDateTime, vnd } from '@/domain/format'
import { getMonthlyAdjustments } from '@/domain/stats'
import type { ChanceEvent, FortuneCard, MemberId } from '@/domain/types'
import { useStore } from '@/hooks/useStore'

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
  }>({ open: false, type: 'chance', flipped: false })

  const [activatingCard, setActivatingCard] = useState<FortuneCard | null>(null)
  const [targetMember, setTargetMember] = useState<MemberId>('b')
  const [inventoryFilter, setInventoryFilter] = useState<'unused' | 'used' | 'all'>('unused')

  const monthKey = today.slice(0, 7) // 'YYYY-MM'
  const myChanceEvents = (state.chanceEvents ?? []).filter((e) => e.member === myMemberId && e.date.startsWith(monthKey))
  const myFortuneCards = (state.fortuneCards ?? []).filter((c) => c.member === myMemberId && c.date.startsWith(monthKey))

  const chanceCount = myChanceEvents.length
  const fortuneCount = myFortuneCards.length

  // Rule: Only 1 person in the couple can open Chance per day!
  const todayChance = (state.chanceEvents ?? []).find((e) => e.date === today)
  const iOpenedChanceToday = !!todayChance && todayChance.member === myMemberId
  const partnerOpenedChanceToday = !!todayChance && todayChance.member === partnerMemberId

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
    if (todayChance) {
      if (iOpenedChanceToday) {
        toast('Hôm nay bạn đã mở Thẻ Cơ Hội rồi! 🎲')
      } else {
        toast(`Hôm nay ${partnerMember?.name || 'Người ấy'} đã mở Thẻ Cơ Hội rồi! (Bạn không bị mất lượt tháng)`)
      }
      return
    }
    if (chanceCount >= 5) {
      toast('Bạn đã dùng hết 5 lượt Cơ Hội của tháng này rồi! 🎲')
      return
    }

    setDrawing(true)
    try {
      const res = await run(repo.drawChance(myMemberId))
      if (res) {
        setRevealModal({
          open: true,
          type: 'chance',
          chance: res.event,
          flipped: false,
        })
        setTimeout(() => {
          setRevealModal((prev) => ({ ...prev, flipped: true }))
          celebrate(['🎲', '✨', '🪙', '🎉'])
          toast(`Bạn nhận +${vnd(res.event.amount)}, đối xứng trừ -${vnd(res.event.amount)} cho ${partnerMember?.name}!`)
        }, 550)
      }
    } finally {
      setDrawing(false)
    }
  }

  // Handle Draw Fortune
  const handleDrawFortune = async () => {
    if (myFortuneToday) {
      toast('Hôm nay bạn đã rút Thẻ Khí Vận rồi, ngày mai quay lại nhé! ⏳')
      return
    }
    if (fortuneCount >= 5) {
      toast('Bạn đã dùng hết 5 lượt Khí Vận của tháng này rồi! 🔮')
      return
    }

    setDrawing(true)
    try {
      const res = await run(repo.drawFortune(myMemberId))
      if (res) {
        setRevealModal({
          open: true,
          type: 'fortune',
          fortune: res.card,
          flipped: false,
        })
        setTimeout(() => {
          setRevealModal((prev) => ({ ...prev, flipped: true }))
          celebrate(['🔮', '✨', '⚡', '🌟'])
          toast(`Thu thập: ${res.card.name} vào Túi đồ! 🎒`)
        }, 550)
      }
    } finally {
      setDrawing(false)
    }
  }

  // Handle Activate Fortune Card
  const handleActivateCard = async () => {
    if (!activatingCard) return
    const target = targetMember
    const ok = await run(repo.useFortuneCard(activatingCard.id, myMemberId, target))
    if (ok) {
      const targetName = state.journey?.members[target]?.name ?? 'Người ấy'
      celebrate(['⚡', '🌟', '💖'])
      toast(`Đã kích hoạt ${activatingCard.name} lên ${targetName}!`)
      setActivatingCard(null)
    }
  }

  const allChanceEvents = state.chanceEvents ?? []
  const allFortuneCards = state.fortuneCards ?? []

  return (
    <div
      className="min-h-[100dvh] px-4 pb-[calc(108px+env(safe-area-inset-bottom))]"
      style={{
        paddingTop: 'calc(14px + env(safe-area-inset-top, 0px))',
        background: 'linear-gradient(180deg, #fae8ff 0%, #fdf2f8 35%, #fde8f1 70%, #fff1f2 100%)',
      }}
    >
      {/* Page Header */}
      <PageHeader
        title="Cơ Hội & Khí Vận 🔮"
        onBack={() => nav('/')}
        right={
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className="relative flex items-center gap-1.5 rounded-full border border-purple-200 bg-white/90 px-3 py-1.5 text-xs font-black text-purple-700 shadow-sm active:scale-95 transition-transform"
          >
            <Package size={14} className="text-purple-600" />
            <span>Túi đồ</span>
            {unusedCards.length > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-pink-500 px-1 text-[10px] font-black text-white">
                {unusedCards.length}
              </span>
            )}
          </button>
        }
      />

      {/* 1. Member Status & Quota Overview (Synchronized with App Style) */}
      <FadeInItem delay={0.05} y={12}>
        <div className="mt-3.5 overflow-hidden rounded-[26px] border-2 border-white bg-white/90 p-4 shadow-[0_10px_25px_rgba(217,70,239,0.12)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <Avatar value={myMember?.avatar || 'girl'} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-black text-[#1e1b4b] truncate">{myMember?.name}</h3>
                  <span className="shrink-0 rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-black text-purple-700">
                    Tháng {monthKey.split('-')[1]}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] font-bold text-slate-500 truncate">
                  {iOpenedChanceToday ? (
                    <span className="text-emerald-600 font-extrabold inline-flex items-center gap-1">
                      <CheckCircle2 size={13} className="shrink-0" /> Đã mở Cơ Hội (+{vnd(todayChance.amount)})
                    </span>
                  ) : partnerOpenedChanceToday ? (
                    <span className="text-amber-700 font-extrabold inline-flex items-center gap-1">
                      <Lock size={13} className="shrink-0" /> {partnerMember?.name} đã mở (+{vnd(todayChance.amount)})
                    </span>
                  ) : (
                    <span className="text-purple-600 font-extrabold inline-flex items-center gap-1">
                      <Sparkles size={13} className="shrink-0" /> Thẻ hôm nay đang chờ mở!
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="shrink-0">
              <span className="inline-block whitespace-nowrap rounded-full bg-gradient-to-r from-purple-50 to-pink-50 px-2.5 py-1 text-[11px] font-black text-purple-900 border border-purple-100/80 shadow-xs">
                1 ngày / 1 thẻ
              </span>
            </div>
          </div>

          {/* Quota Progress Trackers */}
          <div className="mt-3.5 grid grid-cols-2 gap-2.5 border-t border-purple-100/70 pt-3">
            <div className="rounded-2xl bg-amber-50/80 p-2.5 border border-amber-200/60">
              <div className="flex items-center justify-between text-[11px] font-black text-amber-900">
                <span className="flex items-center gap-1">🎲 Thẻ Cơ Hội</span>
                <span>{chanceCount}/5</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-amber-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-300"
                  style={{ width: `${(chanceCount / 5) * 100}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] font-bold text-amber-700">
                {5 - chanceCount > 0 ? `Còn ${5 - chanceCount} lần tháng này` : 'Đã hết lượt tháng'}
              </p>
            </div>

            <div className="rounded-2xl bg-purple-50/80 p-2.5 border border-purple-200/60">
              <div className="flex items-center justify-between text-[11px] font-black text-purple-900">
                <span className="flex items-center gap-1">🔮 Thẻ Khí Vận</span>
                <span>{fortuneCount}/5</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-purple-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all duration-300"
                  style={{ width: `${(fortuneCount / 5) * 100}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] font-bold text-purple-700">
                {5 - fortuneCount > 0 ? `Còn ${5 - fortuneCount} lần tháng này` : 'Đã hết lượt tháng'}
              </p>
            </div>
          </div>

          {/* Monthly Net Impact on Final Money */}
          <div className="mt-3 rounded-2xl bg-gradient-to-r from-indigo-50/90 via-purple-50/80 to-pink-50/90 p-3 border border-indigo-100/80">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-indigo-900 flex items-center gap-1">
                <Coins size={14} className="text-indigo-600" /> Tác động tiền cuối tháng {monthKey.slice(5)}:
              </span>
              <span className="text-[10px] font-extrabold text-indigo-600">Đối xứng đôi lứa</span>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-white/90 p-2 border border-purple-100 shadow-sm">
                <p className="text-[10px] font-bold text-slate-500">Bạn ({myMember?.name}):</p>
                <p
                  className={`text-sm font-black tabular-nums ${
                    myAdj.total > 0 ? 'text-emerald-600' : myAdj.total < 0 ? 'text-rose-600' : 'text-slate-600'
                  }`}
                >
                  {myAdj.total > 0 ? `+${vnd(myAdj.total)}` : myAdj.total < 0 ? `-${vnd(Math.abs(myAdj.total))}` : '0đ'}
                </p>
              </div>

              <div className="rounded-xl bg-white/90 p-2 border border-purple-100 shadow-sm">
                <p className="text-[10px] font-bold text-slate-500">Người ấy ({partnerMember?.name}):</p>
                <p
                  className={`text-sm font-black tabular-nums ${
                    partnerAdj.total > 0
                      ? 'text-emerald-600'
                      : partnerAdj.total < 0
                        ? 'text-rose-600'
                        : 'text-slate-600'
                  }`}
                >
                  {partnerAdj.total > 0
                    ? `+${vnd(partnerAdj.total)}`
                    : partnerAdj.total < 0
                      ? `-${vnd(Math.abs(partnerAdj.total))}`
                      : '0đ'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </FadeInItem>

      {/* 2. Mode Tabs */}
      <div className="mt-4 flex gap-1.5 rounded-2xl bg-white/80 p-1.5 backdrop-blur-sm border border-purple-100 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab('draw')}
          className={`flex-1 rounded-xl py-2 px-1 text-[11.5px] font-black transition-all whitespace-nowrap text-center ${
            activeTab === 'draw'
              ? 'bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          ✨ Bốc Thẻ
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('inventory')}
          className={`relative flex-1 rounded-xl py-2 px-1 text-[11.5px] font-black transition-all whitespace-nowrap text-center ${
            activeTab === 'inventory'
              ? 'bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          🎒 Túi Đồ ({unusedCards.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex-1 rounded-xl py-2 px-1 text-[11.5px] font-black transition-all whitespace-nowrap text-center ${
            activeTab === 'history'
              ? 'bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          📜 Nhật Ký
        </button>
      </div>

      {/* 3. DRAW TAB */}
      {activeTab === 'draw' && (
        <div className="mt-4 space-y-4">
          {/* Card 1: THẺ CƠ HỘI (Golden/Orange Card with Clear Contrast Button) */}
          <FadeInItem delay={0.1} y={14}>
            <div className="relative overflow-hidden rounded-[30px] border-2 border-white bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500 p-5 text-white shadow-[0_16px_36px_rgba(249,115,22,0.28)]">
              <div
                aria-hidden
                className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 rounded-full bg-white/20 blur-2xl"
              />
              <div className="flex items-start justify-between">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/20 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-amber-100 backdrop-blur-sm">
                    🎲 Cơ Hội Đối Xứng · 1 Lượt / Ngày
                  </span>
                  <h3 className="mt-2 text-xl font-black">Thẻ Cơ Hội</h3>
                  <div className="mt-1.5 space-y-0.5 text-xs font-extrabold text-amber-100">
                    <p className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                      Người mở nhận lộc: <span className="font-black text-white">+20.000đ → +100.000đ</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-white/70" />
                      Đối phương bù đối xứng: <span className="font-black text-white">-20.000đ → -100.000đ</span>
                    </p>
                  </div>
                </div>
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-3xl shadow-inner backdrop-blur-md">
                  🎲
                </div>
              </div>

              {/* Status Notice if someone opened today */}
              {todayChance ? (
                <div className="mt-3.5 rounded-2xl bg-black/25 p-3 text-xs font-bold text-amber-100 border border-white/20 backdrop-blur-sm">
                  {iOpenedChanceToday ? (
                    <p className="flex items-center gap-1.5 font-black text-white">
                      <CheckCircle2 size={15} className="text-emerald-300" /> Bạn đã mở hôm nay: nhận +{vnd(todayChance.amount)} (đối xứng -{vnd(todayChance.amount)} cho {partnerMember?.name}).
                    </p>
                  ) : (
                    <p className="flex items-center gap-1.5 font-black text-amber-200">
                      <Lock size={15} className="text-amber-300" /> {partnerMember?.name} đã mở trước hôm nay (+{vnd(todayChance.amount)}). Bạn không bị mất lượt tháng!
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-3.5 flex items-center gap-1.5 rounded-xl bg-black/15 px-3 py-2 text-[11px] font-black text-amber-100 border border-white/10">
                  <Sparkles size={14} className="text-amber-200" /> Hôm nay chưa ai mở. Ai mở trước sẽ nhận số dương (+)!
                </div>
              )}

              {/* Bottom Action Footer with High-Contrast Button (No Clashing) */}
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/20 pt-3">
                <span className="text-xs font-black text-amber-100 whitespace-nowrap">
                  {chanceCount >= 5 ? 'Đã hết 5 lượt tháng' : `Còn ${5 - chanceCount} lần`}
                </span>

                {Boolean(todayChance) || chanceCount >= 5 ? (
                  /* Disabled state: Crisp dark glass badge with pure white text, never blends into orange */
                  <button
                    type="button"
                    disabled
                    className="shrink-0 whitespace-nowrap flex items-center justify-center gap-1.5 rounded-full border border-white/30 bg-black/35 px-4 sm:px-5 py-2.5 text-xs font-black text-white shadow-sm cursor-not-allowed"
                  >
                    {todayChance
                      ? iOpenedChanceToday
                        ? 'Đã mở hôm nay'
                        : `${partnerMember?.name} đã mở`
                      : 'Hết lượt tháng'}
                  </button>
                ) : (
                  /* Active state: Pure white button with dark orange-950 bold text */
                  <button
                    type="button"
                    disabled={drawing}
                    onClick={handleDrawChance}
                    className="shrink-0 whitespace-nowrap flex items-center justify-center gap-1.5 rounded-full border-0 bg-white px-4 sm:px-5 py-2.5 text-xs font-black text-orange-950 shadow-[0_4px_16px_rgba(0,0,0,0.18)] hover:bg-orange-50 active:scale-95 transition-all cursor-pointer"
                  >
                    {drawing ? 'Đang bốc...' : 'Bốc Thẻ Cơ Hội 🎲'}
                  </button>
                )}
              </div>
            </div>
          </FadeInItem>

          {/* Card 2: THẺ KHÍ VẬN (Indigo/Purple/Pink Card with Clear Contrast Button) */}
          <FadeInItem delay={0.15} y={14}>
            <div className="relative overflow-hidden rounded-[30px] border-2 border-white bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-500 p-5 text-white shadow-[0_16px_36px_rgba(124,58,237,0.28)]">
              <div
                aria-hidden
                className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 rounded-full bg-white/20 blur-2xl"
              />
              <div className="flex items-start justify-between">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/20 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-pink-100 backdrop-blur-sm">
                    🔮 Túi Khí Vận · Chiến Thuật
                  </span>
                  <h3 className="mt-2 text-xl font-black">Thẻ Khí Vận</h3>
                  <div className="mt-1.5 space-y-0.5 text-xs font-extrabold text-purple-100">
                    <p className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                      Thu thập thẻ may mắn vào Túi đồ cá nhân
                    </p>
                    <p className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-white/70" />
                      Đòn bẩy nhân tiền <strong className="text-white">x1.25 → x2.0</strong> · Hoán đổi · Vòi vĩnh
                    </p>
                  </div>
                </div>
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-3xl shadow-inner backdrop-blur-md">
                  🔮
                </div>
              </div>

              {/* Status Notice */}
              {myFortuneToday ? (
                <div className="mt-3.5 rounded-2xl border border-white/20 bg-black/25 p-3 text-xs font-bold text-purple-100 backdrop-blur-sm">
                  <p className="flex items-center gap-1.5 font-black text-white">
                    <CheckCircle2 size={15} className="text-pink-300" /> Bạn đã rút Khí Vận hôm nay. Vào Túi đồ để kích hoạt bất cứ lúc nào!
                  </p>
                </div>
              ) : (
                <div className="mt-3.5 flex items-center gap-1.5 rounded-xl bg-black/15 px-3 py-2 text-[11px] font-black text-purple-100 border border-white/10">
                  <Sparkles size={14} className="text-pink-200" /> Mỗi ngày rút 1 thẻ chiến thuật để cất giỏ dùng dần.
                </div>
              )}

              {/* Bottom Action Footer with High-Contrast Button (No Clashing) */}
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/20 pt-3">
                <span className="text-xs font-black text-purple-100 whitespace-nowrap">
                  {fortuneCount >= 5 ? 'Đã dùng hết 5 lượt' : `Còn ${5 - fortuneCount} lần`}
                </span>

                {myFortuneToday || fortuneCount >= 5 ? (
                  /* Disabled state: Crisp dark glass badge with pure white text, never blends into purple */
                  <button
                    type="button"
                    disabled
                    className="shrink-0 whitespace-nowrap flex items-center justify-center gap-1.5 rounded-full border border-white/30 bg-black/35 px-4 sm:px-5 py-2.5 text-xs font-black text-white shadow-sm cursor-not-allowed"
                  >
                    {myFortuneToday ? 'Đã rút hôm nay' : 'Hết lượt tháng'}
                  </button>
                ) : (
                  /* Active state: Pure white button with dark purple-950 bold text */
                  <button
                    type="button"
                    disabled={drawing}
                    onClick={handleDrawFortune}
                    className="shrink-0 whitespace-nowrap flex items-center justify-center gap-1.5 rounded-full border-0 bg-white px-4 sm:px-5 py-2.5 text-xs font-black text-purple-950 shadow-[0_4px_16px_rgba(0,0,0,0.18)] hover:bg-purple-50 active:scale-95 transition-all cursor-pointer"
                  >
                    {drawing ? 'Đang bốc...' : 'Bốc Thẻ Khí Vận 🔮'}
                  </button>
                )}
              </div>
            </div>
          </FadeInItem>

          {/* Tips Info Card */}
          <div className="rounded-2xl border border-purple-200/70 bg-white/80 p-3.5 text-xs text-slate-600 shadow-sm">
            <p className="font-black text-purple-950 flex items-center gap-1.5">
              <span>💡</span> Quy tắc Cơ Hội & Khí Vận:
            </p>
            <ul className="mt-1.5 list-disc pl-4 space-y-1 text-[11.5px] font-bold text-slate-600">
              <li>
                <strong>Thẻ Cơ Hội:</strong> Trong ngày chỉ 1 người được mở. Ai mở trước sẽ nhận số dương (+), đối phương nhận đối xứng trừ (-). Người chưa mở không bị mất lượt tháng!
              </li>
              <li>
                <strong>Thẻ Khí Vận:</strong> Mỗi người tự do rút 1 thẻ/ngày để cất vào <strong>Túi đồ</strong>, kích hoạt lên người yêu bất cứ lúc nào!
              </li>
              <li>
                Mỗi tháng tối đa 5 Thẻ Cơ Hội và 5 Thẻ Khí Vận cho mỗi người (tự động làm mới ngày 1 hàng tháng).
              </li>
            </ul>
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
                    : 'bg-white/80 text-slate-600 border border-purple-100 hover:bg-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {displayedCards.length === 0 ? (
            <div className="mt-8 flex flex-col items-center justify-center rounded-[28px] border-2 border-dashed border-purple-200 bg-white/60 p-8 text-center">
              <span className="text-4xl">🎒</span>
              <h4 className="mt-3 text-sm font-black text-slate-700">Túi đồ trống</h4>
              <p className="mt-1 max-w-[240px] text-xs font-bold text-slate-500">
                {inventoryFilter === 'unused'
                  ? 'Bạn chưa có Thẻ Khí Vận nào trong giỏ. Hãy bốc thẻ để tích lũy vật phẩm nhé!'
                  : 'Không có thẻ nào trong mục này.'}
              </p>
              {inventoryFilter === 'unused' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('draw')}
                  className="mt-3 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-4 py-2 text-xs font-black text-white shadow-sm active:scale-95"
                >
                  Bốc thẻ ngay 🔮
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedCards.map((card) => (
                <div
                  key={card.id}
                  className={`overflow-hidden rounded-[24px] border-2 p-3.5 shadow-sm transition-all ${
                    card.used
                      ? 'border-slate-200 bg-slate-50/80 opacity-60'
                      : 'border-white bg-white/95 shadow-[0_6px_20px_rgba(124,58,237,0.08)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-purple-100 text-2xl shadow-inner">
                        {card.icon}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-sm font-black text-[#1e1b4b]">{card.name}</h4>
                          {card.multiplier && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.2 text-[10px] font-black text-amber-800">
                              x{card.multiplier}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs font-bold text-slate-500">{card.description}</p>
                        <p className="mt-1 text-[10px] font-semibold text-slate-400">
                          Thu thập: {card.date}
                          {card.used && card.usedAt && (
                            <span className="ml-1 text-emerald-600">· Đã dùng {fmtDateTime(card.usedAt)}</span>
                          )}
                        </p>
                      </div>
                    </div>

                    {!card.used && (
                      <button
                        type="button"
                        onClick={() => {
                          setActivatingCard(card)
                          setTargetMember(myMemberId === 'a' ? 'b' : 'a')
                        }}
                        className="shrink-0 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-3.5 py-1.5 text-xs font-black text-white shadow-sm active:scale-95 transition-transform"
                      >
                        Dùng ⚡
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
          <h4 className="text-xs font-black uppercase tracking-wider text-purple-900 flex items-center gap-1">
            <History size={14} /> Lịch sử bốc bài & kích hoạt
          </h4>

          {allChanceEvents.length === 0 && allFortuneCards.length === 0 ? (
            <div className="rounded-[24px] border border-dashed border-purple-200 bg-white/60 p-8 text-center text-xs font-bold text-slate-500">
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
                  amount: e.amount,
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
                      className="flex items-center justify-between gap-2 rounded-2xl border border-white bg-white/90 p-3 shadow-sm"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <Avatar value={m?.avatar || 'girl'} size={32} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-black text-[#1e1b4b] truncate">{m?.name}</span>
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
                          <p className="mt-0.5 truncate text-xs font-bold text-slate-600">{item.desc || item.title}</p>
                          <p className="mt-0.5 text-[10px] text-slate-400">{fmtDateTime(item.at)}</p>
                        </div>
                      </div>

                      {item.type === 'chance' && item.amount !== undefined && (
                        <div className="shrink-0 text-right whitespace-nowrap">
                          <span className="block text-xs font-black text-emerald-600">+{vnd(item.amount)}</span>
                          <span className="block text-[10px] font-bold text-rose-500 whitespace-nowrap">
                            Đối xứng: -{vnd(item.amount)}
                          </span>
                        </div>
                      )}

                      {item.type === 'fortune' && (
                        <div className="shrink-0 text-right whitespace-nowrap">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-black ${
                              item.used ? 'bg-slate-100 text-slate-500' : 'bg-emerald-100 text-emerald-700'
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

      {/* 6. 3D REVEAL CARD FLIP MODAL */}
      <AnimatePresence>
        {revealModal.open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md"
          >
            <div className="relative w-full max-w-sm [perspective:1000px]">
              <div
                className="relative h-[420px] w-full transition-transform duration-700 [transform-style:preserve-3d]"
                style={{
                  transform: revealModal.flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                }}
              >
                {/* CARD BACK */}
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center rounded-[32px] border-4 border-white/80 p-6 text-white shadow-2xl [backface-visibility:hidden]"
                  style={{
                    background:
                      revealModal.type === 'chance'
                        ? 'radial-gradient(circle at center, #fbbf24 0%, #ea580c 50%, #7c2d12 100%)'
                        : 'radial-gradient(circle at center, #c084fc 0%, #9333ea 50%, #3b0764 100%)',
                  }}
                >
                  <div className="text-6xl animate-pulse">
                    {revealModal.type === 'chance' ? '🎲' : '🔮'}
                  </div>
                  <h3 className="mt-4 text-xl font-black uppercase tracking-wider">
                    {revealModal.type === 'chance' ? 'Thẻ Cơ Hội' : 'Thẻ Khí Vận'}
                  </h3>
                  <p className="mt-2 text-xs font-bold text-white/80">Đang lật mở bí mật...</p>
                </div>

                {/* CARD FRONT */}
                <motion.div
                  className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[32px] border-4 border-white p-6 text-center text-white shadow-2xl [backface-visibility:hidden] [transform:rotateY(180deg)]"
                  style={{
                    background:
                      revealModal.type === 'chance'
                        ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 40%, #ea580c 100%)'
                        : 'linear-gradient(135deg, #9333ea 0%, #7928ca 40%, #ec4899 100%)',
                  }}
                >
                  <div className="flex items-center justify-between text-xs font-black uppercase tracking-wider text-white/80">
                    <span>{revealModal.type === 'chance' ? '🎲 Biến Động Số Dư' : '🔮 Thẻ Chiến Thuật'}</span>
                    <span>Tháng {monthKey.split('-')[1]}</span>
                  </div>

                  {revealModal.type === 'chance' && revealModal.chance && (
                    <div className="my-auto">
                      <div className="text-5xl">🎉</div>
                      <h2 className="mt-3 text-2xl font-black text-white">Bạn Nhận Được:</h2>
                      <div className="mt-2 inline-block rounded-2xl bg-white/20 px-4 py-2 backdrop-blur-md">
                        <span className="text-3xl font-black text-yellow-100 tabular-nums">
                          +{vnd(revealModal.chance.amount)}
                        </span>
                      </div>
                      <p className="mt-3 text-xs font-bold leading-relaxed text-white/90">
                        {revealModal.chance.description}
                      </p>
                      <div className="mt-3 rounded-xl bg-black/20 p-2 text-[11px] font-bold text-yellow-200">
                        <p>
                          Đối xứng trừ: -{vnd(revealModal.chance.amount)} cho {partnerMember?.name}!
                        </p>
                      </div>
                    </div>
                  )}

                  {revealModal.type === 'fortune' && revealModal.fortune && (
                    <div className="my-auto">
                      <div className="text-5xl">{revealModal.fortune.icon}</div>
                      <h2 className="mt-3 text-xl font-black">{revealModal.fortune.name}</h2>
                      <p className="mt-2 text-xs font-bold leading-relaxed text-white/90">
                        {revealModal.fortune.description}
                      </p>
                      <div className="mt-4 inline-flex items-center gap-1 rounded-full bg-white/25 px-3 py-1 text-[11px] font-black text-pink-100">
                        <Package size={13} /> Đã cất vào Túi Khí Vận!
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setRevealModal((prev) => ({ ...prev, open: false }))
                      if (revealModal.type === 'fortune') {
                        setActiveTab('inventory')
                      }
                    }}
                    className="w-full rounded-full border-0 bg-white py-3 text-xs font-black text-[#1e1b4b] shadow-xl hover:bg-slate-100 active:scale-95 transition-all cursor-pointer"
                  >
                    {revealModal.type === 'fortune' ? 'Xem Túi Đồ Ngay 🎒' : 'Tuyệt Vời! 💖'}
                  </button>
                </motion.div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 7. USE FORTUNE CARD MODAL */}
      <Modal
        open={Boolean(activatingCard)}
        onClose={() => setActivatingCard(null)}
        title="Kích Hoạt Khí Vận ⚡"
      >
        {activatingCard && (
          <div className="p-4">
            <div className="flex items-center gap-3 rounded-2xl bg-purple-50 p-3.5 border border-purple-200">
              <span className="text-3xl">{activatingCard.icon}</span>
              <div>
                <h4 className="text-sm font-black text-purple-950">{activatingCard.name}</h4>
                <p className="text-xs font-bold text-purple-700">{activatingCard.description}</p>
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-black text-slate-700">Chọn người áp dụng:</label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTargetMember(myMemberId === 'a' ? 'b' : 'a')}
                  className={`flex items-center gap-2.5 rounded-2xl border-2 p-3 text-left transition-all ${
                    targetMember !== myMemberId
                      ? 'border-purple-600 bg-purple-50 text-purple-950 font-black shadow-sm'
                      : 'border-slate-200 bg-white text-slate-600 font-bold'
                  }`}
                >
                  <Avatar value={partnerMember?.avatar || 'boy'} size={32} />
                  <div>
                    <p className="text-xs font-black">{partnerMember?.name ?? 'Người ấy'}</p>
                    <p className="text-[10px] text-slate-500">Đối phương</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTargetMember(myMemberId)}
                  className={`flex items-center gap-2.5 rounded-2xl border-2 p-3 text-left transition-all ${
                    targetMember === myMemberId
                      ? 'border-purple-600 bg-purple-50 text-purple-950 font-black shadow-sm'
                      : 'border-slate-200 bg-white text-slate-600 font-bold'
                  }`}
                >
                  <Avatar value={myMember?.avatar || 'girl'} size={32} />
                  <div>
                    <p className="text-xs font-black">{myMember?.name ?? 'Bản thân'}</p>
                    <p className="text-[10px] text-slate-500">Bản thân mình</p>
                  </div>
                </button>
              </div>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setActivatingCard(null)}
                className="flex-1 rounded-full border border-slate-300 bg-white py-3 text-xs font-black text-slate-700 hover:bg-slate-50 active:scale-95 transition-all"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleActivateCard}
                className="flex-1 rounded-full border-0 bg-gradient-to-r from-purple-600 to-pink-500 py-3 text-xs font-black text-white shadow-md active:scale-95 hover:brightness-105 transition-all"
              >
                Xác Nhận Dùng ⚡
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
