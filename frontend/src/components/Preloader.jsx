import { useState, useEffect, useRef } from 'react'

const CSS = `
@keyframes drift-a {
  0%,100%{ transform:translate(0,0); }
  38%    { transform:translate(-9px,-13px); }
  70%    { transform:translate(7px,8px); }
}
@keyframes drift-b {
  0%,100%{ transform:translate(0,0); }
  45%    { transform:translate(10px,-10px); }
  72%    { transform:translate(-7px,7px); }
}
@keyframes drift-c {
  0%,100%{ transform:translate(0,0); }
  50%    { transform:translate(-8px,12px); }
}
@keyframes drift-d {
  0%,100%{ transform:translate(0,0); }
  42%    { transform:translate(6px,-8px); }
  75%    { transform:translate(-4px,10px); }
}
@keyframes breathe {
  0%,100%{ transform:scale(1); }
  50%    { transform:scale(1.018); }
}
`

// Glass bubble surface — mimics real glass with a soft pinkish-red tint
function Sphere({ d, children, style }) {
  return (
    <div style={{
      width:d, height:d, borderRadius:'50%',
      flexShrink:0, position:'relative',
      background:'radial-gradient(circle at 34% 27%, rgba(255,185,185,0.12) 0%, rgba(230,0,33,0.06) 38%, rgba(80,0,12,0.03) 62%, transparent 100%)',
      border:'1.5px solid rgba(255,150,150,0.16)',
      backdropFilter:'blur(8px)',
      WebkitBackdropFilter:'blur(8px)',
      boxShadow:'inset 0 2px 0 rgba(255,255,255,0.10), inset -15px -15px 35px rgba(0,0,0,0.18), 0 0 50px rgba(230,0,33,0.07), 0 18px 55px rgba(0,0,0,0.45)',
      ...style,
    }}>
      {/* Refraction highlight — the bright crescent that makes glass look real */}
      <div style={{
        position:'absolute', inset:0, borderRadius:'50%', pointerEvents:'none',
        background:'radial-gradient(ellipse 58% 48% at 35% 26%, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.04) 55%, transparent 100%)',
      }}/>
      {children}
    </div>
  )
}

// Satellite bubbles: size, position relative to viewport center, drift keyframe, stagger delay
const SATS = [
  { d:68,  top:'calc(50% - 184px)', left:'calc(50% - 194px)', anim:'drift-b 5.5s ease-in-out 0.4s infinite',  delay:'0.15s' },
  { d:42,  top:'calc(50% - 31px)',  left:'calc(50% + 134px)', anim:'drift-a 4.8s ease-in-out 0.6s infinite',  delay:'0.35s' },
  { d:54,  top:'calc(50% + 93px)',  left:'calc(50% - 182px)', anim:'drift-c 6.2s ease-in-out 1.0s infinite',  delay:'0.55s' },
  { d:36,  top:'calc(50% - 118px)', left:'calc(50% + 102px)', anim:'drift-d 5.0s ease-in-out 0.2s infinite',  delay:'0.25s' },
]

export default function Preloader({ onComplete }) {
  const [phase, setPhase] = useState('idle')
  const [count, setCount] = useState(0)
  const raf = useRef(null)

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    const t = [
      // 60ms  — main sphere springs in
      setTimeout(() => setPhase('bubble'), 60),
      // 680ms — satellites drift in, counter starts climbing
      setTimeout(() => {
        setPhase('text')
        const t0 = performance.now(), dur = 2500
        const tick = now => {
          const p = Math.min((now - t0) / dur, 1)
          setCount(Math.round((1 - Math.pow(1 - p, 1.9)) * 100))  // ease-out^1.9
          if (p < 1) raf.current = requestAnimationFrame(tick)
        }
        raf.current = requestAnimationFrame(tick)
      }, 680),
      // 3350ms — begin exit
      setTimeout(() => setPhase('expanding'), 3350),
      // 4050ms — fade the whole screen to transparent
      setTimeout(() => setPhase('fading'),    4050),
      // 4550ms — unmount and hand off
      setTimeout(() => {
        setPhase('done')
        document.body.style.overflow = ''
        onComplete?.()
      }, 4550),
    ]
    return () => {
      t.forEach(clearTimeout)
      if (raf.current) cancelAnimationFrame(raf.current)
      document.body.style.overflow = ''
    }
  }, [])

  if (phase === 'done') return null

  const up      = phase !== 'idle'
  const stable  = phase === 'bubble' || phase === 'text'
  const live    = phase === 'text'
  const exiting = phase === 'expanding' || phase === 'fading'
  const fading  = phase === 'fading'

  return (
    <>
      <style>{CSS}</style>
      <div style={{
        position:'fixed', inset:0, zIndex:9999,
        background:'#09090F',
        display:'flex', alignItems:'center', justifyContent:'center',
        overflow:'hidden',
        // Delayed fade so the exit orb has a moment to expand first
        opacity: fading ? 0 : 1,
        transition: fading ? 'opacity 0.5s ease 0.18s' : 'none',
        pointerEvents: exiting ? 'none' : 'all',
      }}>

        {/* ── Ambient glow behind all spheres ── */}
        <div style={{
          position:'absolute', width:500, height:500, borderRadius:'50%', pointerEvents:'none',
          background:'radial-gradient(circle, rgba(230,0,33,0.07) 0%, transparent 60%)',
          opacity: up ? 1 : 0, transition:'opacity 1.2s ease',
        }}/>

        {/* ── Exit expansion orb (soft coral wash before fade) ── */}
        <div style={{
          position:'absolute', width:8, height:8, borderRadius:'50%',
          background:'radial-gradient(circle, rgba(200,0,28,0.38) 0%, rgba(120,0,16,0.18) 45%, transparent 72%)',
          transform: fading ? 'scale(500)' : 'scale(1)',
          opacity: fading ? 1 : 0,
          transition: fading ? 'transform 0.80s cubic-bezier(0.55,0,1,1), opacity 0.1s ease' : 'none',
          pointerEvents:'none', zIndex:1,
        }}/>

        {/* ── Satellite bubbles ── */}
        {SATS.map((s, i) => (
          <div key={i} style={{
            position:'absolute', top:s.top, left:s.left,
            opacity: live ? 1 : 0,
            transition:`opacity 0.75s ease ${s.delay}`,
            animation: live ? s.anim : 'none',
          }}>
            <Sphere d={s.d}/>
          </div>
        ))}

        {/* ── Main sphere (220 px) ── */}
        <div style={{
          position:'relative', zIndex:2,
          transform: up ? 'scale(1)' : 'scale(0)',
          opacity: up ? 1 : 0,
          transition: phase === 'idle' ? 'none' : 'transform 0.9s cubic-bezier(0.34,1.56,0.64,1), opacity 0.4s ease',
          animation: stable ? 'breathe 3.2s ease-in-out infinite' : 'none',
        }}>
          <Sphere d={220} style={{
            border:'1.5px solid rgba(255,165,165,0.20)',
            boxShadow:'inset 0 2px 0 rgba(255,255,255,0.12), inset -22px -22px 48px rgba(0,0,0,0.20), 0 0 90px rgba(230,0,33,0.10), 0 24px 75px rgba(0,0,0,0.50)',
          }}>
            {/* RAKBANK branding inside the sphere */}
            <div style={{
              position:'absolute', inset:0,
              display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center',
              gap:5,
              opacity: stable ? 1 : 0,
              transition:'opacity 0.6s ease 0.35s',
            }}>
              <div style={{
                fontFamily:'Inter, system-ui, sans-serif',
                fontSize:19, fontWeight:800, letterSpacing:'-0.04em',
                color:'rgba(255,255,255,0.90)', userSelect:'none',
              }}>
                RAK<em style={{ fontStyle:'normal', color:'rgba(255,120,130,0.90)' }}>BANK</em>
              </div>
              <div style={{
                fontFamily:'Inter, system-ui, sans-serif',
                fontSize:7.5, fontWeight:600, letterSpacing:'0.20em',
                textTransform:'uppercase', color:'rgba(255,255,255,0.28)', userSelect:'none',
              }}>
                Analytics
              </div>
            </div>
          </Sphere>
        </div>

        {/* ── 0–100% counter ── */}
        <div style={{
          position:'absolute', bottom:'10%', left:'50%', transform:'translateX(-50%)',
          textAlign:'center', pointerEvents:'none',
          opacity: live ? 1 : 0,
          transition:'opacity 0.7s ease 0.5s',
        }}>
          {/* Big thin number */}
          <div style={{
            fontFamily:'Inter, system-ui, sans-serif',
            fontSize:52, fontWeight:100, letterSpacing:'-0.05em', lineHeight:1,
            color:'rgba(255,255,255,0.18)', userSelect:'none',
          }}>
            {count}
            <span style={{ fontSize:22, fontWeight:200, color:'rgba(255,255,255,0.11)', marginLeft:2 }}>%</span>
          </div>
          {/* Thin progress line */}
          <div style={{ height:1, width:76, margin:'10px auto 0', background:'rgba(255,255,255,0.07)', borderRadius:99, overflow:'hidden', position:'relative' }}>
            <div style={{
              position:'absolute', inset:0,
              width:`${count}%`,
              background:'linear-gradient(90deg, rgba(255,110,110,0.48), rgba(230,0,33,0.26))',
              borderRadius:99, transition:'width 0.12s linear',
            }}/>
          </div>
        </div>

      </div>
    </>
  )
}
