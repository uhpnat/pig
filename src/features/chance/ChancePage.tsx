import { AnimatePresence, motion } from 'framer-motion'
import {
  CheckCircle2,
  History,
  Lock,
  Package,
  Scale,
  Sparkles,
  Wand2,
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
        background: 'linear-gradient(180deg, #f5f3ff 0%, #faf5ff 30%, #fff1f2 70%, #fff7ed 100%)',
      }}
    >
      {/* Header */}
      <PageHeader
        title="Vận May & Cơ Hội 🔮"
        onBack={() => nav('/')}
        right={
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className="flex items-center gap-1.5 rounded-full border border-purple-300 bg-white px-3.5 py-1.5 text-xs font-black text-purple-900 shadow-sm active:scale-95 transition-transform"
          >
            <Package size={14} className="text-purple-600" />
            <span>Túi đồ</span>
            {unusedCards.length > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white">
                {unusedCards.length}
              </span>
            )}
          </button>
        }
      />

      {/* 1. Monthly Head-to-Head Balance Card (Luxury Dark Glassmorphism) */}
      <FadeInItem delay={0.05} y={12}>
        <div className="mt-3.5 overflow-hidden rounded-[28px] border-2 border-white/80 bg-[#1e1b4b] p-4 text-white shadow-[0_16px_36px_rgba(30,27,75,0.24)]">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-400/20 text-amber-300">
                <Scale size={16} />
              </div>
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                  Cân Bằng Tiền Tháng {monthKey.slice(5)}
                </h3>
                <p className="text-[10px] font-bold text-slate-300">Tác động đối xứng từ Cơ Hội & Khí Vận</p>
              </div>
            </div>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10.5px] font-black text-purple-200">
              1 ngày / 1 thẻ
            </span>
          </div>

          {/* 2 Members VS Balance */}
          <div className="mt-3.5 grid grid-cols-2 gap-3">
            {/* Member A (User) */}
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-center">
              <div className="flex items-center justify-center gap-2">
                <Avatar value={myMember?.avatar || 'girl'} size={30} />
                <span className="truncate text-xs font-black text-white">{myMember?.name}</span>
              </div>
              <p className="mt-1 text-[10px] font-bold text-slate-400">Biến động tháng này:</p>
              <div
                className={`mt-1 inline-block rounded-full px-3 py-1 text-sm font-black tabular-nums ${
                  myAdj.total > 0
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                    : myAdj.total < 0
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                      : 'bg-white/10 text-slate-300'
                }`}
              >
                {myAdj.total > 0 ? `+${vnd(myAdj.total)}` : myAdj.total < 0 ? `-${vnd(Math.abs(myAdj.total))}` : '0đ'}
              </div>
            </div>

            {/* Member B (Partner) */}
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-center">
              <div className="flex items-center justify-center gap-2">
                <Avatar value={partnerMember?.avatar || 'boy'} size={30} />
                <span className="truncate text-xs font-black text-white">{partnerMember?.name}</span>
              </div>
              <p className="mt-1 text-[10px] font-bold text-slate-400">Biến động tháng này:</p>
              <div
                className={`mt-1 inline-block rounded-full px-3 py-1 text-sm font-black tabular-nums ${
                  partnerAdj.total > 0
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                    : partnerAdj.total < 0
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                      : 'bg-white/10 text-slate-300'
                }`}
              >
                {partnerAdj.total > 0
                  ? `+${vnd(partnerAdj.total)}`
                  : partnerAdj.total < 0
                    ? `-${vnd(Math.abs(partnerAdj.total))}`
                    : '0đ'}
              </div>
            </div>
          </div>

          {/* Quota Counters */}
          <div className="mt-3.5 flex items-center justify-between rounded-xl bg-black/25 px-3 py-2 text-[11px] font-bold text-slate-300">
            <span className="flex items-center gap-1">
              🎲 Cơ Hội: <strong className="text-amber-300">{chanceCount}/5 lượt</strong>
            </span>
            <span className="flex items-center gap-1">
              🔮 Khí Vận: <strong className="text-fuchsia-300">{fortuneCount}/5 lượt</strong>
            </span>
          </div>
        </div>
      </FadeInItem>

      {/* 2. Modern Segmented Tab Switcher */}
      <div className="mt-4 flex rounded-2xl border border-purple-200/80 bg-white/80 p-1.5 shadow-sm backdrop-blur-md">
        <button
          type="button"
          onClick={() => setActiveTab('draw')}
          className={`flex-1 rounded-xl py-2.5 text-xs font-black transition-all ${
            activeTab === 'draw'
              ? 'bg-[#1e1b4b] text-white shadow-md'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          ✨ Bốc Thẻ Hôm Nay
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('inventory')}
          className={`flex-1 rounded-xl py-2.5 text-xs font-black transition-all ${
            activeTab === 'inventory'
              ? 'bg-[#1e1b4b] text-white shadow-md'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          🎒 Túi Khí Vận ({unusedCards.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex-1 rounded-xl py-2.5 text-xs font-black transition-all ${
            activeTab === 'history'
              ? 'bg-[#1e1b4b] text-white shadow-md'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          📜 Lịch Sử
        </button>
      </div>

      {/* 3. DRAW TAB */}
      {activeTab === 'draw' && (
        <div className="mt-4 space-y-4">
          {/* CARD 1: THẺ CƠ HỘI (Golden Chance) */}
          <FadeInItem delay={0.1} y={14}>
            <div className="relative overflow-hidden rounded-[30px] border-2 border-amber-400/40 bg-gradient-to-br from-[#1a163a] via-[#2c1d4d] to-[#421b2d] p-5 text-white shadow-[0_16px_36px_rgba(245,158,11,0.22)]">
              {/* Golden Ambient Glow */}
              <div
                aria-hidden
                className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-amber-500/20 blur-3xl"
              />

              <div className="flex items-start justify-between">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/15 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-amber-300">
                    🎲 Cơ Hội Đối Xứng · 1 Lượt / Ngày
                  </span>
                  <h3 className="mt-2 text-xl font-black text-white">Thẻ Cơ Hội</h3>
                  <div className="mt-2 space-y-1 text-xs">
                    <p className="font-extrabold text-amber-200 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      Người bốc nhận: <span className="font-black text-white">+20.000đ → +100.000đ</span>
                    </p>
                    <p className="font-extrabold text-rose-200 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                      Người yêu bù đối xứng: <span className="font-black text-white">-20.000đ → -100.000đ</span>
                    </p>
                  </div>
                </div>

                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-400/15 text-3xl shadow-inner backdrop-blur-md">
                  🎲
                </div>
              </div>

              {/* Status Note Banner */}
              {todayChance ? (
                <div className="mt-3.5 rounded-2xl border border-amber-400/30 bg-black/40 p-3 text-xs font-bold text-amber-100">
                  {iOpenedChanceToday ? (
                    <p className="flex items-center gap-1.5 font-black text-emerald-300">
                      <CheckCircle2 size={15} /> Bạn đã bốc hôm nay: nhận +{vnd(todayChance.amount)} (đối xứng -{vnd(todayChance.amount)} cho {partnerMember?.name}).
                    </p>
                  ) : (
                    <p className="flex items-center gap-1.5 font-black text-amber-300">
                      <Lock size={15} /> {partnerMember?.name} đã bốc trước hôm nay (+{vnd(todayChance.amount)}). Bạn không bị mất lượt tháng!
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-3.5 flex items-center gap-1.5 rounded-xl bg-amber-400/10 px-3 py-2 text-[11px] font-black text-amber-300 border border-amber-400/20">
                  <Sparkles size={14} /> Hôm nay chưa ai mở. Ai mở trước sẽ nhận số dương (+)!
                </div>
              )}

              {/* Bottom Action Footer with High-Contrast Button */}
              <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                <span className="text-xs font-black text-slate-300">
                  {chanceCount >= 5 ? 'Đã hết 5 lượt tháng' : `Còn ${5 - chanceCount} lần tháng này`}
                </span>

                <button
                  type="button"
                  disabled={Boolean(todayChance) || chanceCount >= 5 || drawing}
                  onClick={handleDrawChance}
                  className={`flex items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-black transition-all ${
                    Boolean(todayChance) || chanceCount >= 5
                      ? 'cursor-not-allowed border border-slate-700 bg-slate-800 text-slate-400'
                      : 'cursor-pointer border-0 bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 text-[#1e1b4b] shadow-[0_4px_18px_rgba(251,191,36,0.4)] active:scale-95 hover:brightness-105'
                  }`}
                >
                  {todayChance
                    ? iOpenedChanceToday
                      ? 'Đã bốc hôm nay'
                      : partnerOpenedChanceToday
                        ? `${partnerMember?.name} đã bốc hôm nay`
                        : 'Đã bốc hôm nay'
                    : chanceCount >= 5
                      ? 'Hết lượt tháng'
                      : 'Bốc Thẻ Cơ Hội 🎲'}
                </button>
              </div>
            </div>
          </FadeInItem>

          {/* CARD 2: THẺ KHÍ VẬN (Fortune Arcana) */}
          <FadeInItem delay={0.15} y={14}>
            <div className="relative overflow-hidden rounded-[30px] border-2 border-fuchsia-400/40 bg-gradient-to-br from-[#131131] via-[#241344] to-[#401239] p-5 text-white shadow-[0_16px_36px_rgba(217,70,239,0.22)]">
              {/* Fuchsia Ambient Glow */}
              <div
                aria-hidden
                className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-fuchsia-500/20 blur-3xl"
              />

              <div className="flex items-start justify-between">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/30 bg-fuchsia-400/15 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-fuchsia-300">
                    🔮 Túi Khí Vận · Cất Giỏ Dùng Dần
                  </span>
                  <h3 className="mt-2 text-xl font-black text-white">Thẻ Khí Vận</h3>
                  <div className="mt-2 space-y-1 text-xs font-extrabold text-purple-200">
                    <p className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400" />
                      Thu thập thẻ chiến thuật vào Túi đồ cá nhân
                    </p>
                    <p className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-pink-400" />
                      Đòn bẩy nhân tiền <strong className="text-white">x1.25 → x2.0</strong> · Hoán đổi · Vòi vĩnh
                    </p>
                  </div>
                </div>

                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-fuchsia-400/40 bg-fuchsia-400/15 text-3xl shadow-inner backdrop-blur-md">
                  🔮
                </div>
              </div>

              {/* Status Note Banner */}
              {myFortuneToday ? (
                <div className="mt-3.5 rounded-2xl border border-purple-400/30 bg-black/40 p-3 text-xs font-bold text-purple-200">
                  <p className="flex items-center gap-1.5 font-black text-purple-300">
                    <CheckCircle2 size={15} /> Bạn đã bốc Khí Vận hôm nay. Vào Túi đồ để kích hoạt bất cứ lúc nào!
                  </p>
                </div>
              ) : (
                <div className="mt-3.5 flex items-center gap-1.5 rounded-xl bg-fuchsia-400/10 px-3 py-2 text-[11px] font-black text-fuchsia-300 border border-fuchsia-400/20">
                  <Wand2 size={14} /> Sẵn sàng bốc 1 lá bài mới hôm nay!
                </div>
              )}

              {/* Bottom Action Footer with High-Contrast Button */}
              <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                <span className="text-xs font-black text-slate-300">
                  {fortuneCount >= 5 ? 'Đã hết 5 lượt tháng' : `Còn ${5 - fortuneCount} lần tháng này`}
                </span>

                <button
                  type="button"
                  disabled={myFortuneToday || fortuneCount >= 5 || drawing}
                  onClick={handleDrawFortune}
                  className={`flex items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-black transition-all ${
                    myFortuneToday || fortuneCount >= 5
                      ? 'cursor-not-allowed border border-slate-700 bg-slate-800 text-slate-400'
                      : 'cursor-pointer border-0 bg-gradient-to-r from-fuchsia-500 via-pink-500 to-rose-500 text-white shadow-[0_4px_18px_rgba(236,72,153,0.4)] active:scale-95 hover:brightness-105'
                  }`}
                >
                  {myFortuneToday ? 'Đã bốc hôm nay' : fortuneCount >= 5 ? 'Hết lượt tháng' : 'Bốc Thẻ Khí Vận 🔮'}
                </button>
              </div>
            </div>
          </FadeInItem>

          {/* Guidelines */}
          <div className="rounded-2xl border border-purple-200/90 bg-white/95 p-3.5 text-xs text-slate-700 shadow-sm">
            <p className="font-black text-[#1e1b4b] flex items-center gap-1.5">
              <span className="text-sm">💡</span> Luật chơi tóm tắt:
            </p>
            <ul className="mt-2 space-y-1.5 text-[11.5px] font-bold text-slate-600 list-disc pl-4">
              <li>
                <strong>Thẻ Cơ Hội:</strong> Chỉ 1 người mở / ngày. Người mở nhận số dương (+), đối phương bị trừ đối xứng (-). Người chưa mở không mất lượt tháng!
              </li>
              <li>
                <strong>Thẻ Khí Vận:</strong> Mỗi người tự do bốc 1 thẻ / ngày, lưu trong <strong>Túi đồ</strong> để dùng chiến thuật khi cần.
              </li>
              <li>Tối đa 5 Thẻ Cơ Hội & 5 Thẻ Khí Vận cho mỗi người mỗi tháng.</li>
            </ul>
          </div>
        </div>
      )}

      {/* 4. INVENTORY TAB */}
      {activeTab === 'inventory' && (
        <div className="mt-4 space-y-3.5">
          {/* Sub-filters */}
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
                    ? 'bg-[#1e1b4b] text-white shadow-sm'
                    : 'bg-white text-slate-700 border border-purple-200 hover:bg-purple-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {displayedCards.length === 0 ? (
            <div className="mt-8 flex flex-col items-center justify-center rounded-[28px] border-2 border-dashed border-purple-200 bg-white/80 p-8 text-center shadow-sm">
              <span className="text-4xl">🎒</span>
              <h4 className="mt-3 text-sm font-black text-slate-800">Túi đồ trống</h4>
              <p className="mt-1 max-w-[240px] text-xs font-bold text-slate-500">
                {inventoryFilter === 'unused'
                  ? 'Bạn chưa có Thẻ Khí Vận nào trong giỏ. Hãy bốc thẻ để tích lũy vật phẩm nhé!'
                  : 'Không có thẻ nào trong mục này.'}
              </p>
              {inventoryFilter === 'unused' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('draw')}
                  className="mt-4 rounded-full bg-gradient-to-r from-fuchsia-600 to-pink-500 px-5 py-2 text-xs font-black text-white shadow-md active:scale-95"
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
                      ? 'border-slate-200 bg-slate-100/80 opacity-60'
                      : 'border-purple-200/80 bg-white shadow-[0_6px_20px_rgba(124,58,237,0.08)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-100 to-pink-100 text-2xl shadow-inner border border-purple-200">
                        {card.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="truncate text-sm font-black text-[#1e1b4b]">{card.name}</h4>
                          {card.multiplier && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.2 text-[10px] font-black text-amber-900 border border-amber-200">
                              x{card.multiplier}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs font-bold text-slate-600 line-clamp-2">{card.description}</p>
                        <p className="mt-1 text-[10px] font-semibold text-slate-400">
                          Bốc ngày: {card.date}
                          {card.used && card.usedAt && (
                            <span className="ml-1 text-emerald-600 font-bold">· Đã dùng {fmtDateTime(card.usedAt)}</span>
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
                        className="shrink-0 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-4 py-2 text-xs font-black text-white shadow-md active:scale-95 hover:brightness-105"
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

      {/* 5. HISTORY TAB */}
      {activeTab === 'history' && (
        <div className="mt-4 space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wider text-[#1e1b4b] flex items-center gap-1.5">
            <History size={15} className="text-purple-600" /> Lịch sử bốc bài & kích hoạt
          </h4>

          {allChanceEvents.length === 0 && allFortuneCards.length === 0 ? (
            <div className="rounded-[24px] border border-dashed border-purple-200 bg-white/80 p-8 text-center text-xs font-bold text-slate-500">
              Chưa có lịch sử bốc bài nào. Hãy bốc thẻ ngay hôm nay!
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
                      className="flex items-center justify-between rounded-2xl border border-purple-100 bg-white p-3 shadow-sm"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar value={m?.avatar || 'girl'} size={32} />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-black text-[#1e1b4b]">
                            {m?.name}{' '}
                            <span className="font-bold text-slate-500">
                              {item.type === 'chance' ? 'mở Cơ Hội:' : 'nhận Khí Vận:'}
                            </span>{' '}
                            {item.title}
                          </p>
                          <p className="truncate text-[11px] font-bold text-slate-500">{item.desc}</p>
                          <p className="text-[10px] font-semibold text-slate-400">{fmtDateTime(item.at)}</p>
                        </div>
                      </div>

                      {item.type === 'chance' && item.amount !== undefined && (
                        <div className="shrink-0 text-right pl-2">
                          <span className="block text-xs font-black text-emerald-600 tabular-nums">
                            +{vnd(item.amount)}
                          </span>
                          <span className="block text-[9.5px] font-bold text-rose-500 tabular-nums">
                            -{vnd(item.amount)}
                          </span>
                        </div>
                      )}

                      {item.type === 'fortune' && (
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                            item.used ? 'bg-slate-100 text-slate-500' : 'bg-purple-100 text-purple-700'
                          }`}
                        >
                          {item.used ? 'Đã dùng' : 'Trong túi'}
                        </span>
                      )}
                    </div>
                  )
                })}
            </div>
          )}
        </div>
      )}

      {/* 6. REVEAL 3D FLIP CARD MODAL (Luxury Game Card Presentation) */}
      <AnimatePresence>
        {revealModal.open && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="relative flex w-full max-w-[340px] flex-col items-center">
              {/* Card Container with 3D Flip */}
              <div className="w-full [perspective:1000px]">
                <motion.div
                  className="relative h-[410px] w-full rounded-[34px] shadow-[0_24px_60px_rgba(0,0,0,0.5)] [transform-style:preserve-3d]"
                  animate={{ rotateY: revealModal.flipped ? 180 : 0 }}
                  transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                >
                  {/* CARD BACK (Mystery side) */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center rounded-[34px] border-4 border-amber-300/60 bg-gradient-to-tr from-[#1e1035] via-[#371559] to-[#581c4a] p-6 text-center text-white [backface-visibility:hidden]">
                    <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-amber-300/40 bg-amber-400/20 text-5xl shadow-inner backdrop-blur-md">
                      ✨
                    </div>
                    <h3 className="mt-4 text-xl font-black text-amber-200">
                      {revealModal.type === 'chance' ? 'Thẻ Cơ Hội' : 'Thẻ Khí Vận'}
                    </h3>
                    <p className="mt-1 text-xs font-bold text-slate-300">Đang lật mở vận may...</p>
                    <div className="mt-6 flex items-center gap-1.5 text-xs font-black text-amber-300">
                      <Sparkles size={16} className="animate-spin" />
                      <span>Chờ một chút nhé!</span>
                    </div>
                  </div>

                  {/* CARD FRONT (Revealed side) */}
                  <div
                    className={`absolute inset-0 flex flex-col items-center justify-between rounded-[34px] border-4 p-6 text-center text-white [backface-visibility:hidden] [transform:rotateY(180deg)] ${
                      revealModal.type === 'chance'
                        ? 'border-amber-300/80 bg-gradient-to-b from-[#162a1b] via-[#0d381c] to-[#052613]'
                        : 'border-fuchsia-300/80 bg-gradient-to-b from-[#1b143f] via-[#2f185c] to-[#43123b]'
                    }`}
                  >
                    <div className="w-full">
                      <span className="inline-block rounded-full bg-white/20 px-3.5 py-1 text-[11px] font-black uppercase tracking-wider text-white backdrop-blur-sm border border-white/20">
                        {revealModal.type === 'chance' ? '🎲 Thẻ Cơ Hội Thành Công' : '🔮 Thẻ Khí Vận Mới'}
                      </span>
                    </div>

                    {revealModal.type === 'chance' && revealModal.chance && (
                      <div className="my-auto">
                        <div className="text-4xl">🪙</div>
                        <h2 className="mt-2 text-3xl font-black tracking-tight tabular-nums text-emerald-300">
                          +{vnd(revealModal.chance.amount)}
                        </h2>
                        <h4 className="mt-2 text-base font-black text-white">
                          {revealModal.chance.title}
                        </h4>
                        <p className="mt-1.5 text-xs font-bold text-white/80">
                          {revealModal.chance.description}
                        </p>
                        <div className="mt-3.5 space-y-1 rounded-2xl bg-black/40 p-3 text-[11.5px] font-bold text-white border border-white/20">
                          <p className="font-black text-emerald-300">
                            🎉 Bạn nhận: +{vnd(revealModal.chance.amount)}
                          </p>
                          <p className="text-rose-300">
                            Đối xứng trừ -{vnd(revealModal.chance.amount)} vào tiền tháng của {partnerMember?.name}!
                          </p>
                        </div>
                      </div>
                    )}

                    {revealModal.type === 'fortune' && revealModal.fortune && (
                      <div className="my-auto">
                        <div className="text-5xl">{revealModal.fortune.icon}</div>
                        <h2 className="mt-3 text-xl font-black text-fuchsia-200">{revealModal.fortune.name}</h2>
                        <p className="mt-2 text-xs font-bold leading-relaxed text-white/90">
                          {revealModal.fortune.description}
                        </p>
                        <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3.5 py-1 text-[11px] font-black text-pink-200 border border-white/20">
                          <Package size={13} /> Đã cất vào Túi Khí Vận!
                        </div>
                      </div>
                    )}

                    {/* High-contrast solid White/Dark button */}
                    <button
                      type="button"
                      onClick={() => {
                        setRevealModal((prev) => ({ ...prev, open: false }))
                        if (revealModal.type === 'fortune') {
                          setActiveTab('inventory')
                        }
                      }}
                      className="w-full rounded-full border-0 bg-white py-3 text-xs font-black text-[#1e1b4b] shadow-xl hover:bg-slate-100 active:scale-95 transition-all"
                    >
                      {revealModal.type === 'fortune' ? 'Xem Túi Đồ Ngay 🎒' : 'Tuyệt Vời! 💖'}
                    </button>
                  </div>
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
                className="flex-1 rounded-full border border-slate-300 bg-white py-3 text-xs font-black text-slate-700 hover:bg-slate-50 active:scale-95"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleActivateCard}
                className="flex-1 rounded-full border-0 bg-gradient-to-r from-purple-600 to-pink-500 py-3 text-xs font-black text-white shadow-md active:scale-95 hover:brightness-105"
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
