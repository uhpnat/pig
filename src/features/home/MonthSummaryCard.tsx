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
      {(chanceMale || chanceFemale || adjMale || adjFemale) ? (
        <div className="mt-2 rounded-xl border border-indigo-100/80 bg-white/80 p-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase tracking-wide text-slate-500">
              Biến động tiền góp từ thẻ
            </span>
            <span className="text-[9.5px] font-bold text-slate-400">
              Duyệt 2/2 để vào quỹ
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            {[
              {
                name: memberMale.name,
                chance: chanceMale,
                fortune: adjMale ?? 0,
                boxClass: 'border-sky-100 bg-sky-50/45',
              },
              {
                name: memberFemale.name,
                chance: chanceFemale,
                fortune: adjFemale ?? 0,
                boxClass: 'border-pink-100 bg-pink-50/45',
              },
            ].map((col) => (
              <div key={col.name} className={`rounded-lg border px-2 py-1.5 ${col.boxClass}`}>
                <p className="truncate text-[10.5px] font-black text-[#1e1b4b]">{col.name}</p>
                {col.chance !== 0 || col.fortune > 0 ? (
                  <div className="mt-1 space-y-0.5 text-[10.5px] font-bold tabular-nums">
                    {col.chance !== 0 && (
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-500">Cơ Hội</span>
                        <span className={`font-black ${col.chance < 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {col.chance < 0 ? `-${vnd(Math.abs(col.chance))}` : `+${vnd(col.chance)}`}
                        </span>
                      </div>
                    )}
                    {col.fortune > 0 && (
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-500">Khí Vận</span>
                        <span className="font-black text-violet-700">+{vnd(col.fortune)}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="mt-1 text-[10px] font-bold text-slate-400">Không đổi</p>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <MemberSplitBar
        pctMale={pctMale}
        pctFemale={pctFemale}
        hasData={monthSaved > 0}
        className="mt-1.5"
      />
    </div>
  )
}
