import { AnimatePresence, motion } from 'framer-motion'
import {
  Lock,
  Package,
  Sparkles,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar, FadeInItem, Modal, PageHeader } from '@/components/ui'
import { areDailyContributionsAwaitingConfirmation } from '@/domain/actions'
import { fmtDateTime, vnd } from '@/domain/format'
import { getMonthlyAdjustments } from '@/domain/stats'
import type { ChanceEvent, FortuneCard, MemberId } from '@/domain/types'
import { useStore } from '@/hooks/useStore'

function chanceIncreasesOpenerContribution(event: ChanceEvent) {
  return (event.transfer ?? 'partner_to_opener') === 'partner_to_opener'
}

function RollingContribution({ from, to, active, className }: { from: number; to: number; active: boolean; className: string }) {
  const [amount, setAmount] = useState(from)

  useEffect(() => {
    if (!active) {
      setAmount(from)
      return
    }

    const startedAt = performance.now()
    const duration = 1700
    const timer = window.setInterval(() => {
      const progress = Math.min(1, (performance.now() - startedAt) / duration)
      if (progress >= 1) {
        setAmount(to)
        window.clearInterval(timer)
        return
      }

      // Roll around a steadily moving value, like the daily random reveal,
      // then tighten the range until it lands exactly on the new contribution.
      const eased = 1 - (1 - progress) ** 2
      const center = from + (to - from) * eased
      const spread = Math.abs(to - from) * 0.35 * (1 - progress)
      const rolled = center + (Math.random() * 2 - 1) * spread
      setAmount(Math.max(0, Math.round(rolled / 1000) * 1000))
    }, 75)

    return () => window.clearInterval(timer)
  }, [active, from, to])

  return <span className={className}>{vnd(active ? amount : from)}</span>
}

function ScratchReveal({ onScratchStart, onRevealed }: { onScratchStart: () => void; onRevealed: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const scratching = useRef(false)
  const completed = useRef(false)
  const started = useRef(false)
  const lastPoint = useRef<{ x: number; y: number } | null>(null)
  const scratchedDistance = useRef(0)
  const scratchedTime = useRef(0)
  const lastMoveAt = useRef<number | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [scratchProgress, setScratchProgress] = useState(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const ratio = window.devicePixelRatio || 1
    canvas.width = Math.round(rect.width * ratio)
    canvas.height = Math.round(rect.height * ratio)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(ratio, ratio)
    const foil = ctx.createLinearGradient(0, 0, rect.width, rect.height)
    foil.addColorStop(0, '#f8d47a')
    foil.addColorStop(0.28, '#d9c9ff')
    foil.addColorStop(0.55, '#fff3c4')
    foil.addColorStop(0.78, '#f2b9e7')
    foil.addColorStop(1, '#c3b5fd')
    ctx.fillStyle = foil
    ctx.fillRect(0, 0, rect.width, rect.height)
    ctx.save()
    ctx.globalAlpha = 0.24
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    for (let x = -rect.height; x < rect.width + rect.height; x += 24) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x - rect.height, rect.height)
      ctx.stroke()
    }
    ctx.restore()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#4c1d95'
    ctx.font = '900 17px Nunito, system-ui, sans-serif'
    ctx.fillText('CÀO ĐỂ XEM KHOẢN GÓP', rect.width / 2, rect.height / 2 - 12)
    ctx.fillStyle = 'rgba(76,29,149,.72)'
    ctx.font = '800 12px Nunito, system-ui, sans-serif'
    ctx.fillText('Xem khoản góp mới của cả hai', rect.width / 2, rect.height / 2 + 18)
  }, [])

  const scratchAt = (canvas: HTMLCanvasElement, x: number, y: number) => {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineWidth = 52
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const prev = lastPoint.current
    ctx.beginPath()
    if (prev) {
      ctx.moveTo(prev.x, prev.y)
      ctx.lineTo(x, y)
      scratchedDistance.current += Math.hypot(x - prev.x, y - prev.y)
    } else {
      ctx.arc(x, y, 26, 0, Math.PI * 2)
    }
    ctx.stroke()
    lastPoint.current = { x, y }

    const now = performance.now()
    if (lastMoveAt.current !== null) scratchedTime.current += Math.min(100, now - lastMoveAt.current)
    lastMoveAt.current = now
    const distanceProgress = Math.min(1, scratchedDistance.current / (canvas.clientWidth * 5.5))
    const timeProgress = Math.min(1, scratchedTime.current / 1800)
    const progress = Math.min(distanceProgress, timeProgress)
    if (Math.floor(progress * 20) !== Math.floor(scratchProgress * 20)) setScratchProgress(progress)

    if (!completed.current && distanceProgress >= 1 && timeProgress >= 1) {
      completed.current = true
      setRevealed(true)
      onRevealed()
    }
  }

  if (revealed) return null

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 z-30 overflow-hidden rounded-[28px]"
    >
      <canvas
        ref={canvasRef}
        className="h-full w-full touch-none"
        onPointerDown={(event) => {
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          if (!started.current) {
            started.current = true
            onScratchStart()
          }
          scratching.current = true
          lastPoint.current = null
          lastMoveAt.current = performance.now()
          const rect = event.currentTarget.getBoundingClientRect()
          scratchAt(event.currentTarget, event.clientX - rect.left, event.clientY - rect.top)
        }}
        onPointerMove={(event) => {
          if (!scratching.current) return
          const rect = event.currentTarget.getBoundingClientRect()
          scratchAt(event.currentTarget, event.clientX - rect.left, event.clientY - rect.top)
        }}
        onPointerUp={() => {
          scratching.current = false
          lastPoint.current = null
          lastMoveAt.current = null
        }}
        onPointerCancel={() => {
          scratching.current = false
          lastPoint.current = null
          lastMoveAt.current = null
        }}
      />
      <div className="pointer-events-none absolute bottom-5 left-1/2 w-[68%] -translate-x-1/2 rounded-full bg-white/80 px-3 py-2 text-center shadow-sm backdrop-blur-sm">
        <div className="h-1 overflow-hidden rounded-full bg-violet-100">
          <div className="h-full rounded-full bg-violet-500 transition-[width] duration-150" style={{ width: `${Math.round(scratchProgress * 100)}%` }} />
        </div>
        <p className="mt-1 text-[9px] font-black text-violet-800">Cào thêm để mở thẻ</p>
      </div>
    </motion.div>
  )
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
  const [chanceOutcomeRevealed, setChanceOutcomeRevealed] = useState(false)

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
  const myTodayFortune = (state.fortuneCards ?? []).find((c) => c.date === today && c.member === myMemberId)
  const partnerTodayFortune = (state.fortuneCards ?? []).find((c) => c.date === today && c.member === partnerMemberId)
  const todayFortunes = (state.fortuneCards ?? []).filter((c) => c.date === today)
  const iOpenedChanceToday = !!todayChance && todayChance.member === myMemberId
  const canOpenChanceCard = areDailyContributionsAwaitingConfirmation(state, today)
  const canUseFortuneCard = canOpenChanceCard
  const todayReveal = state.reveals.find((r) => r.date === today)
  const findDailyContribution = (member: MemberId) =>
    (todayReveal
      ? state.contributions.find((item) => item.revealId === todayReveal.id && item.member === member)
      : undefined) ?? state.contributions.find((item) => item.date === today && item.member === member)
  const selectedDailyContribution = findDailyContribution(targetMember)
  const myDailyContribution = findDailyContribution(myMemberId)
  const partnerDailyContribution = findDailyContribution(partnerMemberId)
  const swapAmountsEqual =
    activatingCard?.effect === 'swap' &&
    myDailyContribution !== undefined &&
    partnerDailyContribution !== undefined &&
    myDailyContribution.amount === partnerDailyContribution.amount
  const multiplierIncrease = activatingCard?.effect === 'multiplier'
    ? Math.round((selectedDailyContribution?.amount ?? 0) * ((activatingCard.multiplier ?? 1.25) - 1))
    : 0

  const allMyCards = (state.fortuneCards ?? []).filter((c) => c.member === myMemberId)
  const unusedCards = allMyCards.filter((c) => !c.used)
  const usedCards = allMyCards.filter((c) => c.used)

  const displayedCards =
    inventoryFilter === 'unused' ? unusedCards : inventoryFilter === 'used' ? usedCards : allMyCards

  // Monthly balance adjustments
  const monthlyAdj = getMonthlyAdjustments(state, monthKey)
  const myAdj = monthlyAdj[myMemberId]
  const partnerAdj = monthlyAdj[partnerMemberId]

  const openingChance = revealModal.type === 'chance' ? revealModal.chance : undefined
  const chanceFinalAmountFor = (member: MemberId) => openingChance?.resultingAmounts?.[member]
    ?? state.contributions.find((item) => item.member === member && item.date === openingChance?.date)?.amount
    ?? 0
  const chanceOpenerDelta = openingChance
    ? (chanceIncreasesOpenerContribution(openingChance) ? openingChance.amount : -openingChance.amount)
    : 0
  const chanceStartingAmountFor = (member: MemberId) => chanceFinalAmountFor(member)
    - (member === openingChance?.member ? chanceOpenerDelta : -chanceOpenerDelta)

  // Handle Draw Chance
  const handleDrawChance = async () => {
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
    setChanceOutcomeRevealed(false)
    const shuffleStartedAt = performance.now()
    setRevealModal({ open: true, type: 'chance', flipped: false, loading: true })
    try {
      const res = await run(repo.drawChance(myMemberId))
      if (res) {
        setTimeout(() => {
          setRevealModal({ open: true, type: 'chance', chance: res.event, flipped: true, loading: false })
          toast('Vuốt lên thẻ để xem kết quả Cơ Hội!')
        }, Math.max(0, 1450 - (performance.now() - shuffleStartedAt)))
      } else setRevealModal((prev) => ({ ...prev, open: false, loading: false }))
    } catch {
      setRevealModal((prev) => ({ ...prev, open: false, loading: false }))
    } finally {
      setDrawing(false)
    }
  }

  // Handle Draw Fortune
  const handleDrawFortune = async () => {
    if (myTodayFortune) {
      toast('Bạn đã mở Thẻ Khí Vận hôm nay. Mỗi người có một lượt riêng mỗi ngày!')
      return
    }
    if (fortuneCount >= 5) {
      toast('Bạn đã dùng hết 5 lượt khí vận tháng này.')
      return
    }

    setDrawing(true)
    const shuffleStartedAt = performance.now()
    setRevealModal({ open: true, type: 'fortune', flipped: false, loading: true })
    try {
      const res = await run(repo.drawFortune(myMemberId))
      if (res) {
        setTimeout(() => {
          setRevealModal({ open: true, type: 'fortune', fortune: res.card, flipped: true, loading: false })
          celebrate()
          toast(`Đã lưu ${res.card.name} vào túi đồ.`)
        }, Math.max(0, 1450 - (performance.now() - shuffleStartedAt)))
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
        if (activatingCard.effect === 'multiplier') {
          const newAmount = (selectedDailyContribution?.amount ?? 0) + multiplierIncrease
          toast(`Khoản góp hôm nay của ${targetName} đã tăng lên ${vnd(newAmount)}. Cần xác nhận lại 2/2.`)
        } else if (activatingCard.effect === 'swap') {
          celebrate()
          toast(`Đã hoán đổi tiền góp hôm nay: ${myMember?.name ?? 'Bạn'} ${vnd(partnerDailyContribution?.amount ?? 0)}, ${partnerMember?.name ?? 'Người ấy'} ${vnd(myDailyContribution?.amount ?? 0)}. Cần xác nhận lại 2/2.`)
        } else {
          celebrate()
          toast(`Đã kích hoạt ${activatingCard.name} lên ${targetName}.`)
        }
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
      className="relative flex min-h-[100dvh] flex-col overflow-hidden px-4 pb-[calc(108px+env(safe-area-inset-bottom))] text-[#1e1b4b]"
      style={{
        paddingTop: 'calc(14px + env(safe-area-inset-top, 0px))',
        backgroundColor: '#d8f0ff',
        backgroundImage: 'linear-gradient(180deg,#b8e1ff 0%,#d8f0ff 30%,#e8f8dc 54%,#fdf2f7 78%,#fde8f1 100%)',
      }}
    >
      {/* Page Header */}
      <PageHeader
        className="order-0"
        title={<span className="!text-[#172554]">Cơ Hội & Khí Vận</span>}
        onBack={() => nav('/')}
        right={
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className="relative flex items-center gap-1.5 rounded-full border border-violet-200 bg-white/90 px-3 py-1.5 text-xs font-black text-violet-700 shadow-sm transition-transform active:scale-95"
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

      {/* Couple luck dashboard */}
      {activeTab === 'draw' && <FadeInItem delay={0.05} y={12} className="order-4">
        <section className="relative mt-3 overflow-hidden rounded-[30px] border-2 border-white bg-white/90 p-4 shadow-[0_14px_30px_rgba(99,102,241,.13)] backdrop-blur-xl">
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex -space-x-2">
                <Avatar value={myMember?.avatar || 'girl'} size={38} className="ring-2 ring-white" />
                <Avatar value={partnerMember?.avatar || 'boy'} size={38} className="ring-2 ring-white" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[.16em] text-indigo-500">Tổng quan tháng</p>
                <h2 className="truncate text-sm font-black text-[#1e1b4b]">{myMember?.name} & {partnerMember?.name}</h2>
                <p className="text-[11px] font-bold text-slate-500">Tháng {monthKey.slice(5)} · tối đa 5 lượt mỗi loại</p>
              </div>
            </div>
            <div className="shrink-0 rounded-2xl border border-indigo-100 bg-indigo-50 px-3 py-2 text-center">
              <p className="text-[9px] font-black uppercase tracking-wide text-indigo-500">Hôm nay</p>
              <p className="mt-0.5 text-[11px] font-black text-indigo-900">
                {todayChance ? 'Cơ Hội đã mở' : canOpenChanceCard ? 'Cơ Hội sẵn sàng' : 'Cần góp chờ 2/2'}
              </p>
            </div>
          </div>

          <div className="relative mt-3 grid grid-cols-2 gap-2.5">
            {[
              { id: myMemberId, member: myMember, adj: myAdj },
              { id: partnerMemberId, member: partnerMember, adj: partnerAdj },
            ].map((col) => {
              const isMale = col.member?.gender === 'male'
              return (
                <div
                  key={col.id}
                  className={`rounded-2xl border p-2.5 ${
                    isMale ? 'border-sky-200/80 bg-sky-50/75' : 'border-pink-200/80 bg-pink-50/75'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <Avatar value={col.member?.avatar || (isMale ? 'boy' : 'girl')} size={20} />
                    <span className="truncate text-[11px] font-black text-[#1e1b4b]">
                      {col.member?.name ?? ''}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {col.adj.chanceNet !== 0 && (
                      <span
                        className={`rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-black tabular-nums shadow-sm ${
                          col.adj.chanceNet < 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        Cơ Hội {col.adj.chanceNet < 0 ? '-' : '+'}{vnd(Math.abs(col.adj.chanceNet))}
                      </span>
                    )}
                    {col.adj.fortuneIncrease !== 0 && (
                      <span
                        className={`rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-black tabular-nums shadow-sm ${
                          col.adj.fortuneIncrease < 0 ? 'text-emerald-600' : 'text-violet-700'
                        }`}
                      >
                        Khí Vận {col.adj.fortuneIncrease < 0 ? '-' : '+'}{vnd(Math.abs(col.adj.fortuneIncrease))}
                      </span>
                    )}
                    {col.adj.chanceNet === 0 && col.adj.fortuneIncrease === 0 && (
                      <span className="text-[10px] font-bold text-slate-400">Chưa có biến động</span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="relative mt-3 grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50 p-2.5">
              <div className="flex items-center justify-between text-[11px] font-black text-amber-900"><span>Cơ Hội</span><span>{chanceCount}/5</span></div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-amber-100"><div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${(chanceCount / 5) * 100}%` }} /></div>
              <p className="mt-1 text-[10px] font-bold text-amber-700">{todayChance ? `Cơ Hội hôm nay: ${vnd(todayChance.amount)}` : 'Một lượt chung mỗi ngày'}</p>
            </div>
            <div className="rounded-2xl border border-violet-200/80 bg-violet-50 p-2.5">
              <div className="flex items-center justify-between text-[11px] font-black text-violet-900"><span>Khí Vận</span><span>{fortuneCount}/5</span></div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-violet-100"><div className="h-full rounded-full bg-violet-400 transition-all" style={{ width: `${(fortuneCount / 5) * 100}%` }} /></div>
              <p className="mt-1 text-[10px] font-bold text-violet-700">{myTodayFortune ? 'Bạn đã rút hôm nay' : partnerTodayFortune ? `${partnerMember?.name} đã rút · lượt bạn còn` : 'Một lượt riêng mỗi người/ngày'}</p>
            </div>
          </div>
        </section>
      </FadeInItem>}
      {/* 2. Mode Tabs */}
      <div className="order-1 mx-auto mt-4 grid w-full max-w-[360px] grid-cols-3 gap-1 rounded-full border-2 border-white bg-white/85 p-1 shadow-[0_6px_18px_rgba(30,27,75,.08)] backdrop-blur-md">
        <button
          type="button"
          onClick={() => setActiveTab('draw')}
          className={`flex-1 rounded-full py-2 px-1 text-[11.5px] font-black transition-all whitespace-nowrap text-center ${
            activeTab === 'draw'
              ? 'bg-[#7c3aed] text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Bốc thẻ
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('inventory')}
          className={`relative flex-1 rounded-full py-2 px-1 text-[11.5px] font-black transition-all whitespace-nowrap text-center ${
            activeTab === 'inventory'
              ? 'bg-[#7c3aed] text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Túi đồ ({unusedCards.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex-1 rounded-full py-2 px-1 text-[11.5px] font-black transition-all whitespace-nowrap text-center ${
            activeTab === 'history'
              ? 'bg-[#7c3aed] text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Nhật ký
        </button>
      </div>

      {/* Two side-by-side luck cards */}
      {activeTab === 'draw' && (
        <div className="order-2 mt-4 space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[.16em] text-indigo-500">Lượt hôm nay</p>
              <p className="mt-0.5 text-sm font-black text-[#1e1b4b]">Chọn một thẻ cho đôi mình</p>
            </div>
            <div className="flex shrink-0 items-center rounded-full border-2 border-white bg-white/85 py-1 pl-1 pr-2.5 shadow-sm">
              <div className="flex -space-x-2">
                <Avatar value={myMember?.avatar || 'girl'} size={24} className="ring-2 ring-white" />
                <Avatar value={partnerMember?.avatar || 'boy'} size={24} className="ring-2 ring-white" />
              </div>
              <span className="ml-2 text-[9px] font-black text-violet-700">{todayChance ? 'Cơ Hội đã mở' : '1 lượt chung'}</span>
            </div>
          </div>

          {!canOpenChanceCard && !todayChance && (
            <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] font-extrabold leading-relaxed text-amber-900">
              <Lock size={15} className="mt-0.5 shrink-0" />
              <span>Cơ Hội sẽ mở khi có kết quả hôm nay và khoản góp của mỗi người vẫn đang chờ xác nhận 2/2.</span>
            </div>
          )}

          <div className="grid grid-cols-2 items-stretch gap-3">
            <FadeInItem delay={0.08} y={12} className="h-full">
              <motion.section whileHover={{ y: -6, rotate: -0.35 }} whileTap={{ scale: 0.985 }} transition={{ type: 'spring', stiffness: 300, damping: 22 }} className="group relative flex h-full min-h-[390px] flex-col overflow-hidden rounded-[30px] border border-white bg-gradient-to-b from-[#fff8ed] via-white to-white shadow-[0_16px_36px_rgba(234,145,54,.16)] ring-1 ring-amber-200/70">
                <div className="relative min-h-[158px] overflow-hidden bg-gradient-to-br from-[#f6a928] via-[#ff8752] to-[#ed6290] px-3.5 pb-3.5 pt-3 text-white">
                  <motion.div aria-hidden className="absolute inset-y-0 -left-1/2 w-1/2 skew-x-[-22deg] bg-gradient-to-r from-transparent via-white/25 to-transparent" animate={{ x: ['0%', '360%'] }} transition={{ duration: 4.5, repeat: Infinity, repeatDelay: 1.8, ease: 'easeInOut' }} />
                  <motion.div aria-hidden className="absolute -right-8 -top-12 h-36 w-36 rounded-full border border-white/30" animate={{ rotate: 360, scale: [1, 1.04, 1] }} transition={{ rotate: { duration: 24, repeat: Infinity, ease: 'linear' }, scale: { duration: 4, repeat: Infinity } }} />
                  <div aria-hidden className="absolute -right-2 top-5 h-24 w-24 rounded-full border border-dashed border-white/40" />
                  <motion.div aria-hidden animate={{ y: [0, -5, 0], rotate: [0, 8, 0] }} transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }} className="absolute right-5 top-8 grid h-[68px] w-[68px] place-items-center rounded-[24px] border border-white/45 bg-white/20 text-white shadow-[0_10px_24px_rgba(120,52,21,.2)] backdrop-blur-sm"><Sparkles size={29} strokeWidth={1.8} /></motion.div>
                  <div className="relative z-10 flex items-center justify-between">
                    <span className="rounded-full border border-white/40 bg-white/15 px-2 py-1 text-[8px] font-black uppercase tracking-[.14em]">Lá bài đôi mình</span>
                    <span className="rounded-full bg-[#8b3c30]/20 px-2 py-1 text-[9px] font-black text-white backdrop-blur-sm">{chanceCount}/5 lượt</span>
                  </div>
                  <div className="relative z-10 mt-5 max-w-[62%]">
                    <h3 className="text-[22px] font-black leading-none tracking-tight text-white drop-shadow-sm">Cơ Hội</h3>
                    <p className="mt-2 text-[10px] font-bold leading-snug text-white/90">Một cú xoay bất ngờ cho quỹ hôm nay.</p>
                  </div>
                  <span className="absolute bottom-3 right-4 text-[8px] font-black uppercase tracking-[.2em] text-white/70">01 · DUO</span>
                </div>

                <div className="relative flex flex-1 flex-col px-3.5 pb-3.5">
                  <AnimatePresence mode="wait" initial={false}>
                    {todayChance ? (
                      <motion.div key={todayChance.id} initial={{ opacity: 0, scale: .9, rotateY: -18 }} animate={{ opacity: 1, scale: 1, rotateY: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 18 }} className={`relative my-3 flex min-h-[170px] flex-1 flex-col items-center justify-center overflow-hidden rounded-[24px] border p-3 text-center shadow-[0_12px_24px_rgba(180,115,46,.12)] ${chanceIncreasesOpenerContribution(todayChance) ? 'border-rose-200 bg-gradient-to-br from-rose-100 via-white to-orange-50' : 'border-amber-200 bg-gradient-to-br from-amber-100 via-white to-pink-50'}`}>
                        <div aria-hidden className="absolute inset-1.5 rounded-[18px] border border-white/90" />
                        <div aria-hidden className="absolute -right-8 -top-8 h-24 w-24 rounded-full border border-amber-300/60" />
                        <div className="relative grid h-10 w-10 place-items-center rounded-[14px] border border-white bg-gradient-to-br from-amber-400 to-rose-400 text-white shadow-md"><Sparkles size={20} /></div>
                        <span className="relative mt-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[7px] font-black uppercase tracking-[.14em] text-amber-700 shadow-sm">Đã lật · hôm nay</span>
                        <p className="relative mt-1.5 line-clamp-1 text-[10px] font-black text-[#643b25]">{todayChance.title}</p>
                        <p className={`relative mt-0.5 text-xl font-black tabular-nums ${chanceIncreasesOpenerContribution(todayChance) ? 'text-rose-600' : 'text-amber-700'}`}>{vnd(todayChance.amount)}</p>
                        <p className="relative line-clamp-1 text-[8px] font-bold text-slate-500">{todayChance.description}</p>
                      </motion.div>
                    ) : (
                      <motion.div key="chance-face-down" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: .92, rotateY: 12 }} className="relative my-3 flex min-h-[170px] flex-1 flex-col items-center justify-center overflow-hidden rounded-[24px] border border-amber-200/80 bg-[radial-gradient(circle_at_50%_35%,#fff_0%,#fff8e8_55%,#ffedcf_100%)] shadow-inner">
                        <motion.div aria-hidden animate={{ rotate: 360 }} transition={{ duration: 22, repeat: Infinity, ease: 'linear' }} className="absolute h-28 w-28 rounded-full border border-dashed border-amber-300/70" />
                        <motion.div aria-hidden animate={{ y: [0, -5, 0], scale: [1, 1.04, 1] }} transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }} className="relative grid h-16 w-16 place-items-center rounded-[22px] border border-white bg-gradient-to-br from-amber-300 via-orange-300 to-rose-300 text-3xl font-black text-white shadow-[0_10px_24px_rgba(225,135,51,.25)]">?</motion.div>
                        <p className="relative mt-3 text-[10px] font-black text-amber-800">Lá bài đang chờ lật</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <div className="mt-auto pt-3">
                    <div className="mb-1.5 flex items-center justify-between text-[9px] font-black text-slate-500"><span>Lượt trong tháng</span><span>{chanceCount}/5</span></div>
                    <div className="mb-2.5 h-1.5 overflow-hidden rounded-full bg-amber-100"><div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${Math.min(100, chanceCount / 5 * 100)}%` }} /></div>
                    {todayChance ? (
                      <div className="rounded-xl bg-amber-100 px-2 py-2 text-center text-[10px] font-black text-amber-800">Đã mở hôm nay</div>
                    ) : (
                    <button type="button" disabled={drawing || !canOpenChanceCard || chanceCount >= 5} onClick={handleDrawChance} className="btn btn-sm w-full !rounded-2xl !shadow-[0_7px_18px_rgba(225,135,51,.23)] transition-all hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none">
                        {drawing ? 'Đang mở…' : chanceCount >= 5 ? 'Hết lượt tháng' : !canOpenChanceCard ? 'Cần góp chờ 2/2' : 'Mở Cơ Hội'}
                      </button>
                    )}
                  </div>
                </div>
              </motion.section>
            </FadeInItem>

            <FadeInItem delay={0.13} y={12} className="h-full">
              <motion.section whileHover={{ y: -6, rotate: 0.35 }} whileTap={{ scale: 0.985 }} transition={{ type: 'spring', stiffness: 300, damping: 22 }} className="group relative flex h-full min-h-[390px] flex-col overflow-hidden rounded-[30px] border border-white bg-gradient-to-b from-[#f5f4ff] via-white to-white shadow-[0_16px_36px_rgba(108,91,220,.17)] ring-1 ring-violet-200/70">
                <div className="relative min-h-[158px] overflow-hidden bg-gradient-to-br from-[#438ce9] via-[#775be8] to-[#b450ce] px-3.5 pb-3.5 pt-3 text-white">
                  <motion.div aria-hidden className="absolute inset-y-0 -left-1/2 w-1/2 skew-x-[-22deg] bg-gradient-to-r from-transparent via-white/25 to-transparent" animate={{ x: ['0%', '360%'] }} transition={{ duration: 5, repeat: Infinity, repeatDelay: 2, ease: 'easeInOut' }} />
                  <motion.div aria-hidden className="absolute -right-8 -top-12 h-36 w-36 rounded-full border border-white/30" animate={{ rotate: -360, scale: [1, 1.05, 1] }} transition={{ rotate: { duration: 30, repeat: Infinity, ease: 'linear' }, scale: { duration: 5, repeat: Infinity } }} />
                  <div aria-hidden className="absolute -right-2 top-5 h-24 w-24 rounded-full border border-dashed border-white/40" />
                  <motion.div aria-hidden animate={{ y: [0, -5, 0], rotate: [0, -7, 0] }} transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }} className="absolute right-5 top-8 h-[68px] w-[54px] rotate-[9deg] rounded-[15px] border border-white/70 bg-gradient-to-br from-white/45 to-white/10 shadow-[0_10px_24px_rgba(49,36,130,.28)] backdrop-blur-sm"><div className="absolute inset-1.5 grid place-items-center rounded-[10px] border border-white/50"><Package size={24} strokeWidth={1.8} /></div></motion.div>
                  <motion.div aria-hidden animate={{ y: [0, -4, 0], rotate: [0, -5, 0] }} transition={{ duration: 3.6, repeat: Infinity, delay: 0.25, ease: 'easeInOut' }} className="absolute right-[58px] top-10 h-[56px] w-[43px] rotate-[-11deg] rounded-[12px] border border-white/45 bg-white/25 shadow-md" />
                  <div className="relative z-10 flex items-center justify-between">
                    <span className="rounded-full border border-white/40 bg-white/15 px-2 py-1 text-[8px] font-black uppercase tracking-[.14em]">Bộ sưu tập riêng</span>
                    <span className="rounded-full bg-[#38277d]/25 px-2 py-1 text-[9px] font-black text-white backdrop-blur-sm">{fortuneCount}/5 lượt</span>
                  </div>
                  <div className="relative z-10 mt-5 max-w-[62%]">
                    <h3 className="text-[22px] font-black leading-none tracking-tight text-white drop-shadow-sm">Khí Vận</h3>
                    <p className="mt-2 text-[10px] font-bold leading-snug text-white/90">Tích thẻ hay, chọn đúng thời điểm.</p>
                  </div>
                  <span className="absolute bottom-3 right-4 text-[8px] font-black uppercase tracking-[.2em] text-white/70">02 · LUCK</span>
                </div>

                <div className="relative flex flex-1 flex-col px-3.5 pb-3.5">
                  <AnimatePresence mode="wait" initial={false}>
                    {todayFortunes.length > 0 ? (
                      <motion.div key={todayFortunes.map((card) => card.id).join('-')} initial={{ opacity: 0, scale: .94, rotateY: -12 }} animate={{ opacity: 1, scale: 1, rotateY: 0 }} transition={{ type: 'spring', stiffness: 240, damping: 20 }} className="my-3 flex min-h-[170px] flex-1 flex-col gap-2 overflow-y-auto rounded-[24px] border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-sky-50 p-2.5 shadow-inner">
                        {todayFortunes.map((card) => (
                          <motion.div key={card.id} whileHover={{ y: -2 }} className="relative flex min-h-[72px] flex-1 items-center gap-2.5 overflow-hidden rounded-[18px] border border-white bg-gradient-to-r from-white via-[#fbfaff] to-[#f2efff] px-2.5 py-2 shadow-[0_7px_18px_rgba(108,91,220,.13)] ring-1 ring-violet-100">
                            <div aria-hidden className="absolute -right-5 -top-8 h-20 w-20 rounded-full border border-violet-100" />
                            <div className="relative grid h-12 w-12 shrink-0 place-items-center rounded-[16px] border border-white bg-gradient-to-br from-sky-200 via-violet-200 to-fuchsia-200 text-2xl shadow-[0_5px_14px_rgba(108,91,220,.15)]">{card.icon}</div>
                            <div className="min-w-0 text-left">
                              <p className="truncate text-[7px] font-black uppercase tracking-[.12em] text-violet-600">{state.journey?.members[card.member]?.name} · Đã mở</p>
                              <p className="relative mt-0.5 line-clamp-2 text-[10px] font-black leading-tight text-[#39216f]">{card.name}</p>
                              <p className="relative mt-0.5 line-clamp-1 text-[8px] font-bold text-slate-500">{card.description}</p>
                            </div>
                          </motion.div>
                        ))}
                        {!myTodayFortune && <p className="mt-auto text-center text-[8px] font-black text-violet-600">Bạn vẫn còn lượt rút hôm nay</p>}
                      </motion.div>
                    ) : (
                      <motion.div key="fortune-face-down" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: .92, rotateY: 12 }} className="relative my-3 flex min-h-[170px] flex-1 flex-col items-center justify-center overflow-hidden rounded-[24px] border border-violet-200/80 bg-[radial-gradient(circle_at_50%_35%,#fff_0%,#f7f4ff_55%,#ebe7ff_100%)] shadow-inner">
                        <motion.div aria-hidden animate={{ rotate: -360 }} transition={{ duration: 26, repeat: Infinity, ease: 'linear' }} className="absolute h-28 w-28 rounded-full border border-dashed border-violet-300/70" />
                        <motion.div aria-hidden animate={{ y: [0, -5, 0], rotate: [0, 4, -4, 0] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }} className="relative grid h-[68px] w-[54px] place-items-center rounded-[16px] border border-white bg-gradient-to-br from-sky-400 via-violet-400 to-fuchsia-400 text-2xl font-black text-white shadow-[0_10px_24px_rgba(108,91,220,.25)]">✦</motion.div>
                        <p className="relative mt-3 text-[10px] font-black text-violet-800">Thẻ Khí Vận của bạn</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <div className="mt-auto pt-3">
                    <div className="mb-1.5 flex items-center justify-between text-[9px] font-black text-slate-500"><span>Lượt trong tháng</span><span>{fortuneCount}/5</span></div>
                    <div className="mb-2.5 h-1.5 overflow-hidden rounded-full bg-violet-100"><div className="h-full rounded-full bg-violet-400 transition-all" style={{ width: `${Math.min(100, fortuneCount / 5 * 100)}%` }} /></div>
                    {myTodayFortune ? (
                      <div className="rounded-xl bg-violet-100 px-2 py-2 text-center text-[10px] font-black text-violet-800">Bạn đã mở thẻ hôm nay</div>
                    ) : (
                      <button type="button" disabled={drawing || fortuneCount >= 5} onClick={handleDrawFortune} className="btn btn-violet btn-sm w-full !rounded-2xl !shadow-[0_7px_18px_rgba(115,91,220,.23)] transition-all hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none">
                        {drawing ? 'Đang rút…' : fortuneCount >= 5 ? 'Hết lượt tháng' : 'Rút Khí Vận'}
                      </button>
                    )}
                  </div>
                </div>
              </motion.section>
            </FadeInItem>
          </div>

          <div className="rounded-[24px] border-2 border-white bg-white/90 p-3.5 text-[11px] font-bold leading-relaxed text-slate-600 shadow-[0_8px_20px_rgba(143,124,240,.1)]">
            <p className="font-black text-[#1e1b4b]">Điều kiện sử dụng</p>
            <p className="mt-1">Cơ Hội cần cả hai khoản góp chờ xác nhận 2/2 và có một lượt chung mỗi ngày. Mỗi người tự rút một Khí Vận mỗi ngày; muốn kích hoạt thẻ đã cất thì cả hai khoản góp cũng cần chờ xác nhận 2/2.</p>
          </div>
        </div>
      )}
      {/* 4. Tab Túi Khí Vận (Inventory) */}
      {activeTab === 'inventory' && (
        <div className="order-2 mt-4 space-y-3.5">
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
                  ? 'bg-[#7c3aed] text-white shadow-sm'
                  : 'border border-white bg-white/90 text-slate-600 hover:bg-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {!canUseFortuneCard && (
            <div className="flex items-start gap-2 rounded-2xl border border-violet-200 bg-violet-50 px-3 py-2.5 text-[11px] font-extrabold leading-relaxed text-violet-900">
              <Lock size={15} className="mt-0.5 shrink-0" />
              <span>Chỉ sử dụng thẻ khi khoản góp của cả hai hôm nay vẫn đang chờ xác nhận 2/2. Bạn vẫn có thể rút và cất thẻ trước.</span>
            </div>
          )}

          {displayedCards.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-[28px] border-2 border-white bg-white/90 p-8 text-center shadow-[0_12px_28px_rgba(143,124,240,.14)]">
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-violet-50 text-violet-500"><Package size={28} /></div>
              <h4 className="mt-3 text-sm font-black text-slate-700">Túi đồ trống</h4>
              <p className="mt-1 max-w-[240px] text-xs font-bold text-slate-500">
                {inventoryFilter === 'unused'
                  ? 'Bạn chưa có Thẻ Khí Vận nào trong túi. Hãy rút thẻ để tích lũy nhé.'
                  : 'Không có thẻ nào trong mục này.'}
              </p>
              {inventoryFilter === 'unused' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('draw')}
                  className="btn btn-sm btn-violet mt-3 !w-auto !px-4 !py-2 !text-xs active:scale-95"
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
                  className={`overflow-hidden rounded-[24px] border-2 p-3.5 transition-all ${
                    card.used
                      ? 'border-slate-200 bg-slate-50/80 opacity-70'
                      : 'border-white bg-white/95 shadow-[0_8px_22px_rgba(143,124,240,.12)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-50 text-2xl">
                        {card.icon}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h4 className="min-w-0 truncate text-sm font-black text-[#1e1b4b]">{card.name}</h4>
                          {card.multiplier && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.2 text-[10px] font-black text-amber-800">
                              x{card.multiplier}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 break-words text-xs font-bold text-slate-500">{card.description}</p>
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
                        disabled={!canUseFortuneCard || usingFortuneCard}
                        title={!canUseFortuneCard ? 'Cả hai khoản góp hôm nay cần vẫn đang chờ xác nhận 2/2' : undefined}
                        onClick={() => {
                          setActivatingCard(card)
                          setTargetMember(myMemberId === 'a' ? 'b' : 'a')
                        }}
                        className="btn btn-sm btn-violet ml-auto h-auto min-h-9 w-auto max-w-[88px] shrink-0 whitespace-normal !px-2 !py-1.5 text-center !text-[11px] leading-tight disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none"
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
        <div className="order-2 mt-4 space-y-3">
          <div>
            <h4 className="text-base font-black text-[#1e1b4b]">Lịch sử thẻ</h4>
            <p className="mt-0.5 text-xs font-bold text-slate-500">Các lượt Cơ Hội và Khí Vận gần đây.</p>
          </div>

          {allChanceEvents.length === 0 && allFortuneCards.length === 0 ? (
            <div className="rounded-[26px] border-2 border-white bg-white/90 p-8 text-center text-xs font-bold text-slate-500 shadow-[0_12px_28px_rgba(143,124,240,.14)]">
              Chưa có lượt mở thẻ hoặc kích hoạt nào.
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
                  bonus: (f.contributionBonus || 0) + (f.appliedBonus || 0),
                  swapDelta: f.swapDelta?.[myMemberId] ?? 0,
                })),
              ]
                .sort((a, b) => b.at.localeCompare(a.at))
                .slice(0, 30)
                .map((item) => {
                  const m = state.journey?.members[item.member]
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-[22px] border-2 border-white bg-white/95 p-3 shadow-[0_8px_20px_rgba(143,124,240,.1)]"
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
                          <span className="block text-xs font-black text-amber-700">{vnd(item.amount)}</span>
                          <span className="block text-[10px] font-bold text-slate-500 whitespace-nowrap">Giá trị Cơ Hội</span>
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
                          {item.used && item.bonus > 0 && (
                            <span className="mt-0.5 block text-[10px] font-black text-purple-700 tabular-nums">
                              +{vnd(item.bonus)}
                            </span>
                          )}
                          {item.used && item.bonus === 0 && item.swapDelta !== 0 && (
                            <span
                              className={`mt-0.5 block text-[10px] font-black tabular-nums ${
                                item.swapDelta < 0 ? 'text-emerald-600' : 'text-violet-700'
                              }`}
                            >
                              {item.swapDelta < 0 ? '-' : '+'}{vnd(Math.abs(item.swapDelta))}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
            </div>
          )}
        </div>
      )}

      {/* Chance scratch / Fortune card reveal */}
      <AnimatePresence>
        {revealModal.open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-[#1e1b4b]/45 p-4 backdrop-blur-md"
            style={{ backgroundImage: 'radial-gradient(circle at 50% 42%, rgba(139,92,246,.4), transparent 48%), radial-gradient(circle at 12% 88%, rgba(244,114,182,.18), transparent 36%)' }}
          >
            <div className="relative w-full max-w-[350px]">
              <motion.div aria-hidden animate={{ scale: [0.96, 1.06, 0.96], opacity: [0.35, 0.7, 0.35] }} transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }} className={`absolute -inset-5 rounded-[38px] bg-gradient-to-r blur-2xl ${revealModal.type === 'chance' ? 'from-amber-300/80 via-orange-300/60 to-pink-300/70' : 'from-sky-300/70 via-violet-300/80 to-fuchsia-300/70'}`} />
              <div
                className="relative h-[455px] w-full"
              >
                {/* Animated card back while the result is being prepared */}
                <div
                  className="absolute inset-0 flex flex-col items-center overflow-hidden rounded-[28px] border-2 border-white p-5 text-[#1e1b4b] shadow-[0_12px_28px_rgba(143,124,240,.18)]"
                  style={{
                    background: revealModal.type === 'chance' ? '#fff7e4' : '#f5f1ff',
                    opacity: revealModal.flipped ? 0 : 1,
                    transform: revealModal.flipped ? 'scale(.78) rotate(-7deg)' : 'scale(1) rotate(0deg)',
                    zIndex: revealModal.flipped ? 0 : 2,
                    pointerEvents: revealModal.flipped ? 'none' : 'auto',
                    transition: 'opacity 260ms ease, transform 480ms cubic-bezier(.2,.75,.25,1)',
                  }}
                >
                  <div aria-hidden className="absolute inset-2 rounded-[22px] border border-amber-200/70" />
                  <div className="relative z-10 flex w-full items-center justify-between text-[9px] font-black uppercase tracking-[.2em] text-slate-500">
                    <span>Piggy Duo</span><span>{revealModal.type === 'chance' ? 'Cơ Hội' : 'Khí Vận'}</span>
                  </div>
                  <div className="relative z-10 my-auto flex flex-col items-center">
                    <div className="relative h-[156px] w-[156px]">
                      {[0, 1, 2].map((index) => (
                        <motion.div
                          key={index}
                          animate={revealModal.loading
                            ? { x: [index * 7 - 7, 18 - index * 7, index * 7 - 7], y: [index * 3, -7 - index * 2, index * 3], rotate: [index * 8 - 8, 13 - index * 13, index * 8 - 8], scale: [1, 1.03, 1] }
                            : { x: 0, y: -index * 4, rotate: 0, scale: 1 }}
                          transition={{ duration: revealModal.loading ? 0.62 + index * 0.08 : 0.3, repeat: revealModal.loading ? Infinity : 0, ease: 'easeInOut', delay: index * 0.035 }}
                          className={`absolute left-[24px] top-[8px] flex h-[132px] w-[108px] flex-col items-center justify-between overflow-hidden rounded-[20px] border-2 border-white p-2.5 text-white shadow-[0_10px_24px_rgba(49,46,129,.24)] ${revealModal.type === 'chance' ? 'bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500' : 'bg-gradient-to-br from-sky-500 via-violet-500 to-fuchsia-500'}`}
                          style={{ zIndex: index + 1 }}
                        >
                          <div className="absolute inset-1.5 rounded-[15px] border border-white/50" />
                          <span className="relative text-[7px] font-black uppercase tracking-[.15em]">Piggy Duo</span>
                          <Sparkles size={34} strokeWidth={1.7} className="relative drop-shadow-md" />
                          <span className="relative text-[8px] font-black uppercase tracking-wider">{revealModal.type === 'chance' ? 'Cơ Hội' : 'Khí Vận'}</span>
                        </motion.div>
                      ))}
                    </div>
                    <h3 className="mt-3 text-2xl font-black tracking-wide">{revealModal.loading ? 'Đang xào thẻ…' : 'Lật mở!'}</h3>
                    <p className="mt-2 text-center text-xs font-bold text-slate-500">{revealModal.loading ? 'Vận may đang tìm đúng chủ nhân' : 'Kết quả đã sẵn sàng'}</p>
                    <div className="mt-5 flex gap-1.5">
                      {[0, 1, 2].map((i) => <motion.span key={i} animate={revealModal.loading ? { y: [0, -6, 0], opacity: [.45, 1, .45] } : { opacity: 1 }} transition={{ duration: .8, delay: i * .14, repeat: revealModal.loading ? Infinity : 0 }} className="h-1.5 w-1.5 rounded-full bg-violet-400" />)}
                    </div>
                  </div>
                  <p className="relative z-10 w-full text-center text-[9px] font-black uppercase tracking-[.22em] text-slate-400">Chạm vào vận may của hai bạn</p>
                </div>

                {/* Prize card */}
                <div
                  className="absolute inset-0 flex flex-col overflow-hidden rounded-[30px] border-2 border-white p-5 text-center text-[#1e1b4b] shadow-[0_18px_50px_rgba(83,56,139,.24)]"
                  style={{
                    background: revealModal.type === 'chance'
                      ? revealModal.chance && chanceIncreasesOpenerContribution(revealModal.chance)
                        ? 'linear-gradient(145deg,#fff0f2 0%,#fffafd 52%,#ffe8d8 100%)'
                        : 'linear-gradient(145deg,#fff3d1 0%,#fffdfa 52%,#ffe6d9 100%)'
                      : 'linear-gradient(145deg,#e8f5ff 0%,#f7f2ff 48%,#fceafa 100%)',
                    opacity: revealModal.flipped ? 1 : 0,
                    transform: revealModal.flipped ? 'scale(1) rotate(0deg)' : 'scale(.82) rotate(7deg)',
                    zIndex: revealModal.flipped ? 2 : 0,
                    pointerEvents: revealModal.flipped ? 'auto' : 'none',
                    transition: 'opacity 320ms ease 100ms, transform 500ms cubic-bezier(.2,.75,.25,1)',
                  }}
                >
                  <div aria-hidden className={`absolute inset-2 rounded-[23px] border ${revealModal.type === 'chance' ? 'border-amber-300/70' : 'border-violet-300/70'}`} />
                  <div aria-hidden className={`absolute -right-12 -top-12 h-40 w-40 rounded-full blur-2xl ${revealModal.type === 'chance' ? 'bg-orange-200/55' : 'bg-violet-200/60'}`} />
                  <div aria-hidden className={`absolute -bottom-20 -left-12 h-44 w-44 rounded-full blur-3xl ${revealModal.type === 'chance' ? 'bg-pink-200/45' : 'bg-sky-200/55'}`} />
                  <div className="relative z-10 flex items-center justify-between text-[9px] font-black uppercase tracking-[.18em] text-slate-500">
                    <span className={`rounded-full px-2.5 py-1 ${revealModal.type === 'chance' ? 'bg-gradient-to-r from-amber-400 to-rose-400 text-white' : 'bg-gradient-to-r from-sky-500 to-fuchsia-500 text-white'}`}>{revealModal.type === 'chance' ? 'Vận may gọi tên' : 'Thẻ chiến thuật'}</span><span>Tháng {monthKey.slice(5)}</span>
                  </div>
                  {revealModal.type === 'chance' && revealModal.chance && (
                    <motion.div
                      className="relative z-10 my-auto"
                      animate={chanceOutcomeRevealed
                        ? chanceIncreasesOpenerContribution(revealModal.chance)
                          ? { y: [0, 7, 0], rotate: [0, -1.5, 1.5, 0], opacity: [1, 0.78, 1] }
                          : { y: [0, -5, 0], scale: [1, 1.025, 1] }
                        : { y: 0, rotate: 0, scale: 1, opacity: 1 }}
                      transition={{ duration: chanceIncreasesOpenerContribution(revealModal.chance) ? 0.65 : 0.8 }}
                    >
                      <div className={`mx-auto grid h-14 w-14 place-items-center rounded-[20px] border border-white text-white shadow-lg ${chanceIncreasesOpenerContribution(revealModal.chance) ? 'bg-gradient-to-br from-rose-400 to-orange-400 shadow-rose-200' : 'bg-gradient-to-br from-amber-400 to-pink-400 shadow-amber-200'}`}>
                        <Sparkles size={26} strokeWidth={1.8} />
                      </div>
                      <p className={`mt-2 text-[10px] font-black uppercase tracking-[.12em] ${chanceIncreasesOpenerContribution(revealModal.chance) ? 'text-rose-600' : 'text-amber-700'}`}>{chanceIncreasesOpenerContribution(revealModal.chance) ? '🥲 Hôm nay hơi kém may rồi!' : '🎉 Chúc mừng bạn được giảm!'}</p>
                      <div className={`mx-auto mt-1.5 inline-flex min-w-[170px] flex-col items-center rounded-[18px] border px-5 py-2 shadow-sm ${chanceIncreasesOpenerContribution(revealModal.chance) ? 'border-rose-200 bg-gradient-to-r from-rose-50 via-white to-orange-50' : 'border-amber-200 bg-gradient-to-r from-amber-50 via-white to-pink-50'}`}>
                        <span className={`text-[8px] font-black uppercase tracking-[.16em] ${chanceIncreasesOpenerContribution(revealModal.chance) ? 'text-rose-500' : 'text-amber-600'}`}>{chanceIncreasesOpenerContribution(revealModal.chance) ? 'Hôm nay góp thêm' : 'Bạn được giảm'}</span>
                        <span className={`mt-0.5 text-[27px] font-black leading-none tabular-nums ${chanceIncreasesOpenerContribution(revealModal.chance) ? 'text-rose-600' : 'text-amber-600'}`}>{vnd(revealModal.chance.amount)}</span>
                      </div>
                      <h3 className="mt-1 text-sm font-black leading-tight">Khoản góp mới của hai bạn</h3>
                      <p className="mt-1 line-clamp-1 text-[10px] font-bold text-slate-500">{revealModal.chance.title}</p>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        {[revealModal.chance.member, revealModal.chance.partner].map((personId) => {
                          const before = chanceStartingAmountFor(personId)
                          const after = chanceFinalAmountFor(personId)
                          const difference = after - before
                          const isIncrease = difference > 0
                          return (
                            <motion.div
                              key={personId}
                              initial={{ y: 8, opacity: 0.7 }}
                              animate={{ y: 0, opacity: 1 }}
                              transition={{ duration: 0.3, delay: personId === revealModal.chance?.member ? 0.05 : 0.18 }}
                              className={`relative min-w-0 overflow-hidden rounded-[20px] border p-2.5 shadow-[0_8px_20px_rgba(83,56,139,.08)] ${isIncrease ? 'border-rose-200 bg-gradient-to-br from-rose-50 to-white' : difference < 0 ? 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-white' : 'border-violet-100 bg-white/90'}`}
                            >
                              <p className="truncate text-[9px] font-extrabold text-slate-500">{state.journey?.members[personId]?.name}</p>
                              <p className="mt-1 truncate text-[9px] font-bold text-slate-400">Trước {vnd(before)}</p>
                              <RollingContribution
                                from={before}
                                to={after}
                                active={chanceOutcomeRevealed}
                                className="mt-0.5 block truncate text-[15px] font-black tabular-nums text-[#1e1b4b]"
                              />
                              <p className="text-[8px] font-extrabold uppercase tracking-wide text-slate-400">Cần góp</p>
                              <p className={`mt-1 text-[9px] font-black ${isIncrease ? 'text-rose-600' : difference < 0 ? 'text-emerald-700' : 'text-slate-500'}`}>
                                {difference > 0 ? `↑ Tăng ${vnd(difference)}` : difference < 0 ? `↓ Giảm ${vnd(Math.abs(difference))}` : 'Không đổi'}
                              </p>
                            </motion.div>
                          )
                        })}
                      </div>
                    </motion.div>
                  )}
                  {revealModal.type === 'fortune' && revealModal.fortune && (
                    <div className="relative z-10 my-auto">
                      <motion.div initial={{ scale: .7, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 240, damping: 15 }} className="relative mx-auto grid h-[92px] w-[72px] place-items-center overflow-hidden rounded-[22px] border-2 border-white bg-gradient-to-br from-sky-400 via-violet-500 to-fuchsia-500 text-5xl text-white shadow-[0_14px_30px_rgba(107,81,200,.28)]">
                        <div aria-hidden className="absolute inset-1.5 rounded-[16px] border border-white/55" />
                        <span className="relative drop-shadow-md">{revealModal.fortune.icon}</span>
                      </motion.div>
                      <p className="mt-3 text-[9px] font-black uppercase tracking-[.2em] text-violet-600">Thẻ mới nhận · Khí Vận</p>
                      <h2 className="mt-1 text-xl font-black leading-tight text-[#39216f]">{revealModal.fortune.name}</h2>
                      <p className="mx-auto mt-2 max-w-[250px] text-[11px] font-bold leading-relaxed text-slate-600">{revealModal.fortune.description}</p>
                      <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-white/80 px-3 py-1.5 text-[10px] font-black text-violet-700 shadow-sm"><Sparkles size={13} /> Đã cất vào túi thẻ</div>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRevealModal((prev) => ({ ...prev, open: false }))
                      if (revealModal.type === 'fortune') setActiveTab('inventory')
                    }}
                    className={`relative z-10 mt-auto w-full rounded-full border-0 py-3 text-xs font-black text-white shadow-lg transition-transform active:scale-95 ${revealModal.type === 'chance' ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 shadow-orange-200' : 'bg-gradient-to-r from-sky-500 via-violet-500 to-fuchsia-500 shadow-violet-200'}`}
                  >
                    {revealModal.type === 'fortune' ? 'Mở túi thẻ' : 'Hoàn tất'}
                  </button>
                  {revealModal.type === 'chance' && revealModal.flipped && revealModal.chance && <ScratchReveal key={revealModal.chance.id} onScratchStart={() => setChanceOutcomeRevealed(true)} onRevealed={() => {
                    setChanceOutcomeRevealed(true)
                    const reduced = revealModal.chance ? !chanceIncreasesOpenerContribution(revealModal.chance) : false
                    if (reduced) celebrate()
                    toast(reduced ? `🎉 Chúc mừng! Hôm nay bạn góp ${vnd(revealModal.chance?.resultingAmounts?.[revealModal.chance.member] ?? 0)}.` : `🥲 Hôm nay bạn góp ${vnd(revealModal.chance?.resultingAmounts?.[revealModal.chance.member] ?? 0)}. Cố lên, ngày mai may mắn hơn nhé!`)
                  }} />}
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
      >
        {activatingCard && (
          <div className="p-4">
            <div className="rounded-2xl border border-purple-200 bg-purple-50 p-3.5">
              <h4 className="text-sm font-black text-purple-950">{activatingCard.name}</h4>
              <p className="mt-0.5 text-xs font-bold text-purple-700">{activatingCard.description}</p>
            </div>

            {activatingCard.effect === 'multiplier' && selectedDailyContribution && (
              <div className="mt-3 rounded-2xl border border-violet-100 bg-white p-3">
                <p className="text-[10px] font-black uppercase tracking-wide text-violet-600">Khoản góp sau khi kích hoạt</p>
                <div className="mt-1 flex items-center justify-between gap-2 text-xs font-extrabold">
                  <span className="text-slate-500">{vnd(selectedDailyContribution.amount)} <span className="text-violet-500">→</span> {vnd(selectedDailyContribution.amount + multiplierIncrease)}</span>
                  <span className="shrink-0 rounded-full bg-violet-50 px-2 py-1 text-[10px] font-black text-violet-700">+{vnd(multiplierIncrease)}</span>
                </div>
                <p className="mt-1.5 text-[10px] font-bold leading-relaxed text-slate-500">Khoản góp sẽ được cập nhật và cần xác nhận lại 2/2 trước khi tính vào heo.</p>
              </div>
            )}

            {activatingCard.effect === 'swap' && myDailyContribution && partnerDailyContribution && (
              <div className="mt-3 rounded-2xl border border-violet-100 bg-white p-3">
                <p className="text-[10px] font-black uppercase tracking-wide text-violet-600">Khoản góp sau khi hoán đổi</p>
                <div className="mt-1.5 space-y-1 text-xs font-extrabold">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600">{myMember?.name ?? 'Bạn'}</span>
                    <span className="text-slate-500 tabular-nums">
                      {vnd(myDailyContribution.amount)} <span className="text-violet-500">→</span>{' '}
                      <span className="text-[#1e1b4b]">{vnd(partnerDailyContribution.amount)}</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600">{partnerMember?.name ?? 'Người ấy'}</span>
                    <span className="text-slate-500 tabular-nums">
                      {vnd(partnerDailyContribution.amount)} <span className="text-violet-500">→</span>{' '}
                      <span className="text-[#1e1b4b]">{vnd(myDailyContribution.amount)}</span>
                    </span>
                  </div>
                </div>
                {swapAmountsEqual ? (
                  <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-[10.5px] font-bold leading-relaxed text-amber-900">
                    Số tiền góp hôm nay của hai bạn đang bằng nhau nên không cần hoán đổi.
                  </p>
                ) : (
                  <p className="mt-1.5 text-[10px] font-bold leading-relaxed text-slate-500">
                    Cả hai khoản góp sẽ cần xác nhận lại 2/2 trước khi tính vào heo.
                  </p>
                )}
              </div>
            )}

            {!canUseFortuneCard && (
              <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-bold leading-relaxed text-amber-900">
                Chưa thể sử dụng: khoản góp của cả hai người trong ngày phải vẫn ở trạng thái chờ xác nhận 2/2.
              </p>
            )}

            {activatingCard.effect !== 'swap' && (
              <div className="mt-4">
                <label className="block text-xs font-black text-slate-700">Chọn người áp dụng:</label>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={usingFortuneCard}
                    onClick={() => setTargetMember(myMemberId === 'a' ? 'b' : 'a')}
                    className={`flex items-center gap-2.5 rounded-2xl border-2 p-3 text-left transition-all disabled:cursor-wait disabled:opacity-60 ${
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
                    disabled={usingFortuneCard}
                    onClick={() => setTargetMember(myMemberId)}
                    className={`flex items-center gap-2.5 rounded-2xl border-2 p-3 text-left transition-all disabled:cursor-wait disabled:opacity-60 ${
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
            )}

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={usingFortuneCard}
                onClick={() => setActivatingCard(null)}
                className="flex-1 rounded-full border border-slate-300 bg-white py-3 text-xs font-black text-slate-700 hover:bg-slate-50 active:scale-95 transition-all disabled:cursor-wait disabled:opacity-40"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!canUseFortuneCard || usingFortuneCard || swapAmountsEqual}
                onClick={handleActivateCard}
                className="btn flex-1 !py-3 !text-xs disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none"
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
