import { useEffect, useRef } from 'react'

/**
 * Background3D — "Next-Gen AI Fintech" living background.
 *
 * A flat, seamlessly tileable Higgsfield texture
 * (public/assets/rakbank-aiflow-tile.jpg) drifts diagonally forever via the
 * .bg-flow keyframe animation in index.css (60s linear infinite).
 * Deep slate/navy base with soft teal and indigo ambient glows — calm,
 * intelligent, never competing with the glass UI on top.
 *
 * Layer stack:
 *   z 0  solid #0F172A base
 *   z 1  animated tile layer — ambient texture
 *   z 2  teal + indigo glow orbs (CSS animation)
 *   z 3  slate overlay — guarantees crisp card contrast
 *
 * A whisper of pointer/scroll drift (a few px of translate, lerped per rAF,
 * written straight to the DOM — no re-renders) adds gentle depth.
 *
 * Props:
 *   scrollRef — ref to the scrollable content container in App.jsx
 *   dimmed    — true on dashboard tabs: texture fades further back
 */
export default function Background3D({ scrollRef, dimmed = false }) {
  const driftRef = useRef(null)

  useEffect(() => {
    let tx = 0, ty = 0, ts = 0   // targets: pointer x/y, scrollTop
    let cx = 0, cy = 0, cs = 0   // lerped currents
    let raf

    const onMove = (e) => {
      tx = (e.clientX / window.innerWidth)  * 2 - 1
      ty = (e.clientY / window.innerHeight) * 2 - 1
    }
    const onScroll = () => {
      ts = scrollRef?.current ? scrollRef.current.scrollTop : 0
    }

    const tick = () => {
      cx += (tx - cx) * 0.05
      cy += (ty - cy) * 0.05
      cs += (ts - cs) * 0.07
      if (driftRef.current)
        driftRef.current.style.transform =
          `translate3d(${cx * -8}px, ${cy * -6 - cs * 0.04}px, 0) scale(1.04)`
      raf = requestAnimationFrame(tick)
    }

    window.addEventListener('mousemove', onMove, { passive: true })
    const sc = scrollRef?.current
    sc?.addEventListener('scroll', onScroll, { passive: true })
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('mousemove', onMove)
      sc?.removeEventListener('scroll', onScroll)
    }
  }, [scrollRef])

  return (
    <div style={{
      position: 'absolute', inset: 0, overflow: 'hidden',
      background: 'linear-gradient(180deg, #0F172A 0%, #131C33 55%, #0F172A 100%)',
    }}>
      {/* Drift wrapper — subtle pointer/scroll motion on top of the CSS flow */}
      <div ref={driftRef} style={{
        position: 'absolute', inset: '-4%', willChange: 'transform',
      }}>
        {/* z1 — infinitely flowing seamless texture */}
        <div className="bg-flow" style={{
          position: 'absolute', inset: 0,
          opacity: dimmed ? 0.22 : 0.42,
          transition: 'opacity 0.65s ease',
        }} />

        {/* z2 — ambient brand glows: crimson top-right, silver bottom-left */}
        <div className="bg3d-orb" style={{
          position: 'absolute', width: '44vw', height: '44vw',
          top: '-16%', right: '-10%',
          background: 'radial-gradient(circle, rgba(230,0,33,0.10) 0%, transparent 62%)',
          opacity: dimmed ? 0.5 : 1,
        }} />
        <div className="bg3d-orb bg3d-orb-slow" style={{
          position: 'absolute', width: '38vw', height: '38vw',
          bottom: '-12%', left: '-8%',
          background: 'radial-gradient(circle, rgba(226,232,240,0.07) 0%, transparent 65%)',
          opacity: dimmed ? 0.5 : 1,
        }} />
      </div>

      {/* z3 — readability overlay: keeps cards and drop-zone at full contrast */}
      <div style={{
        position: 'absolute', inset: 0, pointerEvents: 'none',
        background: [
          `linear-gradient(160deg, rgba(15,23,42,${dimmed ? 0.55 : 0.35}) 0%, rgba(15,23,42,${dimmed ? 0.42 : 0.20}) 45%, rgba(15,23,42,${dimmed ? 0.58 : 0.38}) 100%)`,
          'radial-gradient(ellipse 130% 100% at 50% 50%, transparent 60%, rgba(8,13,26,0.40) 100%)',
        ].join(', '),
        transition: 'background 0.65s ease',
      }} />
    </div>
  )
}
