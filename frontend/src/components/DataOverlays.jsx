import { useEffect, useRef, useState } from 'react'

/**
 * DataOverlays — floating glass data panels synced to the scroll-scrubbed
 * video, styled strictly to the RAKBANK identity: crimson red, deep
 * burgundy, stark white, metallic silver. Each overlay owns a window of
 * scroll progress and fades in/out at its edges, choreographed with the
 * card break-apart in the background:
 *
 *   depth 1 (0.10–0.38)  typewriter — customer names + scrambled card
 *                         numbers, crisp white
 *   depth 2 (0.40–0.66)  "Growing Deposits" bar chart, RAKBANK red gradient
 *   depth 3 (0.68–0.96)  complaint routing — ATM PIN Reissue / Balance
 *                         Transfer flowing into a Contact Center node
 *
 * Opacity/translate are written straight to DOM nodes from one rAF loop
 * reading `progressRef` — zero re-renders at 60fps. Only the typewriter
 * text and the bar-growth trigger touch React state, at human speed.
 */

// Opacity 0→1→0 across [a,b] with a fade ramp of width f on each side.
const windowOpacity = (p, a, b, f = 0.05) => {
  if (p <= a - f || p >= b + f) return 0
  if (p < a) return (p - (a - f)) / f
  if (p > b) return ((b + f) - p) / f
  return 1
}

const CUSTOMERS = [
  { name: 'Aisha Al Mansoori', card: '4532 78•• •••• 1094' },
  { name: 'Rohan Mehta',       card: '5241 03•• •••• 8867' },
  { name: 'Fatima Hassan',     card: '4716 55•• •••• 2231' },
  { name: 'Omar Abdullah',     card: '5399 21•• •••• 6402' },
]

const BARS = [34, 52, 47, 68, 83, 100]

// Glass panel — heavy frost with a very subtle dark-red tint so panels
// belong to the crimson video behind them while staying fully legible.
const panel = {
  position: 'absolute',
  background: 'rgba(26,8,14,0.48)',
  backdropFilter: 'blur(12px) saturate(150%)',
  WebkitBackdropFilter: 'blur(12px) saturate(150%)',
  border: '1px solid rgba(255,255,255,0.14)',
  borderRadius: 14,
  boxShadow: '0 1px 0 rgba(255,255,255,0.07) inset, 0 12px 40px rgba(10,2,5,0.50)',
  padding: '16px 18px',
}

const label = {
  fontSize: 10, fontWeight: 700, letterSpacing: '0.12em',
  textTransform: 'uppercase', color: 'rgba(255,255,255,0.42)', marginBottom: 10,
}

export default function DataOverlays({ progressRef }) {
  const g1 = useRef(null), g2 = useRef(null), g3 = useRef(null), hint = useRef(null)
  const [typed, setTyped]       = useState('')
  const [entryIdx, setEntryIdx] = useState(0)
  const [barsUp, setBarsUp]     = useState(false)
  const barsUpRef = useRef(false)

  // Choreography loop — writes opacity + drift straight to the DOM.
  useEffect(() => {
    let raf
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const p = progressRef?.current ?? 0

      const set = (el, o, dy) => {
        if (!el) return
        el.style.opacity = o
        el.style.transform = `translateY(${dy}px)`
        el.style.visibility = o < 0.01 ? 'hidden' : 'visible'
      }
      set(g1.current, windowOpacity(p, 0.10, 0.38), (1 - windowOpacity(p, 0.10, 0.38)) * 18)
      const o2 = windowOpacity(p, 0.40, 0.66)
      set(g2.current, o2, (1 - o2) * 18)
      set(g3.current, windowOpacity(p, 0.68, 0.96), (1 - windowOpacity(p, 0.68, 0.96)) * 18)

      // Bars rise once their panel is properly on screen; reset when it leaves.
      if (o2 > 0.6 && !barsUpRef.current) { barsUpRef.current = true;  setBarsUp(true) }
      if (o2 < 0.1 && barsUpRef.current)  { barsUpRef.current = false; setBarsUp(false) }

      // Scroll hint fades away as soon as the journey starts.
      if (hint.current) hint.current.style.opacity = Math.max(0, 1 - p * 14)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [progressRef])

  // Typewriter — types name + card, holds, then moves to the next customer.
  useEffect(() => {
    const full = `${CUSTOMERS[entryIdx].name}\n${CUSTOMERS[entryIdx].card}`
    let i = 0, hold
    const iv = setInterval(() => {
      i += 1
      setTyped(full.slice(0, i))
      if (i >= full.length) {
        clearInterval(iv)
        hold = setTimeout(() => setEntryIdx(n => (n + 1) % CUSTOMERS.length), 1400)
      }
    }, 42)
    return () => { clearInterval(iv); clearTimeout(hold) }
  }, [entryIdx])

  const [typedName = '', typedCard = ''] = typed.split('\n')

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 15, pointerEvents: 'none' }}>

      {/* ── Depth 1 — incoming customer stream (typewriter, crisp white) ── */}
      {/* left offset clears the floating sidebar (24px + 212px + gap) */}
      <div ref={g1} style={{ ...panel, left: 'max(6vw, 262px)', top: '26%', width: 250, opacity: 0 }}>
        <div style={label}>Incoming Complaint Stream</div>
        <div style={{
          fontFamily: 'JetBrains Mono, monospace', fontSize: 14,
          color: '#FFFFFF', minHeight: 22, letterSpacing: '0.01em',
        }}>
          {typedName}
          {!typedCard && <span className="tw-caret" />}
        </div>
        <div style={{
          fontFamily: 'JetBrains Mono, monospace', fontSize: 12,
          color: 'rgba(255,255,255,0.72)', minHeight: 18, marginTop: 4,
        }}>
          {typedCard}
          {typedCard && <span className="tw-caret" />}
        </div>
        <div style={{ marginTop: 10, fontSize: 10, color: 'rgba(255,255,255,0.32)' }}>
          PII masked at ingestion
        </div>
      </div>

      {/* ── Depth 2 — growing deposits, RAKBANK red gradient ───── */}
      <div ref={g2} style={{ ...panel, right: 'max(4vw, 24px)', top: '30%', width: 240, opacity: 0 }}>
        <div style={label}>Growing Deposits</div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 96 }}>
          {BARS.map((h, i) => (
            <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' }}>
              <div style={{
                height: barsUp ? `${h}%` : '0%',
                borderRadius: 4,
                background: 'linear-gradient(180deg, #FF5570 0%, #E60021 55%, #8F0018 100%)',
                boxShadow: '0 0 12px rgba(230,0,33,0.38)',
                transition: `height 1.1s cubic-bezier(0.16,1,0.3,1) ${i * 90}ms`,
              }} />
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.32)' }}>Q1</span>
          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.32)' }}>Q2</span>
          <span style={{ fontSize: 11, fontFamily: 'JetBrains Mono, monospace', color: '#FF8095' }}>
            {barsUp ? '+100%' : '0%'}
          </span>
        </div>
      </div>

      {/* ── Depth 3 — complaint routing through contact center ─── */}
      <div ref={g3} style={{ ...panel, left: 'max(6vw, 262px)', bottom: '18%', width: 300, opacity: 0 }}>
        <div style={label}>Live Routing</div>
        <svg width="100%" height="110" viewBox="0 0 264 110" fill="none">
          {/* Connecting lines — white + crimson dashes flow toward the hub */}
          <path d="M96 26 C 140 26, 150 55, 190 55" className="dash-flow" stroke="rgba(255,255,255,0.60)" strokeWidth="1.5" />
          <path d="M96 84 C 140 84, 150 55, 190 55" className="dash-flow" stroke="rgba(230,0,33,0.80)" strokeWidth="1.5" />
          {/* Source nodes */}
          <g>
            <rect x="2" y="14" width="94" height="24" rx="7" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.32)" />
            <text x="49" y="30" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontFamily="Inter, sans-serif" fontWeight="600">ATM PIN Reissue</text>
            <rect x="2" y="72" width="94" height="24" rx="7" fill="rgba(230,0,33,0.12)" stroke="rgba(230,0,33,0.40)" />
            <text x="49" y="88" textAnchor="middle" fill="#FF8095" fontSize="9.5" fontFamily="Inter, sans-serif" fontWeight="600">Balance Transfer</text>
          </g>
          {/* Contact-center hub — metallic silver ring */}
          <circle cx="212" cy="55" r="22" fill="rgba(255,255,255,0.09)" stroke="rgba(226,232,240,0.55)" strokeWidth="1.5" />
          <circle cx="212" cy="55" r="22" className="hub-pulse" fill="none" stroke="rgba(230,0,33,0.50)" />
          <text x="212" y="52" textAnchor="middle" fill="#F1F5F9" fontSize="8.5" fontFamily="Inter, sans-serif" fontWeight="700">CONTACT</text>
          <text x="212" y="63" textAnchor="middle" fill="#F1F5F9" fontSize="8.5" fontFamily="Inter, sans-serif" fontWeight="700">CENTER</text>
        </svg>
        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.32)', marginTop: 6 }}>
          Complaints auto-routed by AI classification
        </div>
      </div>

      {/* ── Scroll hint — visible only at the very top ──────────── */}
      <div ref={hint} style={{
        position: 'absolute', bottom: 26, left: '50%', transform: 'translateX(-50%)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
      }}>
        <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.38)' }}>
          Scroll to explore
        </span>
        <div className="scroll-hint-dot" />
      </div>
    </div>
  )
}
