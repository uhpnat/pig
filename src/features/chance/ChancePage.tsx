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

function ScratchReveal() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const scratching = useRef(false)
  const lastPoint = useRef<{ x: number; y: number } | null>(null)
  const scratchedDistance = useRef(0)
  const [revealed, setRevealed] = useState(false)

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
    ctx.fillText('✨ CÀO MỞ VẬN MAY ✨', rect.width / 2, rect.height / 2 - 12)
    ctx.fillStyle = 'rgba(76,29,149,.72)'
    ctx.font = '800 12px Nunito, system-ui, sans-serif'
    ctx.fillText('Vuốt ngón tay trên thẻ', rect.width / 2, rect.height / 2 + 18)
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
    if (scratchedDistance.current >= canvas.clientWidth * 1.35) setRevealed(true)
  }

  if (revealed) return null

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 z-30 overflow-hidden rounded-[30px]"
    >
      <canvas
        ref={canvasRef}
        className="h-full w-full touch-none"
        onPointerDown={(event) => {
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          scratching.current = true
          lastPoint.current = null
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
        }}
        onPointerCancel={() => {
          scratching.current = false
          lastPoint.current = null
        }}
      />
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
          toast(`Chúc mừng bạn mở được Thẻ Cơ Hội trị giá ${vnd(res.event.amount)}!`)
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
      className="relative flex min-h-[100dvh] flex-col overflow-hidden px-4 pb-[calc(108px+env(safe-area-inset-bottom))] text-[#1e1b4b]"
      style={{
        paddingTop: 'calc(14px + env(safe-area-inset-top, 0px))',
        backgroundColor: '#f8f6ff',
        backgroundImage: 'radial-gradient(circle at 8% 7%, rgba(196,181,253,.4), transparent 26%), radial-gradient(circle at 92% 26%, rgba(251,207,232,.5), transparent 24%), radial-gradient(circle at 12% 74%, rgba(186,230,253,.45), transparent 25%), linear-gradient(180deg,#f5f8ff 0%,#faf7ff 54%,#fff1f7 100%)',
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

      <FadeInItem delay={0.025} y={14} className="order-3">
        <section className="relative mt-3 overflow-hidden rounded-[32px] border-2 border-white bg-gradient-to-br from-sky-200 via-violet-200 to-pink-200 p-5 text-[#312e81] shadow-[0_18px_38px_rgba(124,58,237,.18)]">
          <div aria-hidden className="absolute -right-8 -top-12 h-48 w-48 rounded-full border border-white/15" />
          <div aria-hidden className="absolute -right-1 -top-5 h-36 w-36 rounded-full border border-white/20" />
          <div aria-hidden className="absolute right-7 top-2 h-24 w-24 rounded-full border border-dashed border-white/25" />
          <div aria-hidden className="absolute right-[4.3rem] top-[3.35rem] h-10 w-10 rounded-full bg-gradient-to-br from-amber-200 to-pink-200 shadow-[0_0_28px_rgba(251,207,232,.75)]" />
          <div className="relative z-10 max-w-[75%]">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/75 bg-white/55 px-2.5 py-1 text-[9px] font-black uppercase tracking-[.17em] text-violet-800 backdrop-blur-sm"><Sparkles size={11} /> Vòng quay tháng {monthKey.slice(5)}</div>
            <h2 className="mt-3 text-[22px] font-black leading-tight tracking-tight">Mỗi ngày một bất ngờ</h2>
            <p className="mt-1.5 text-[11px] font-bold leading-relaxed text-indigo-950/70">Chọn vận may chung hoặc tích lũy thẻ chiến thuật cho riêng mình.</p>
          </div>
          <div className="relative z-10 mt-4 flex items-center gap-2">
            <div className="flex -space-x-2"><Avatar value={myMember?.avatar || 'girl'} size={27} className="ring-2 ring-white/80" /><Avatar value={partnerMember?.avatar || 'boy'} size={27} className="ring-2 ring-white/80" /></div>
            <p className="text-[10px] font-extrabold text-indigo-950/80">{myMember?.name} & {partnerMember?.name}</p>
          </div>
          <div className="absolute bottom-4 right-5 z-10 grid h-10 w-10 place-items-center rounded-2xl border border-white/70 bg-white/45 text-violet-700 shadow-lg backdrop-blur-md"><Sparkles size={19} /></div>
        </section>
      </FadeInItem>

      {/* Couple luck dashboard */}
      <FadeInItem delay={0.05} y={12} className="order-4">
        <section className="relative mt-3 overflow-hidden rounded-[30px] border-2 border-white bg-white/90 p-4 shadow-[0_14px_30px_rgba(99,102,241,.13)] backdrop-blur-xl">
          <div aria-hidden className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-sky-100/80 blur-2xl" />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex -space-x-2">
                <Avatar value={myMember?.avatar || 'girl'} size={38} className="ring-2 ring-white" />
                <Avatar value={partnerMember?.avatar || 'boy'} size={38} className="ring-2 ring-white" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[.16em] text-indigo-500">Trạm vận may</p>
                <h2 className="truncate text-sm font-black text-[#1e1b4b]">{myMember?.name} & {partnerMember?.name}</h2>
                <p className="text-[11px] font-bold text-slate-500">Tháng {monthKey.slice(5)} · tối đa 5 lượt mỗi loại</p>
              </div>
            </div>
            <div className="shrink-0 rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-100 px-3 py-2 text-center shadow-sm">
              <p className="text-[9px] font-black uppercase tracking-wide text-indigo-500">Hôm nay</p>
              <p className="mt-0.5 text-[11px] font-black text-indigo-900">
                {anyCardOpenedToday ? 'Đã mở 1/1' : canOpenChanceCard ? 'Có thể mở' : 'Cần góp chờ 2/2'}
              </p>
            </div>
          </div>

          <div className="relative mt-4 rounded-[24px] border border-indigo-100/80 bg-gradient-to-br from-sky-50 via-white to-pink-50 p-3.5 shadow-inner">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[.14em] text-slate-500">Ảnh hưởng số dư tháng này</p>
                <p className="mt-0.5 text-xs font-bold text-slate-600">Cơ Hội chia sẻ · Khí Vận là của bạn</p>
              </div>
              <span className="rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-black text-indigo-700 shadow-sm">Đối xứng</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-2xl border border-emerald-100 bg-white p-2.5 shadow-sm">
                <p className="truncate text-[10px] font-bold text-slate-500">Bạn · {myMember?.name}</p>
                <p className={`mt-0.5 text-base font-black tabular-nums ${myAdj.total > 0 ? 'text-emerald-600' : myAdj.total < 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                  {myAdj.total > 0 ? `+${vnd(myAdj.total)}` : myAdj.total < 0 ? `-${vnd(Math.abs(myAdj.total))}` : '0đ'}
                </p>
              </div>
              <div className="rounded-2xl border border-pink-100 bg-white p-2.5 shadow-sm">
                <p className="truncate text-[10px] font-bold text-slate-500">Người ấy · {partnerMember?.name}</p>
                <p className={`mt-0.5 text-base font-black tabular-nums ${partnerAdj.total > 0 ? 'text-emerald-600' : partnerAdj.total < 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                  {partnerAdj.total > 0 ? `+${vnd(partnerAdj.total)}` : partnerAdj.total < 0 ? `-${vnd(Math.abs(partnerAdj.total))}` : '0đ'}
                </p>
              </div>
            </div>
          </div>

          <div className="relative mt-3 grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50 to-orange-100/80 p-2.5 shadow-sm">
              <div className="flex items-center justify-between text-[11px] font-black text-amber-900"><span>Cơ Hội</span><span>{chanceCount}/5</span></div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-amber-100"><div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400 transition-all" style={{ width: `${(chanceCount / 5) * 100}%` }} /></div>
              <p className="mt-1 text-[10px] font-bold text-amber-700">{todayChance ? `Cơ Hội hôm nay: ${vnd(todayChance.amount)}` : todayFortune ? `${state.journey?.members[todayFortune.member]?.name} đã chọn Khí Vận` : 'Chọn 1 trong 2 thẻ mỗi ngày'}</p>
            </div>
            <div className="rounded-2xl border border-violet-200/80 bg-gradient-to-br from-violet-50 to-pink-100/80 p-2.5 shadow-sm">
              <div className="flex items-center justify-between text-[11px] font-black text-violet-900"><span>Khí Vận</span><span>{fortuneCount}/5</span></div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-violet-100"><div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-pink-400 transition-all" style={{ width: `${(fortuneCount / 5) * 100}%` }} /></div>
              <p className="mt-1 text-[10px] font-bold text-violet-700">{todayFortune ? (todayFortune.member === myMemberId ? 'Bạn đã rút hôm nay' : `${partnerMember?.name} đã rút hôm nay`) : todayChance ? 'Đã dùng lượt mở thẻ hôm nay' : 'Chọn 1 trong 2 thẻ mỗi ngày'}</p>
            </div>
          </div>
        </section>
      </FadeInItem>
      {/* 2. Mode Tabs */}
      <div className="order-1 mx-auto mt-4 grid w-full max-w-[360px] grid-cols-3 gap-1 rounded-full border-2 border-white bg-white/85 p-1 shadow-[0_6px_18px_rgba(30,27,75,.08)] backdrop-blur-md">
        <button
          type="button"
          onClick={() => setActiveTab('draw')}
          className={`flex-1 rounded-full py-2 px-1 text-[11.5px] font-black transition-all whitespace-nowrap text-center ${
            activeTab === 'draw'
              ? 'bg-gradient-to-r from-indigo-600 via-violet-600 to-pink-500 text-white shadow-md'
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
              ? 'bg-gradient-to-r from-indigo-600 via-violet-600 to-pink-500 text-white shadow-md'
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
              ? 'bg-gradient-to-r from-indigo-600 via-violet-600 to-pink-500 text-white shadow-md'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Nhật ký
        </button>
      </div>

      {/* Two side-by-side luck cards */}
      {activeTab === 'draw' && (
        <div className="order-2 mt-4 space-y-3">
          <div className="px-1">
            <p className="text-[10px] font-black uppercase tracking-[.16em] text-indigo-500">Chọn một lối chơi</p>
            <p className="mt-0.5 text-xs font-bold text-slate-500">Mỗi ngày đôi mình mở một thẻ: Cơ Hội hoặc Khí Vận. Cơ Hội cần hai khoản góp chờ xác nhận 2/2.</p>
          </div>

          {!canOpenChanceCard && !anyCardOpenedToday && (
            <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] font-extrabold leading-relaxed text-amber-900">
              <Lock size={15} className="mt-0.5 shrink-0" />
              <span>Cơ Hội sẽ mở khi có kết quả hôm nay và khoản góp của mỗi người vẫn đang chờ xác nhận 2/2.</span>
            </div>
          )}

          <div className="grid grid-cols-2 items-stretch gap-3">
            <FadeInItem delay={0.08} y={12} className="h-full">
              <section className="flex h-full min-h-[330px] flex-col overflow-hidden rounded-[26px] border-2 border-white bg-gradient-to-b from-[#fffaf0] to-white shadow-[0_12px_28px_rgba(245,158,11,.16)]">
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
                  <p className="text-[10px] font-bold leading-relaxed text-slate-600">Một bất ngờ may mắn gắn với khoản góp random hôm nay.</p>
                  <div className="mt-2.5 rounded-2xl border border-amber-100 bg-gradient-to-br from-amber-50 to-orange-100/70 p-2 text-center">
                    <p className="text-[8px] font-black uppercase tracking-wide text-amber-700">Giá trị vận may</p>
                    <p className="mt-0.5 text-[13px] font-black tabular-nums text-orange-700">Tối đa 100.000đ</p>
                  </div>
                  {todayChance && (
                    <div className="mt-2 rounded-xl border border-amber-200 bg-white px-2.5 py-2 text-center shadow-sm">
                      <p className="text-[9px] font-black uppercase tracking-wide text-amber-700">🎉 Chúc mừng {state.journey?.members[todayChance.member]?.name}!</p>
                      <p className="mt-0.5 text-lg font-black tabular-nums text-orange-700">{vnd(todayChance.amount)}</p>
                      <p className="text-[9px] font-bold text-slate-500">{todayChance.title}</p>
                    </div>
                  )}
                  <div className="mt-auto pt-3">
                    <div className="mb-1.5 flex items-center justify-between text-[9px] font-black text-slate-500"><span>Lượt tháng</span><span>{chanceCount}/5</span></div>
                    <div className="mb-2.5 h-1.5 overflow-hidden rounded-full bg-amber-100"><div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500" style={{ width: `${Math.min(100, chanceCount / 5 * 100)}%` }} /></div>
                    {todayChance ? (
                      <div className="rounded-xl bg-amber-100 px-2 py-2 text-center text-[10px] font-black text-amber-800">Đã mở · hiện kết quả ở trên</div>
                    ) : todayFortune ? (
                      <div className="rounded-xl bg-slate-100 px-2 py-2 text-center text-[10px] font-black text-slate-600">Hôm nay đã mở Thẻ Khí Vận</div>
                    ) : (
                      <button type="button" disabled={drawing || !canOpenChanceCard || chanceCount >= 5} onClick={handleDrawChance} className="w-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-2 py-2.5 text-[10px] font-black text-white shadow-[0_4px_12px_rgba(249,115,22,.25)] transition-transform active:scale-95 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none">
                        {drawing ? 'Đang mở…' : chanceCount >= 5 ? 'Hết lượt tháng' : !canOpenChanceCard ? 'Cần góp chờ 2/2' : 'Mở Cơ Hội'}
                      </button>
                    )}
                  </div>
                </div>
              </section>
            </FadeInItem>

            <FadeInItem delay={0.13} y={12} className="h-full">
              <section className="flex h-full min-h-[330px] flex-col overflow-hidden rounded-[26px] border-2 border-white bg-gradient-to-b from-[#f8f4ff] to-white shadow-[0_12px_28px_rgba(139,92,246,.16)]">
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
                  <p className="text-[10px] font-bold leading-relaxed text-slate-600">Rút thẻ để dành, chọn lúc phù hợp để kích hoạt.</p>
                  <div className="mt-2.5 min-h-[54px] rounded-2xl border border-violet-100 bg-gradient-to-br from-violet-50 to-pink-100/70 p-2 text-center">
                    <p className="text-[8px] font-black uppercase tracking-wide text-violet-700">Có thể nhận</p>
                    <p className="mt-0.5 text-[10px] font-black leading-relaxed text-violet-800">Đòn bẩy · Hoán đổi · Đặc quyền</p>
                  </div>
                  {todayFortune && (
                    <div className="mt-2 rounded-xl border border-violet-200 bg-white px-2.5 py-2 text-center shadow-sm">
                      <p className="text-[9px] font-black uppercase tracking-wide text-violet-700">🎉 {state.journey?.members[todayFortune.member]?.name} đã mở</p>
                      <p className="mt-0.5 text-sm font-black text-[#1e1b4b]">{todayFortune.icon} {todayFortune.name}</p>
                      <p className="mt-0.5 text-[9px] font-bold text-slate-500">{todayFortune.description}</p>
                    </div>
                  )}
                  <div className="mt-auto pt-3">
                    <div className="mb-1.5 flex items-center justify-between text-[9px] font-black text-slate-500"><span>Lượt tháng</span><span>{fortuneCount}/5</span></div>
                    <div className="mb-2.5 h-1.5 overflow-hidden rounded-full bg-violet-100"><div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500" style={{ width: `${Math.min(100, fortuneCount / 5 * 100)}%` }} /></div>
                    {todayFortune ? (
                      <div className="rounded-xl bg-violet-100 px-2 py-2 text-center text-[10px] font-black text-violet-800">Đã mở · hiện kết quả ở trên</div>
                    ) : todayChance ? (
                      <div className="rounded-xl bg-slate-100 px-2 py-2 text-center text-[10px] font-black text-slate-600">Hôm nay đã mở Thẻ Cơ Hội</div>
                    ) : (
                      <button type="button" disabled={drawing || fortuneCount >= 5} onClick={handleDrawFortune} className="w-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 px-2 py-2.5 text-[10px] font-black text-white shadow-[0_4px_12px_rgba(139,92,246,.25)] transition-transform active:scale-95 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none">
                        {drawing ? 'Đang rút…' : fortuneCount >= 5 ? 'Hết lượt tháng' : 'Rút Khí Vận'}
                      </button>
                    )}
                  </div>
                </div>
              </section>
            </FadeInItem>
          </div>

          <div className="rounded-[22px] border border-indigo-100 bg-white/80 p-3 text-[10px] font-bold leading-relaxed text-slate-500 shadow-sm">
            <p className="font-black text-indigo-900">Luật mở thẻ</p>
            <p className="mt-0.5">Mỗi ngày hai bạn chỉ mở một thẻ tổng cộng: Cơ Hội hoặc Khí Vận. Cơ Hội cần cả hai khoản góp hôm nay chờ xác nhận 2/2. Thẻ Khí Vận đã có trong túi vẫn dùng theo điều kiện 2/2.</p>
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
                    ? 'bg-purple-700 text-white shadow-sm'
                    : 'bg-white/80 text-slate-600 border border-purple-100 hover:bg-white'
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
            <div className="mt-8 flex flex-col items-center justify-center rounded-[28px] border-2 border-dashed border-purple-200 bg-white/75 p-8 text-center shadow-sm">
              <Package size={36} className="text-purple-400" />
              <h4 className="mt-3 text-sm font-black text-slate-700">Túi đồ trống</h4>
              <p className="mt-1 max-w-[240px] text-xs font-bold text-slate-500">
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
                        disabled={!canUseFortuneCard || usingFortuneCard}
                        title={!canUseFortuneCard ? 'Cả hai khoản góp hôm nay cần vẫn đang chờ xác nhận 2/2' : undefined}
                        onClick={() => {
                          setActivatingCard(card)
                          setTargetMember(myMemberId === 'a' ? 'b' : 'a')
                        }}
                        className="shrink-0 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-3.5 py-1.5 text-xs font-black text-white shadow-[0_0_18px_rgba(217,70,239,.25)] transition-transform active:scale-95 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none"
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
          <h4 className="text-xs font-black uppercase tracking-wider text-purple-900">
            Lịch sử bốc thẻ & kích hoạt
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
                      <p className="text-xs font-black uppercase tracking-[.18em] text-white/80">🎉 Chúc mừng bạn!</p>
                      <h2 className="mt-2 text-[42px] font-black leading-none tabular-nums drop-shadow-lg">{vnd(revealModal.chance.amount)}</h2>
                      <div className="mx-auto mt-3 h-1 w-12 rounded-full bg-white/70" />
                      <h3 className="mt-3 text-base font-black leading-tight">{revealModal.chance.title}</h3>
                      <p className="mt-2 text-[11px] font-bold leading-relaxed text-white/90">{revealModal.chance.description}</p>
                      <div className="mt-4 rounded-2xl border border-white/25 bg-black/15 px-3 py-2 text-[10px] font-black text-white/90 backdrop-blur-sm">Bạn nhận được vận may trị giá {vnd(revealModal.chance.amount)}</div>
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
                    {revealModal.type === 'fortune' ? 'Mở túi thẻ' : 'Hoàn tất'}
                  </button>
                  {revealModal.type === 'chance' && revealModal.flipped && revealModal.chance && <ScratchReveal key={revealModal.chance.id} />}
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

            {!canUseFortuneCard && (
              <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-bold leading-relaxed text-amber-900">
                Chưa thể sử dụng: khoản góp của cả hai người trong ngày phải vẫn ở trạng thái chờ xác nhận 2/2.
              </p>
            )}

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
                disabled={!canUseFortuneCard || usingFortuneCard}
                onClick={handleActivateCard}
                className="flex-1 rounded-full border-0 bg-gradient-to-r from-purple-600 to-pink-500 py-3 text-xs font-black text-white shadow-md transition-all hover:brightness-105 active:scale-95 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none"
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
