import type { AppNotification, AppSettings, Journey, MemberId } from '@/domain/types'

/** Maps a notification type to the corresponding in-app route. */
export function notificationRoute(n: Pick<AppNotification, 'type' | 'title'>): { to: string; label: string } {
  switch (n.type) {
    case 'reveal':
      return { to: '/reveal', label: 'Mở số & Xác nhận →' }
    case 'partner_confirmed':
    case 'pending':
      return { to: '/journal', label: 'Xem Nhật ký →' }
    case 'challenge':
    case 'milestone':
    case 'goal':
      return { to: '/', label: 'Xem Heo đất →' }
    case 'chat':
      return { to: '/?chat=1', label: 'Mở khung Chat →' }
    case 'invite':
    case 'recap':
      return { to: '/couple', label: 'Xem Của mình →' }
    default:
      return { to: '/', label: 'Về Trang chủ →' }
  }
}

/**
 * Triggers a native OS / PWA system notification (via ServiceWorker when installed as PWA, or Notification API).
 */
export async function fireBrowserNotification(title: string, body: string, tag?: string, route = '/') {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration()
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, {
          body,
          icon: './icon-192.png',
          badge: './icon-192.png',
          tag: tag || `piggy-${Date.now()}`,
          data: { route },
        })
        return
      }
    }
    const notif = new Notification(title, { body, icon: './icon-192.png', tag })
    notif.onclick = () => {
      window.focus()
      if (route.includes('chat=1')) {
        window.dispatchEvent(new CustomEvent('piggy:open-chat'))
      } else {
        window.location.hash = `#${route}`
      }
      notif.close()
    }
  } catch {
    /* ignore if blocked by OS */
  }
}

export function shouldNotifyEvent(n: AppNotification, s: AppSettings): boolean {
  if (n.type === 'reveal') return s.notifyReveal
  if (n.type === 'partner_confirmed') return s.notifyPartner
  if (n.type === 'recap') return s.notifyRecap
  return true
}

/**
 * Checks whether a notification is relevant to `myMemberId` (Nam or Nữ):
 * - If `n.actor === myMemberId` and it's not a shared ('all') milestone/goal/2-2 completion, hide it from the sender!
 * - If `n.target` is explicitly set to the other member (`'a'` or `'b'`), hide it from this member!
 * - Legacy notifications without `target`/`actor`: infer from title (e.g. if title starts with my own name + "nhắn tin" / "vừa mở số" / "vừa nạp", it was meant for the partner!).
 */
export function isNotificationForMember(
  n: AppNotification,
  myMemberId: MemberId,
  journey: Journey | null,
): boolean {
  if (n.target && n.target !== 'all') {
    return n.target === myMemberId
  }
  if (n.actor && n.actor === myMemberId && n.target !== 'all') {
    return false
  }
  // Legacy heuristic for older notifications stored in Google Sheet before `target` field existed:
  const myName = journey?.members[myMemberId]?.name
  if (myName && !n.target) {
    if (
      n.title.includes(`${myName} nhắn tin`) ||
      n.title.includes(`${myName} vừa mở số`) ||
      n.title.includes(`${myName} vừa nạp`) ||
      n.title.includes(`${myName} đã duyệt khoản`)
    ) {
      return false
    }
  }
  return true
}
