import {
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Share2,
} from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, Card, Field, Modal } from '@/components/ui'
import { fmtDateTime } from '@/domain/format'
import { useJourney, useStore } from '@/hooks/useStore'
import { extractSpreadsheetId } from '@/services/localRepository'
import gasBackendCode from '../../../google-apps-script/Code.gs?raw'

export const GAS_BACKEND_CODE = gasBackendCode

export function buildPartnerInviteUrl(appsScriptUrl: string, spreadsheetId?: string, passcode?: string): string {
  const base =
    typeof location !== 'undefined' && location.origin.includes('github.io')
      ? `${location.origin}${location.pathname}`
      : typeof location !== 'undefined'
        ? `${location.origin}${location.pathname}`
        : 'https://uhpnat.github.io/pig/'
  const params = new URLSearchParams()
  if (appsScriptUrl.trim()) params.set('gas', appsScriptUrl.trim())
  if (spreadsheetId?.trim()) params.set('sheet', extractSpreadsheetId(spreadsheetId))
  if (passcode?.trim()) params.set('pin', passcode.trim())
  return params.toString() ? `${base}?${params.toString()}` : base
}

export function GoogleSheetsCard() {
  const j = useJourney()
  const { repo, toast } = useStore()
  const cfg = repo.getSheetConfig()
  const [gasUrl, setGasUrl] = useState(cfg.appsScriptUrl)
  const [sheetInput, setSheetInput] = useState(cfg.spreadsheetId)
  const passcode = cfg.passcode
  const [showSetup, setShowSetup] = useState(cfg.needsAppsScript)
  const [showGuide, setShowGuide] = useState(false)
  const [copiedInvite, setCopiedInvite] = useState(false)

  const sheetUrl = cfg.spreadsheetId
    ? `https://docs.google.com/spreadsheets/d/${cfg.spreadsheetId}/edit`
    : 'https://sheets.new'

  const partnerInviteLink = buildPartnerInviteUrl(gasUrl || cfg.appsScriptUrl, sheetInput || cfg.spreadsheetId, passcode)

  const saveConfig = () => {
    repo.setSheetConfig({
      appsScriptUrl: gasUrl,
      spreadsheetId: sheetInput,
      passcode,
    })
    if (passcode.trim()) {
      try {
        sessionStorage.setItem('piggy-duo:unlocked:v1', passcode.trim())
        localStorage.setItem('piggy-duo:unlocked:v1', passcode.trim())
      } catch {
        /* ignore */
      }
    }
    toast('Đã lưu kết nối Google Sheets vào máy vĩnh viễn! 🔒')
  }

  const copyPartnerLink = async () => {
    repo.setSheetConfig({
      appsScriptUrl: gasUrl,
      spreadsheetId: sheetInput,
      passcode,
    })
    try {
      await navigator.clipboard.writeText(partnerInviteLink)
      setCopiedInvite(true)
      setTimeout(() => setCopiedInvite(false), 2500)
      toast('Đã sao chép link mời cho người thứ 2! Người ấy bấm vào 1 lần là tự lưu vào máy luôn 💌')
    } catch {
      toast('Không sao chép tự động được, hãy copy thủ công nhé', 'error')
    }
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="h3 flex items-center gap-1.5">
          <FileSpreadsheet size={18} className="text-[#1c9a62]" /> Google Sheets & Link mời người thứ 2
        </h2>
        <Badge tone={cfg.needsAppsScript || cfg.lastError ? 'warn' : 'ok'}>
          {cfg.syncing
            ? 'Đang đồng bộ…'
            : cfg.needsAppsScript
              ? 'Chưa gắn link Sheet'
              : cfg.lastError
                ? 'Chờ kết nối'
                : 'Đã lưu kết nối'}
        </Badge>
      </div>

      {/* Partner 1-Click Invite Link Box */}
      {cfg.appsScriptUrl && (
        <div className="mt-2.5 rounded-2xl border-2 border-pink-200 bg-gradient-to-br from-pink-50/80 to-violet-50/80 p-3">
          <p className="text-xs font-black text-[#1e1b4b]">
            💌 Link dành cho Người thứ 2 (bấm vào 1 lần là tự lưu kết nối):
          </p>
          <p className="mt-0.5 text-[11px] font-bold text-slate-600">
            Gửi link này cho người ấy. Khi người ấy mở link lần đầu, kết nối Google Sheet sẽ tự lưu vĩnh viễn vào máy — những lần sau chỉ cần vào <b>uhpnat.github.io/pig</b> là vào thẳng!
          </p>
          <Button
            size="sm"
            variant="pink"
            className="mt-2"
            onClick={copyPartnerLink}
          >
            {copiedInvite ? <Check size={15} /> : <Share2 size={15} />}
            <span>{copiedInvite ? 'Đã sao chép link cho người ấy!' : 'Copy link gửi cho Người thứ 2'}</span>
          </Button>
        </div>
      )}

      <div className="mt-2.5 rounded-2xl bg-white/60 p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="muted !text-xs">Trạng thái bảng tính riêng của 2 bạn:</span>
          {cfg.spreadsheetId && (
            <a
              href={sheetUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 font-extrabold text-[#1c9a62] no-underline hover:underline"
            >
              Mở Google Sheet <ExternalLink size={13} />
            </a>
          )}
        </div>
        <p className="mt-1 break-all font-mono text-[11px] font-bold text-ink">
          {cfg.appsScriptUrl ? '✅ Đã kết nối với Google Sheet của hai bạn' : '⏳ Chưa kết nối Google Sheet'}
        </p>
        {cfg.lastSyncedAt && (
          <p className="muted mt-1 !text-[11px]">
            ✅ Tự động đồng bộ 2 chiều · Lần cuối: {fmtDateTime(cfg.lastSyncedAt, j.timezone)}
          </p>
        )}
        {cfg.lastError && <p className="mt-1 text-[11px] font-bold text-[#a56a00]">⚠️ {cfg.lastError}</p>}
      </div>

      <button
        type="button"
        onClick={() => setShowSetup((x) => !x)}
        className="muted mt-3 block w-full cursor-pointer border-0 bg-transparent text-center !text-xs underline"
      >
        {showSetup ? 'Ẩn cài đặt kết nối Google Sheet ▲' : 'Đổi đường dẫn kết nối Google Sheet ▼'}
      </button>

      {showSetup && (
        <div className="mt-2 space-y-2 border-t border-dashed border-vio/25 pt-2">
          <Field
            label="1. Link ứng dụng web (Apps Script URL)"
            value={gasUrl}
            onChange={(e) => setGasUrl(e.target.value)}
            placeholder="https://script.google.com/macros/s/.../exec"
            hint="Link kết nối tới Google Sheet của riêng 2 bạn."
          />
          <Field
            label="2. Link Google Sheet (tuỳ chọn, để bấm mở nhanh bảng tính)"
            value={sheetInput}
            onChange={(e) => setSheetInput(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/..."
          />
          <div className="mt-3 grid gap-2">
            <Button size="sm" onClick={saveConfig}>
              Lưu kết nối vào máy
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setShowGuide(true)}>
              📖 Xem hướng dẫn & lấy mã kết nối Google Sheet
            </Button>
          </div>
        </div>
      )}

      <Modal open={showGuide} onClose={() => setShowGuide(false)} title="Hướng dẫn kết nối Google Sheet">
        <div className="mt-2 space-y-3 text-xs leading-relaxed">
          <p className="font-bold text-slate-600">
            Làm theo 3 bước đơn giản dưới đây để gắn ứng dụng vào file Google Sheet của riêng hai bạn:
          </p>
          <ol className="list-decimal space-y-1.5 pl-4 font-semibold">
            <li>
              Mở file Google Sheet riêng của 2 bạn → trên menu chọn <b>Tiện ích mở rộng (Extensions)</b> → <b>Apps Script</b>.
            </li>
            <li>
              Bấm nút <b>Sao chép mã</b> bên dưới, dán đè vào khung soạn thảo rồi bấm <b>Lưu</b>:
            </li>
          </ol>
          <div className="relative rounded-2xl border border-[#ddd6fe] bg-[#f5f3ff] p-3 text-[11px] text-[#1e1b4b]">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(GAS_BACKEND_CODE)
                toast('Đã sao chép mã kết nối! 📋')
              }}
              className="chip float-right flex items-center gap-1 !bg-[#7c3aed] !px-2.5 !py-1 !text-[11px] !text-white"
            >
              <Copy size={12} /> Sao chép mã
            </button>
            <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap font-mono">{GAS_BACKEND_CODE}</pre>
          </div>
          <ol start={3} className="list-decimal space-y-1.5 pl-4 font-semibold">
            <li>
              Bấm <b>Triển khai (Deploy)</b> → <b>Tạo phiên bản triển khai mới</b>, chọn loại <b>Ứng dụng web</b>, mục <b>Ai có quyền truy cập</b> chọn <b>Bất kỳ ai (Anyone)</b>, rồi dán đường link nhận được vào ứng dụng!
            </li>
          </ol>
        </div>
      </Modal>
    </Card>
  )
}
