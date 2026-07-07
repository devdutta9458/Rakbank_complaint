import { useEffect, useRef } from 'react'

/**
 * ScrollVideoBackground — ylem.watch-style scroll-scrubbed video.
 *
 * A pre-rendered Higgsfield 3D video (credit card breaking apart into
 * floating layers) sits fixed behind the UI. It never plays on its own:
 * its currentTime is tied directly to scroll depth, so scrolling down
 * breaks the card apart frame by frame and scrolling up reforms it.
 *
 * The scrub target is the App scroll container's progress (0..1), lerped
 * every rAF for weighty, fluid motion. The same lerped progress is written
 * into `progressRef` so overlay components can sync to the exact frame
 * being shown without re-rendering.
 *
 * Props:
 *   scrollRef   — ref to the scrollable content container
 *   progressRef — mutable ref this component writes lerped progress into
 *   active      — false on dashboard tabs: video fades out and scrubbing pauses
 */
export default function ScrollVideoBackground({ scrollRef, progressRef, active = true }) {
  const videoRef  = useRef(null)
  const activeRef = useRef(active)
  activeRef.current = active

  useEffect(() => {
    const v = videoRef.current
    if (!v) return

    let target = 0, current = 0, ready = false, raf

    const onMeta = () => { ready = true }
    v.addEventListener('loadedmetadata', onMeta)
    if (v.readyState >= 1) ready = true

    const onScroll = () => {
      const el = scrollRef?.current
      if (!el) return
      const max = el.scrollHeight - el.clientHeight
      target = max > 0 ? Math.min(el.scrollTop / max, 1) : 0
    }
    const sc = scrollRef?.current
    sc?.addEventListener('scroll', onScroll, { passive: true })
    onScroll()

    const tick = () => {
      raf = requestAnimationFrame(tick)
      if (!activeRef.current) return
      current += (target - current) * 0.08
      if (progressRef) progressRef.current = current
      if (ready && v.duration && !v.seeking) {
        const t = current * (v.duration - 0.05)
        // Only seek when the frame would visibly change — avoids seek spam.
        if (Math.abs(v.currentTime - t) > 0.01) v.currentTime = t
      }
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      v.removeEventListener('loadedmetadata', onMeta)
      sc?.removeEventListener('scroll', onScroll)
    }
  }, [scrollRef, progressRef])

  return (
    <div style={{
      position: 'fixed', inset: 0,
      width: '100vw', height: '100vh',
      opacity: active ? 1 : 0,
      transition: 'opacity 0.65s ease',
      pointerEvents: 'none',
    }}>
      <video
        ref={videoRef}
        muted
        playsInline
        preload="auto"
        style={{
          position: 'absolute', inset: 0,
          width: '100%', height: '100%',
          objectFit: 'cover', objectPosition: 'center',
        }}
      >
        <source src="/assets/rakbank-card-scrub.mp4" type="video/mp4" />
      </video>

      {/* Readability veil — center kept clear, edges gently darkened */}
      <div style={{
        position: 'absolute', inset: 0,
        background: [
          'linear-gradient(180deg, rgba(15,23,42,0.42) 0%, rgba(15,23,42,0.10) 40%, rgba(15,23,42,0.44) 100%)',
          'radial-gradient(ellipse 130% 100% at 50% 50%, transparent 55%, rgba(8,13,26,0.50) 100%)',
        ].join(', '),
      }} />
    </div>
  )
}
