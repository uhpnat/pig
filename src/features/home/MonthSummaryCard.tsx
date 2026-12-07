import { ChevronLeft, ChevronRight, History } from 'lucide-react'
import { AnimatedNumber } from '@/components/AnimatedNumber'
import { IconButton, MemberSplitBar } from '@/components/ui'
import { vnd } from '@/domain/format'
import type { Member } from '@/domain/types'

interface MonthSummaryCardProps {
  selectedMonthKey: string
  curMonthKey: string
  allMonths: string[]
  monthSaved: number
  memberMale: Member
  memberFemale: Member
  pctMale: number
  pctFemale: number
  moneyMale: number
  moneyFemale: number
  adjMale?: number
  adjFemale?: number
  chanceMale?: number
  chanceFemale?: number
  onSelectMonth: (ym: string) => void
  onOpenHistory: () => void
}

export function MonthSummaryCard({
  selectedMonthKey,
  curMonthKey,
  allMonths,
  monthSaved,
  memberMale,
  memberFemale,
  pctMale,
  pctFemale,
  moneyMale,
  moneyFemale,
  adjMale,
  adjFemale,
  chanceMale = 0,
  chanceFemale = 0,
  onSelectMonth,
  onOpenHistory,
}: MonthSummaryCardProps) {
  const selectedMonthIdx = allMonths.indexOf(selectedMonthKey)

  return (
    <div className="rounded-2xl border border-sky-100/90 bg-gradient-to-r from-sky-50/80 via-white to-pink-50/80 p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-black uppercase tracking-wider text-sky-700">
              📅 Heo tháng {selectedMonthKey.slice(5)}/{selectedMonthKey.slice(0, 4)}
            </span>
            {selectedMonthKey !== curMonthKey && (
              <span className="rounded-full bg-amber-100 px-2 py-0.2 text-[9.5px] font-black text-amber-800">
                Tháng cũ
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xl font-black text-[#1e1b4b] tabular-nums">
            <AnimatedNumber value={monthSaved} format={(n) => vnd(Math.round(n))} />
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {allMonths.length > 1 && (
            <>
              <IconButton
                label="Tháng trước"
                size="sm"
                disabled={selectedMonthIdx >= allMonths.length - 1}
                onClick={() =>
                  selectedMonthIdx < allMonths.length - 1 &&
                  onSelectMonth(allMonths[selectedMonthIdx + 1])
                }
                className="!h-7 !w-7 !border !border-slate-200 !bg-white !text-slate-600 !shadow-none"
              >
                <ChevronLeft size={14} />
              </IconButton>
              <IconButton
                label="Tháng sau"
                size="sm"
                disabled={selectedMonthIdx <= 0}
                onClick={() =>
                  selectedMonthIdx > 0 && onSelectMonth(allMonths[selectedMonthIdx - 1])
                }
                className="!h-7 !w-7 !border !border-slate-200 !bg-white !text-slate-600 !shadow-none"
              >
                <ChevronRight size={14} />
              </IconButton>
            </>
          )}
          <button
            type="button"
            onClick={onOpenHistory}
            className="flex cursor-pointer items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-black text-indigo-700 shadow-sm transition-transform active:scale-95"
          >
            <History size={13} /> DS tháng ({allMonths.length})
          </button>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] font-black">
        <span className="text-sky-700">
          👦 {memberMale.name}: {vnd(moneyMale)} ({pctMale.toFixed(0)}%)
        </span>
        <span className="text-pink-700">
          👧 {memberFemale.name}: {vnd(moneyFemale)} ({pctFemale.toFixed(0)}%)
        </span>
      </div>
      <MemberSplitBar
        pctMale={pctMale}
        pctFemale={pctFemale}
        hasData={monthSaved > 0}
        className="mt-1.5"
      />
      {(chanceMale || chanceFemale || adjMale || adjFemale) ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          {[
            { key: 'male', chance: chanceMale, fortune: adjMale ?? 0, align: 'justify-start' },
            { key: 'female', chance: chanceFemale, fortune: adjFemale ?? 0, align: 'justify-end' },
          ].map((col) => (
            <div key={col.key} className={`flex flex-wrap items-center gap-1 ${col.align}`}>
              {col.chance !== 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-black tabular-nums ${
                    col.chance < 0 ? 'bg-emerald-100/90 text-emerald-700' : 'bg-rose-100/90 text-rose-700'
                  }`}
                >
                  Cơ Hội {col.chance < 0 ? '-' : '+'}{vnd(Math.abs(col.chance))}
                </span>
              )}
              {col.fortune !== 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-black tabular-nums ${
                    col.fortune < 0 ? 'bg-emerald-100/90 text-emerald-700' : 'bg-violet-100/90 text-violet-700'
                  }`}
                >
                  Khí Vận {col.fortune < 0 ? '-' : '+'}{vnd(Math.abs(col.fortune))}
                </span>
              )}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
