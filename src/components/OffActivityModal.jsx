import { useEffect, useMemo, useRef, useState } from 'react'
import { CONTRIBUTION_WINDOWS } from '../data/contributions-years.js'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const YEARS = [2023, 2024, 2025, 2026, 2027]
const CODE_SHA256 = '4a78d2105f3db807fd6d46c8ac3b95115af74bee1e656886de2301455149acc6'
export const LOCAL_OVERRIDES_KEY = 'portfolio:off-github-overrides:v1'

async function verifySixDigitCode(code) {
  const clean = String(code || '').trim()
  if (!/^\d{6}$/.test(clean)) return false
  const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(clean))
  const hex = Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
  return hex === CODE_SHA256
}

export function readLocalOverrides() {
  try {
    const raw = window.localStorage.getItem(LOCAL_OVERRIDES_KEY)
    if (!raw) return { added: {}, removed: [] }
    const parsed = JSON.parse(raw)
    return {
      added: parsed?.added && typeof parsed.added === 'object' ? { ...parsed.added } : {},
      removed: Array.isArray(parsed?.removed) ? [...parsed.removed] : []
    }
  } catch {
    return { added: {}, removed: [] }
  }
}

export function writeLocalOverrides(overrides) {
  try {
    window.localStorage.setItem(LOCAL_OVERRIDES_KEY, JSON.stringify(overrides))
  } catch {
    // Ignore storage errors
  }
}

export function applyClientOverrides(windowObj, overrides) {
  if (!windowObj || !Array.isArray(windowObj.active)) return windowObj
  const hasAdded = overrides?.added && Object.keys(overrides.added).length > 0
  const hasRemoved = Array.isArray(overrides?.removed) && overrides.removed.length > 0
  if (!hasAdded && !hasRemoved) return windowObj

  const removed = new Set(Array.isArray(overrides?.removed) ? overrides.removed : [])
  const added = overrides?.added && typeof overrides.added === 'object' ? overrides.added : {}

  const byDate = new Map()
  for (const entry of windowObj.active) {
    if (!entry?.date) continue
    if (entry.offGithub && removed.has(entry.date)) continue
    byDate.set(entry.date, { ...entry })
  }

  for (const [date, note] of Object.entries(added)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || removed.has(date)) continue
    const existing = byDate.get(date)
    if (existing && existing.count > 0) continue
    byDate.set(date, {
      date,
      weekday: new Date(`${date}T00:00:00Z`).getUTCDay(),
      count: 0,
      level: 0,
      offGithub: true,
      note: String(note || 'Off-GitHub local coding & design activity').slice(0, 180)
    })
  }

  const active = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
  const withWork = active.filter((e) => e.count > 0)
  const offDays = active.filter((e) => e.offGithub)
  const minDate = active.length ? active[0].date : windowObj.windowStart
  const maxDate = active.length ? active[active.length - 1].date : windowObj.windowEnd

  return {
    ...windowObj,
    windowStart: minDate < windowObj.windowStart ? minDate : windowObj.windowStart,
    windowEnd: maxDate > windowObj.windowEnd ? maxDate : windowObj.windowEnd,
    activeDays: withWork.length,
    offGithubDays: offDays.length,
    active
  }
}

function formatReadableDate(iso) {
  if (!iso) return ''
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  })
}

export default function OffActivityModal({ open, onClose }) {
  const [liveWindow, setLiveWindow] = useState(
    () => window.__portfolioActiveWindow || CONTRIBUTION_WINDOWS[0]
  )
  const [year, setYear] = useState(2026)
  const [month, setMonth] = useState(10) // 0-indexed: 10 = November
  const [selectedDate, setSelectedDate] = useState('2026-11-29')
  const [note, setNote] = useState('Off-GitHub local coding & design activity')
  const [code, setCode] = useState('')
  const [statusMsg, setStatusMsg] = useState('')
  const [statusKind, setStatusKind] = useState('info')
  const [busy, setBusy] = useState(false)
  const [lastUndoAction, setLastUndoAction] = useState(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return undefined
    const currentWin = window.__portfolioActiveWindow || CONTRIBUTION_WINDOWS[0]
    setLiveWindow(currentWin)
    const endIso = currentWin?.windowEnd || '2027-01-02'
    const y = Number(endIso.slice(0, 4)) || 2027
    const m = (Number(endIso.slice(5, 7)) || 1) - 1
    setYear(y)
    setMonth(m)
    setSelectedDate(endIso)
    setStatusMsg('')

    const onUpdated = (event) => {
      if (event.detail?.window) {
        setLiveWindow(event.detail.window)
      } else if (window.__portfolioActiveWindow) {
        setLiveWindow(window.__portfolioActiveWindow)
      }
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCloseRef.current?.()
      }
    }
    window.addEventListener('portfolio:contributions-updated', onUpdated)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('portfolio:contributions-updated', onUpdated)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  const dayMap = useMemo(() => {
    const map = new Map()
    for (const entry of liveWindow?.active || []) {
      if (entry?.date) map.set(entry.date, entry)
    }
    return map
  }, [liveWindow])

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay()
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
    const cells = []
    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push(null)
    }
    const monthStr = String(month + 1).padStart(2, '0')
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dayStr = String(day).padStart(2, '0')
      const iso = `${year}-${monthStr}-${dayStr}`
      const entry = dayMap.get(iso)
      cells.push({
        day,
        iso,
        githubCount: entry && !entry.offGithub ? entry.count : 0,
        offGithub: Boolean(entry?.offGithub),
        note: entry?.note || ''
      })
    }
    return cells
  }, [year, month, dayMap])

  if (!open) return null

  const selectedEntry = dayMap.get(selectedDate)
  const selectedHasGithub = Boolean(selectedEntry && !selectedEntry.offGithub && selectedEntry.count > 0)
  const selectedIsOffGithub = Boolean(selectedEntry?.offGithub)

  const stepMonth = (delta) => {
    let nextM = month + delta
    let nextY = year
    if (nextM < 0) {
      nextM = 11
      nextY = Math.max(2023, year - 1)
    } else if (nextM > 11) {
      nextM = 0
      nextY = Math.min(2027, year + 1)
    }
    setYear(nextY)
    setMonth(nextM)
  }

  const selectCalendarDay = (cell) => {
    if (!cell) return
    setSelectedDate(cell.iso)
    if (cell.offGithub && cell.note) {
      setNote(cell.note)
    }
    setStatusMsg('')
  }

  const runMutation = async (action, targetDate, targetNote, isUndo = false) => {
    setBusy(true)
    setStatusMsg('')
    try {
      const valid = await verifySixDigitCode(code)
      if (!valid) {
        setStatusKind('error')
        setStatusMsg('Invalid 6-digit security code. Enter your 6-digit code to confirm.')
        setBusy(false)
        return
      }

      const cleanNote = String(targetNote || 'Off-GitHub local coding & design activity').trim()
      const hadOffGithubBefore = Boolean(dayMap.get(targetDate)?.offGithub)
      const previousNote = dayMap.get(targetDate)?.note || 'Off-GitHub local coding & design activity'

      // 1. Update local overrides and live calendar immediately so localhost and live tabs stay synced.
      const overrides = readLocalOverrides()
      if (action === 'add') {
        overrides.added[targetDate] = cleanNote
        overrides.removed = overrides.removed.filter((d) => d !== targetDate)
      } else {
        delete overrides.added[targetDate]
        if (!overrides.removed.includes(targetDate)) {
          overrides.removed.push(targetDate)
        }
      }
      writeLocalOverrides(overrides)

      const optimisticWindow = applyClientOverrides(liveWindow, overrides)
      window.__portfolioActiveWindow = optimisticWindow
      setLiveWindow(optimisticWindow)
      try {
        window.sessionStorage.removeItem('portfolio:contributions:v4')
      } catch {
        // ignore
      }
      window.dispatchEvent(
        new CustomEvent('portfolio:contributions-updated', {
          detail: { window: optimisticWindow, overrides }
        })
      )

      // 2. Persist to Cloudflare KV endpoint when running on Cloudflare Worker (bounded timeout for local Vite preview).
      const controller = new AbortController()
      const fetchTimer = window.setTimeout(() => controller.abort(), 1500)
      try {
        const res = await fetch('/api/contributions/off-github', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            code: String(code).trim(),
            action,
            date: targetDate,
            note: cleanNote
          })
        })
        if (res.ok) {
          const json = await res.json()
          const serverWindow = json?.snapshot?.windows?.[0]
          if (serverWindow) {
            window.__portfolioActiveWindow = serverWindow
            setLiveWindow(serverWindow)
            window.dispatchEvent(
              new CustomEvent('portfolio:contributions-updated', {
                detail: { window: serverWindow, overrides }
              })
            )
          }
        }
      } catch {
        // Local Vite dev/preview fallback: optimisticWindow + localOverrides already applied cleanly.
      } finally {
        window.clearTimeout(fetchTimer)
      }

      if (!isUndo) {
        setLastUndoAction({
          reverseAction: action === 'add' ? (hadOffGithubBefore ? 'add' : 'remove') : 'add',
          date: targetDate,
          note: previousNote,
          summary:
            action === 'add'
              ? `Added Off-GitHub Activity on ${targetDate}`
              : `Removed Off-GitHub Activity on ${targetDate}`
        })
      } else {
        setLastUndoAction(null)
      }

      setStatusKind('ok')
      setStatusMsg(
        isUndo
          ? `Undid change for ${formatReadableDate(targetDate)}.`
          : action === 'add'
            ? `Saved Off-GitHub Activity for ${formatReadableDate(targetDate)}.`
            : `Removed Off-GitHub Activity from ${formatReadableDate(targetDate)}.`
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="shareSheet__backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="offcal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="shareSheet offCal">
        <div className="shareSheet__head">
          <div>
            <span className="shareSheet__eyebrow">03 — Activity · Off-GitHub Editor</span>
            <h2 id="offcal-title">Edit Off-GitHub Activity Calendar</h2>
          </div>
          <button
            type="button"
            className="shareSheet__close"
            onClick={onClose}
            aria-label="Close Off-GitHub Activity Calendar"
          >
            ✕
          </button>
        </div>

        <div className="offCal__body">
          {/* Left column: interactive popup calendar */}
          <div className="offCal__calendarPane">
            <div className="offCal__toolbar">
              <div className="offCal__years" role="group" aria-label="Select year">
                {YEARS.map((y) => (
                  <button
                    key={y}
                    type="button"
                    className={`offCal__yearBtn${year === y ? ' is-active' : ''}`}
                    onClick={() => {
                      setYear(y)
                      const mStr = String(month + 1).padStart(2, '0')
                      setSelectedDate(`${y}-${mStr}-01`)
                    }}
                  >
                    {y}
                  </button>
                ))}
              </div>

              <div className="offCal__monthNav">
                <button
                  type="button"
                  className="offCal__navBtn"
                  onClick={() => stepMonth(-1)}
                  aria-label="Previous month"
                >
                  ‹
                </button>
                <select
                  className="offCal__monthSelect"
                  aria-label="Select month"
                  value={month}
                  onChange={(e) => {
                    const nextM = Number(e.target.value)
                    setMonth(nextM)
                    const mStr = String(nextM + 1).padStart(2, '0')
                    setSelectedDate(`${year}-${mStr}-01`)
                  }}
                >
                  {MONTHS.map((name, idx) => (
                    <option key={name} value={idx}>
                      {name} {year}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="offCal__navBtn"
                  onClick={() => stepMonth(1)}
                  aria-label="Next month"
                >
                  ›
                </button>
              </div>
            </div>

            <div className="offCal__weekdays" aria-hidden="true">
              {WEEKDAYS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>

            <div className="offCal__grid" role="grid" aria-label={`${MONTHS[month]} ${year}`}>
              {calendarCells.map((cell, idx) => {
                if (!cell) {
                  return <span key={`empty-${idx}`} className="offCal__cell is-pad" aria-hidden="true" />
                }
                const isSelected = cell.iso === selectedDate
                const stateClass =
                  cell.githubCount > 0
                    ? ' has-github'
                    : cell.offGithub
                      ? ' is-off-github'
                      : ' is-empty'
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    className={`offCal__cell${stateClass}${isSelected ? ' is-selected' : ''}`}
                    onClick={() => selectCalendarDay(cell)}
                    title={
                      cell.githubCount > 0
                        ? `${cell.iso}: ${cell.githubCount} GitHub contribution${cell.githubCount === 1 ? '' : 's'}`
                        : cell.offGithub
                          ? `${cell.iso}: Off-GitHub Activity (${cell.note})`
                          : `${cell.iso}: Empty (click to add Off-GitHub Activity)`
                    }
                  >
                    <span className="offCal__dayNum">{cell.day}</span>
                    <span className="offCal__dot" aria-hidden="true" />
                  </button>
                )
              })}
            </div>

            <div className="offCal__legend">
              <span>
                <i className="offCal__swatch offCal__swatch--off" /> Off-GitHub (#98743D)
              </span>
              <span>
                <i className="offCal__swatch offCal__swatch--gh" /> GitHub Commit
              </span>
              <span>
                <i className="offCal__swatch offCal__swatch--empty" /> Empty Day
              </span>
            </div>
          </div>

          {/* Right column: selected date details, security code, confirm & undo */}
          <div className="offCal__controlsPane">
            <div className="offCal__selectedBox">
              <span className="offCal__selectedLabel">SELECTED DATE</span>
              <strong className="offCal__selectedDate">{formatReadableDate(selectedDate)}</strong>
              <span
                className={`offCal__selectedBadge${
                  selectedHasGithub ? ' is-gh' : selectedIsOffGithub ? ' is-off' : ' is-empty'
                }`}
              >
                {selectedHasGithub
                  ? `${selectedEntry.count} GitHub contribution${selectedEntry.count === 1 ? '' : 's'} (protected)`
                  : selectedIsOffGithub
                    ? 'Marked as Off-GitHub Activity'
                    : 'Empty day — ready to add Off-GitHub Activity'}
              </span>
            </div>

            <label className="shareSheet__field">
              <span>Activity Note (Tooltip)</span>
              <input
                type="text"
                value={note}
                maxLength={180}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Off-GitHub local coding & design activity"
              />
            </label>

            <label className="shareSheet__field">
              <span>6-Digit Security Code (Required)</span>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                placeholder="Enter 6-digit code"
              />
            </label>

            <div className="offCal__actions">
              <button
                type="button"
                className="shareSheet__btn isPrimary offCal__addBtn"
                disabled={busy || selectedHasGithub}
                onClick={() => runMutation('add', selectedDate, note, false)}
              >
                {selectedIsOffGithub ? 'Update Off-GitHub Note' : '+ Add Off-GitHub Activity'}
              </button>

              {selectedIsOffGithub && (
                <button
                  type="button"
                  className="shareSheet__btn offCal__undoBtn"
                  disabled={busy}
                  onClick={() => runMutation('remove', selectedDate, note, false)}
                >
                  ↶ Undo / Remove {selectedDate}
                </button>
              )}

              {lastUndoAction && (
                <button
                  type="button"
                  className="shareSheet__btn offCal__undoLastBtn"
                  disabled={busy}
                  onClick={() =>
                    runMutation(
                      lastUndoAction.reverseAction,
                      lastUndoAction.date,
                      lastUndoAction.note,
                      true
                    )
                  }
                >
                  ↶ Undo Last Edit ({lastUndoAction.date})
                </button>
              )}
            </div>

            {statusMsg && (
              <p className={`offCal__status is-${statusKind}`} role="status">
                {statusMsg}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
