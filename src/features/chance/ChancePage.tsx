import { AnimatePresence, motion } from 'framer-motion'
import {
  CheckCircle2,
  Coins,
  History,
  Info,
  Package,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar, Button, FadeInItem, Modal, PageHeader } from '@/components/ui'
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
        }, 600)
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
        }, 600)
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
      className="min-h-[100dvh] px-4 pb-[calc(100px+env(safe-area-inset-bottom))]"
      style={{
        paddingTop: 'calc(14px + env(safe-area-inset-top, 0px))',
        background: 'linear-gradient(180deg, #fae8ff 0%, #fdf2f8 35%, #fde8f1 70%, #fff1f2 100%)',
      }}
    >
      <PageHeader
        title="Cơ Hội & Khí Vận 🔮"
        onBack={() => nav('/')}
        right={
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className="relative flex items-center gap-1.5 rounded-full border border-purple-200 bg-white/90 px-3 py-1.5 text-xs font-black text-purple-700 shadow-sm active:scale-95"
          >
            <Package size={14} />
            <span>Túi đồ</span>
            {unusedCards.length > 0 && (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-pink-500 text-[10px] font-black text-white">
                {unusedCards.length}
              </span>
            )}
          </button>
        }
      />

      {/* 1. Member Status & Quota Overview */}
      <FadeInItem delay={0.05} y={12}>
        <div className="mt-3.5 overflow-hidden rounded-[26px] border-2 border-white bg-white/90 p-4 shadow-[0_10px_25px_rgba(217,70,239,0.12)]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Avatar value={myMember?.avatar || 'girl'} size={40} />
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-black text-[#1e1b4b]">{myMember?.name}</h3>
                  <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-black text-purple-700">
                    Tháng {monthKey.split('-')[1]}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] font-bold text-slate-500">
                  {iOpenedChanceToday ? (
                    <span className="text-emerald-600 font-extrabold flex items-center gap-1">
                      <CheckCircle2 size={13} /> Bạn đã mở Cơ Hội hôm nay (+{vnd(todayChance.amount)})
                    </span>
                  ) : partnerOpenedChanceToday ? (
                    <span className="text-amber-700 font-extrabold flex items-center gap-1">
                      <Info size={13} /> {partnerMember?.name} đã mở Cơ Hội (-{vnd(todayChance.amount)} đối xứng)
                    </span>
                  ) : (
                    <span className="text-purple-600 font-extrabold flex items-center gap-1">
                      <Sparkles size={13} /> Thẻ Cơ Hội hôm nay đang chờ mở!
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="text-right">
              <span className="inline-block rounded-xl bg-gradient-to-r from-purple-50 to-pink-50 px-2.5 py-1 text-xs font-black text-purple-900 border border-purple-100">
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
              <div className="rounded-xl bg-white/90 p-2 border border-purple-100">
                <p className="text-[10px] font-bold text-slate-500">Bạn ({myMember?.name}):</p>
                <p
                  className={`text-sm font-black tabular-nums ${
                    myAdj.total > 0 ? 'text-emerald-600' : myAdj.total < 0 ? 'text-rose-600' : 'text-slate-600'
                  }`}
                >
                  {myAdj.total > 0 ? `+${vnd(myAdj.total)}` : myAdj.total < 0 ? `-${vnd(Math.abs(myAdj.total))}` : '0đ'}
                </p>
              </div>

              <div className="rounded-xl bg-white/90 p-2 border border-purple-100">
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
      <div className="mt-4 flex gap-1.5 rounded-2xl bg-white/70 p-1.5 backdrop-blur-sm border border-purple-100 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab('draw')}
          className={`flex-1 rounded-xl py-2 text-xs font-black transition-all ${
            activeTab === 'draw'
              ? 'bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          ✨ Bốc Thẻ May Mắn
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('inventory')}
          className={`relative flex-1 rounded-xl py-2 text-xs font-black transition-all ${
            activeTab === 'inventory'
              ? 'bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          🎒 Túi Khí Vận ({unusedCards.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex-1 rounded-xl py-2 text-xs font-black transition-all ${
            activeTab === 'history'
              ? 'bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          📜 Nhật Ký
        </button>
      </div>

      {/* 3. Tab Contents */}
      {activeTab === 'draw' && (
        <div className="mt-4 space-y-4">
          {/* Card 1: RÚT THẺ CƠ HỘI */}
          <FadeInItem delay={0.1} y={14}>
            <div className="relative overflow-hidden rounded-[30px] border-2 border-white bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500 p-5 text-white shadow-[0_16px_36px_rgba(249,115,22,0.28)]">
              <div
                aria-hidden
                className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 rounded-full bg-white/20 blur-2xl"
              />
              <div className="flex items-start justify-between">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/20 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-amber-100 backdrop-blur-sm">
                    🎲 Cơ Hội Đôi Lứa (1 ngày / 1 người mở)
                  </span>
                  <h3 className="mt-2 text-xl font-black">Thẻ Cơ Hội</h3>
                  <p className="mt-1 text-xs font-bold leading-relaxed text-amber-100/90">
                    Random từ <span className="font-black text-white">20.000đ – 100.000đ</span> (tiền lẻ vui nhộn).
                    Người mở <strong className="text-white underline">luôn nhận số dương (+)</strong>, đối xứng trừ (-) vào số tiền tháng của đối phương!
                  </p>
                </div>
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-3xl shadow-inner backdrop-blur-md">
                  🎲
                </div>
              </div>

              {/* Status Notice if someone opened today */}
              {todayChance && (
                <div className="mt-3 rounded-2xl bg-black/25 p-2.5 text-xs font-bold text-amber-100 border border-white/20">
                  {iOpenedChanceToday ? (
                    <p className="flex items-center gap-1 font-black text-white">
                      ✅ Bạn đã mở hôm nay: nhận +{vnd(todayChance.amount)} (đối xứng -{vnd(todayChance.amount)} cho {partnerMember?.name}).
                    </p>
                  ) : (
                    <p className="flex items-center gap-1 font-black text-amber-200">
                      ⏳ {partnerMember?.name} đã mở hôm nay (+{vnd(todayChance.amount)} cho người ấy, -{vnd(todayChance.amount)} cho bạn). Bạn không bị mất lượt tháng!
                    </p>
                  )}
                </div>
              )}

              <div className="mt-4 flex items-center justify-between border-t border-white/20 pt-3">
                <span className="text-xs font-bold text-amber-100">
                  {chanceCount >= 5 ? 'Đã dùng 5/5 lần tháng' : `Còn ${5 - chanceCount} lần tháng này`}
                </span>
                <Button
                  variant="primary"
                  loading={drawing}
                  disabled={Boolean(todayChance) || chanceCount >= 5}
                  onClick={handleDrawChance}
                  className="!w-auto !px-5 !py-2.5 !text-xs !font-black !bg-white !text-orange-600 !shadow-[0_4px_14px_rgba(0,0,0,0.15)] active:scale-95 disabled:opacity-50"
                >
                  {todayChance
                    ? iOpenedChanceToday
                      ? 'Đã mở hôm nay'
                      : 'Người ấy đã mở hôm nay'
                    : chanceCount >= 5
                      ? 'Hết lượt tháng'
                      : 'Bốc Thẻ Cơ Hội 🎲'}
                </Button>
              </div>
            </div>
          </FadeInItem>

          {/* Card 2: RÚT THẺ KHÍ VẬN */}
          <FadeInItem delay={0.15} y={14}>
            <div className="relative overflow-hidden rounded-[30px] border-2 border-white bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-500 p-5 text-white shadow-[0_16px_36px_rgba(124,58,237,0.28)]">
              <div
                aria-hidden
                className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 rounded-full bg-white/20 blur-2xl"
              />
              <div className="flex items-start justify-between">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/20 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-pink-100 backdrop-blur-sm">
                    🔮 Chiến Thuật Đôi Lứa
                  </span>
                  <h3 className="mt-2 text-xl font-black">Thẻ Khí Vận</h3>
                  <p className="mt-1 text-xs font-bold leading-relaxed text-purple-100/90">
                    Thu thập thẻ phép thuật vào <span className="font-black text-white">Túi Đồ</span>: Đòn Bẩy x1.25 – x2.0 lên đối phương, Hoán Đổi May Mắn, Đặc Quyền Vòi Vĩnh!
                  </p>
                </div>
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-3xl shadow-inner backdrop-blur-md">
                  🔮
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-white/20 pt-3">
                <span className="text-xs font-bold text-purple-100">
                  {fortuneCount >= 5 ? 'Đã dùng hết 5/5 lần' : `Còn ${5 - fortuneCount} lần tháng này`}
                </span>
                <Button
                  variant="primary"
                  loading={drawing}
                  disabled={myFortuneToday || fortuneCount >= 5}
                  onClick={handleDrawFortune}
                  className="!w-auto !px-5 !py-2.5 !text-xs !font-black !bg-white !text-purple-700 !shadow-[0_4px_14px_rgba(0,0,0,0.15)] active:scale-95 disabled:opacity-50"
                >
                  {myFortuneToday ? 'Đã rút hôm nay' : fortuneCount >= 5 ? 'Hết lượt tháng' : 'Bốc Thẻ Khí Vận 🔮'}
                </Button>
              </div>
            </div>
          </FadeInItem>

          {/* Tips Info Card */}
          <div className="rounded-2xl border border-purple-200/70 bg-white/80 p-3.5 text-xs text-slate-600 shadow-sm">
            <p className="font-black text-purple-950 flex items-center gap-1.5">
              <span>💡</span> Quy tắc Cơ Hội & Khí Vận:
            </p>
            <ul className="mt-1.5 list-disc pl-4 space-y-1 text-[11.5px] font-bold text-slate-600">
              <li><strong>Thẻ Cơ Hội:</strong> Trong ngày chỉ 1 người được mở. Ai mở trước sẽ nhận số dương (+), đối phương nhận đối xứng trừ (-). Người chưa mở không bị mất lượt tháng!</li>
              <li><strong>Thẻ Khí Vận:</strong> Mỗi người tự do rút 1 thẻ/ngày để cất vào <strong>Túi đồ</strong>, kích hoạt lên người yêu bất cứ lúc nào!</li>
              <li>Mỗi tháng tối đa 5 Thẻ Cơ Hội và 5 Thẻ Khí Vận cho mỗi người (tự động làm mới ngày 1 hàng tháng).</li>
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
                className={`rounded-full px-3 py-1.5 text-xs font-black transition-all ${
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
                        className="shrink-0 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-3.5 py-1.5 text-xs font-black text-white shadow-sm active:scale-95"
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
                      className="flex items-center justify-between rounded-2xl border border-white bg-white/90 p-3 shadow-sm"
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar value={m?.avatar || 'girl'} size={32} />
                        <div>
                          <p className="text-xs font-black text-[#1e1b4b]">
                            {m?.name}{' '}
                            <span className="font-bold text-slate-500">
                              {item.type === 'chance' ? 'mở Cơ Hội:' : 'nhận Khí Vận:'}
                            </span>{' '}
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-[11px] font-bold text-slate-400">{item.desc}</p>
                          <p className="text-[10px] font-semibold text-slate-400">{fmtDateTime(item.at)}</p>
                        </div>
                      </div>

                      {item.type === 'chance' && item.amount !== undefined && (
                        <div className="text-right">
                          <span className="block text-xs font-black text-emerald-600 tabular-nums">
                            +{vnd(item.amount)}
                          </span>
                          <span className="block text-[9.5px] font-bold text-rose-500 tabular-nums">
                            -{vnd(item.amount)} đối xứng
                          </span>
                        </div>
                      )}

                      {item.type === 'fortune' && (
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${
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

      {/* 6. REVEAL 3D FLIP CARD MODAL */}
      <AnimatePresence>
        {revealModal.open && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="relative flex w-full max-w-[340px] flex-col items-center">
              {/* Card Container with 3D Flip */}
              <div className="w-full [perspective:1000px]">
                <motion.div
                  className="relative h-[380px] w-full rounded-[32px] shadow-[0_20px_50px_rgba(0,0,0,0.35)] [transform-style:preserve-3d]"
                  animate={{ rotateY: revealModal.flipped ? 180 : 0 }}
                  transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                >
                  {/* CARD BACK */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center rounded-[32px] border-4 border-white/80 bg-gradient-to-tr from-[#3b0764] via-[#701a75] to-[#f43f5e] p-6 text-center text-white [backface-visibility:hidden]">
                    <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white/20 text-5xl shadow-inner backdrop-blur-md">
                      ✨
                    </div>
                    <h3 className="mt-4 text-xl font-black">
                      {revealModal.type === 'chance' ? 'Thẻ Cơ Hội' : 'Thẻ Khí Vận'}
                    </h3>
                    <p className="mt-1 text-xs font-bold text-pink-200">Đang lật mở vận may của bạn...</p>
                    <div className="mt-6 flex items-center gap-1.5 text-xs font-black text-amber-300">
                      <Sparkles size={16} className="animate-spin" />
                      <span>Chờ một chút nhé!</span>
                    </div>
                  </div>

                  {/* CARD FRONT */}
                  <div
                    className={`absolute inset-0 flex flex-col items-center justify-between rounded-[32px] border-4 border-white p-6 text-center text-white [backface-visibility:hidden] [transform:rotateY(180deg)] ${
                      revealModal.type === 'chance'
                        ? 'bg-gradient-to-b from-emerald-600 via-teal-600 to-emerald-800'
                        : 'bg-gradient-to-b from-indigo-700 via-purple-700 to-pink-600'
                    }`}
                  >
                    <div className="w-full">
                      <span className="inline-block rounded-full bg-white/20 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-white backdrop-blur-sm">
                        {revealModal.type === 'chance' ? '🎲 Thẻ Cơ Hội' : '🔮 Thẻ Khí Vận'}
                      </span>
                    </div>

                    {revealModal.type === 'chance' && revealModal.chance && (
                      <div className="my-auto">
                        <div className="text-4xl">🪙</div>
                        <h2 className="mt-2 text-3xl font-black tracking-tight tabular-nums text-white">
                          +{vnd(revealModal.chance.amount)}
                        </h2>
                        <h4 className="mt-2 text-base font-black text-white">
                          {revealModal.chance.title}
                        </h4>
                        <p className="mt-1 text-xs font-bold text-white/90">
                          {revealModal.chance.description}
                        </p>
                        <div className="mt-3.5 space-y-1 rounded-2xl bg-black/25 p-3 text-[11.5px] font-bold text-white border border-white/20">
                          <p className="font-black text-amber-200">
                            🎉 Bạn nhận: +{vnd(revealModal.chance.amount)}
                          </p>
                          <p className="text-white/80">
                            Đối xứng trừ -{vnd(revealModal.chance.amount)} vào tiền tháng của {partnerMember?.name}!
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

                    <Button
                      variant="primary"
                      onClick={() => {
                        setRevealModal((prev) => ({ ...prev, open: false }))
                        if (revealModal.type === 'fortune') {
                          setActiveTab('inventory')
                        }
                      }}
                      className="!w-full !py-3 !text-xs !font-black !bg-white !text-[#1e1b4b] shadow-lg active:scale-95"
                    >
                      {revealModal.type === 'fortune' ? 'Xem Túi Đồ Ngay 🎒' : 'Tuyệt Vời! 💖'}
                    </Button>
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
            <div className="flex items-center gap-3 rounded-2xl bg-purple-50 p-3 border border-purple-100">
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
                  className={`flex items-center gap-2 rounded-2xl border-2 p-2.5 text-left transition-all ${
                    targetMember !== myMemberId
                      ? 'border-purple-600 bg-purple-50 text-purple-950 font-black'
                      : 'border-slate-200 bg-white text-slate-600 font-bold'
                  }`}
                >
                  <Avatar value={partnerMember?.avatar || 'boy'} size={28} />
                  <div>
                    <p className="text-xs font-black">{partnerMember?.name ?? 'Người ấy'}</p>
                    <p className="text-[10px] text-slate-400">Đối phương</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTargetMember(myMemberId)}
                  className={`flex items-center gap-2 rounded-2xl border-2 p-2.5 text-left transition-all ${
                    targetMember === myMemberId
                      ? 'border-purple-600 bg-purple-50 text-purple-950 font-black'
                      : 'border-slate-200 bg-white text-slate-600 font-bold'
                  }`}
                >
                  <Avatar value={myMember?.avatar || 'girl'} size={28} />
                  <div>
                    <p className="text-xs font-black">{myMember?.name ?? 'Bản thân'}</p>
                    <p className="text-[10px] text-slate-400">Bản thân mình</p>
                  </div>
                </button>
              </div>
            </div>

            <div className="mt-5 flex gap-2">
              <Button
                variant="ghost"
                onClick={() => setActivatingCard(null)}
                className="flex-1 !py-3 !text-xs font-black"
              >
                Hủy
              </Button>
              <Button
                variant="violet"
                onClick={handleActivateCard}
                className="flex-1 !py-3 !text-xs font-black !bg-gradient-to-r !from-purple-600 !to-pink-500 !text-white"
              >
                Xác Nhận Dùng ⚡
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
