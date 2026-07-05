import { useRef, useEffect } from 'react'

export default function VideoBackground() {
  const ref = useRef(null)

  useEffect(() => {
    const v = ref.current
    if (v) v.play().catch(() => {})
  }, [])

  // Rendered as fragments so every child is positioned absolute
  // directly inside the outer div (which creates the stacking context).
  // z:1 puts the video above the fallback bg; z:2 puts the overlay above the video.
  // Content layers in App.jsx start at z:10, so they always sit on top.
  return (
    <>
      {/* Solid dark fallback — visible before the video buffers */}
      <div style={{
        position: 'absolute', inset: 0,
        background: '#09090F',
        zIndex: 0,
      }} />

      <video
        ref={ref}
        autoPlay
        muted
        loop
        playsInline
        style={{
          position: 'absolute', inset: 0,
          width: '100%', height: '100%',
          objectFit: 'cover', objectPosition: 'center',
          zIndex: 1,
        }}
      >
        <source src="/Rak.mp4" type="video/mp4" />
      </video>

      {/* Cinematic overlay — dims video enough for glass UI to read cleanly */}
      <div style={{
        position: 'absolute', inset: 0,
        zIndex: 2,
        background: [
          'linear-gradient(160deg, rgba(8,10,16,0.52) 0%, rgba(8,10,16,0.34) 45%, rgba(8,10,16,0.50) 100%)',
          'radial-gradient(ellipse 60% 55% at 78% 18%, rgba(230,0,33,0.09) 0%, transparent 65%)',
        ].join(', '),
      }} />
    </>
  )
}
