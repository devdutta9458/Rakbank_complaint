import { useState, useCallback, useRef } from 'react'
import {
  CloudUpload, FileSpreadsheet, ShieldCheck, Brain,
  BarChart3, CheckCircle2, Loader2, AlertCircle, ArrowRight, Sparkles,
} from 'lucide-react'

const API_BASE = import.meta.env.VITE_API_URL || ''

const STAGES = [
  { key:'ingesting',   label:'Parsing',      icon:FileSpreadsheet, color:'#CBD5E1' },
  { key:'anonymizing', label:'Anonymizing',  icon:ShieldCheck,     color:'#FF8095' },
  { key:'analyzing',   label:'AI Analysis',  icon:Brain,           color:'#E60021' },
  { key:'complete',    label:'Complete',     icon:BarChart3,       color:'#34d399' },
]

const FEATURES = [
  {
    icon: Brain, color: '#FF8095', bg: 'rgba(230,0,33,0.10)', border: 'rgba(230,0,33,0.26)',
    title: 'Claude AI',
    body: 'Category, sub-issue, sentiment, root cause and resolution for every complaint.',
  },
  {
    icon: ShieldCheck, color: '#E2E8F0', bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,255,255,0.20)',
    title: 'PII Shield',
    body: 'Customer identifiers stripped and anonymized before any processing.',
  },
  {
    icon: BarChart3, color: '#F87171', bg: 'rgba(143,0,24,0.16)', border: 'rgba(230,0,33,0.22)',
    title: 'Live Dashboard',
    body: 'Interactive charts, anomaly detection and deep-dive explorer in seconds.',
  },
]

export default function UploadConfig({ onComplete }) {
  const [dragOver, setDragOver]   = useState(false)
  const [uploading, setUploading] = useState(false)
  const [status, setStatus]       = useState(null)
  const [error, setError]         = useState(null)
  const fileRef = useRef(null)

  // Parse a fetch Response as JSON, translating empty/HTML bodies (backend
  // down, proxy 5xx) into an actionable message instead of a JSON parse error.
  const parseJson = async (resp) => {
    try { return await resp.json() }
    catch {
      throw new Error(`The analysis service is unreachable (HTTP ${resp.status || '???'}). Start the backend: cd backend && python main.py`)
    }
  }

  const processFile = useCallback(async (file) => {
    setError(null); setUploading(true)
    setStatus({ stage:'ingesting', progress:5, message:'Uploading…' })
    const fd = new FormData(); fd.append('file', file)
    try {
      const r = await fetch(`${API_BASE}/api/upload`, { method:'POST', body:fd })
      if (!r.ok) { const e = await parseJson(r); throw new Error(e.detail || 'Upload failed') }
      const { job_id, total_complaints } = await parseJson(r)
      setStatus({ stage:'anonymizing', progress:15, message:`${total_complaints} complaints ingested` })
      let done = false
      while (!done) {
        await new Promise(res => setTimeout(res, 800))
        const sr = await fetch(`${API_BASE}/api/status/${job_id}`)
        const data = await parseJson(sr)
        setStatus({ stage:data.status, progress:data.progress, message:data.message })
        if (data.status === 'complete') {
          done = true
          const [ar, cr] = await Promise.all([
            fetch(`${API_BASE}/api/analytics/${job_id}`), fetch(`${API_BASE}/api/complaints/${job_id}`),
          ])
          onComplete(job_id, await parseJson(ar), (await parseJson(cr)).complaints)
        } else if (data.status === 'error') throw new Error(data.message)
      }
    } catch (err) {
      setError(err.message); setStatus(null)
    } finally { setUploading(false) }
  }, [onComplete])

  const onDrop   = useCallback(e => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) processFile(f) }, [processFile])
  const onChange = useCallback(e => { const f = e.target.files?.[0]; if (f) processFile(f) }, [processFile])

  const currentIdx = status ? STAGES.findIndex(s => s.key === status.stage) : -1

  return (
    <div style={{ maxWidth:620, margin:'0 auto' }} className="fade-up">

      {/* ── Hero ─────────────────────────────────────────────── */}
      <div style={{ marginBottom:36 }}>
        <div style={{
          display:'inline-flex', alignItems:'center', gap:6,
          padding:'4px 12px', borderRadius:99,
          background:'rgba(230,0,33,0.12)',
          border:'1px solid rgba(230,0,33,0.30)',
          backdropFilter:'blur(12px)',
          WebkitBackdropFilter:'blur(12px)',
          marginBottom:16,
        }}>
          <Sparkles size={11} color="#FF8095" />
          <span style={{ fontSize:11, fontWeight:600, color:'rgba(241,245,249,0.90)', letterSpacing:'0.06em' }}>
            AI-Powered Analysis
          </span>
        </div>

        <h1 style={{
          fontSize:32, fontWeight:800, lineHeight:1.15, letterSpacing:'-0.035em',
          color:'#F1F5F9', marginBottom:12, textShadow:'0 2px 20px rgba(2,6,17,0.40)',
        }}>
          Analyze{' '}
          <span style={{
            background:'linear-gradient(90deg, #E60021 0%, #FF5570 100%)',
            WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent',
            backgroundClip:'text',
          }}>
            complaints
          </span>
          {' '}at scale
        </h1>

        <p style={{ fontSize:15, color:'rgba(241,245,249,0.62)', lineHeight:1.65, maxWidth:480 }}>
          Upload your IBPS export and receive an AI-powered executive dashboard
          with category classification, sentiment analysis, and trend detection.
        </p>
      </div>

      {/* ── Drop zone — frosted glass, cyan glow when engaged ── */}
      <div
        onDragOver={e => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        onClick={() => !uploading && fileRef.current?.click()}
        className={dragOver ? 'dz-active' : undefined}
        style={{
          position:'relative', borderRadius:20,
          border:`1.5px dashed ${dragOver ? 'rgba(230,0,33,0.85)' : 'rgba(241,245,249,0.22)'}`,
          background: dragOver
            ? 'rgba(230,0,33,0.08)'
            : 'rgba(30,41,59,0.40)',
          backdropFilter:'blur(12px)',
          WebkitBackdropFilter:'blur(12px)',
          padding:'56px 40px', textAlign:'center',
          cursor: uploading ? 'default' : 'pointer',
          opacity: uploading ? 0.6 : 1,
          transition:'border-color 0.25s ease, background 0.25s ease, opacity 0.25s ease',
          overflow:'hidden',
        }}
      >
        {/* Corner bracket accents */}
        {[
          { top:14, left:14,  borderTop:'2px solid', borderLeft:'2px solid',   borderRadius:'5px 0 0 0' },
          { top:14, right:14, borderTop:'2px solid', borderRight:'2px solid',  borderRadius:'0 5px 0 0' },
          { bottom:14, left:14,  borderBottom:'2px solid', borderLeft:'2px solid',  borderRadius:'0 0 0 5px' },
          { bottom:14, right:14, borderBottom:'2px solid', borderRight:'2px solid', borderRadius:'0 0 5px 0' },
        ].map((s, i) => (
          <div key={i} style={{
            position:'absolute', width:20, height:20,
            borderColor: dragOver ? 'rgba(230,0,33,0.90)' : 'rgba(241,245,249,0.25)',
            transition:'border-color 0.25s',
            ...s,
          }} />
        ))}

        {dragOver && (
          <div style={{
            position:'absolute', inset:0, pointerEvents:'none',
            background:'radial-gradient(ellipse at 50% 40%, rgba(230,0,33,0.14) 0%, transparent 65%)',
          }} />
        )}

        <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" onChange={onChange} style={{ display:'none' }} />

        <div style={{
          width:56, height:56, margin:'0 auto 20px', borderRadius:16,
          background: dragOver ? 'rgba(230,0,33,0.14)' : 'rgba(241,245,249,0.08)',
          border:`1px solid ${dragOver ? 'rgba(230,0,33,0.45)' : 'rgba(241,245,249,0.16)'}`,
          display:'flex', alignItems:'center', justifyContent:'center',
          transition:'all 0.25s',
          boxShadow: dragOver ? '0 0 24px rgba(230,0,33,0.25)' : '0 2px 8px rgba(2,6,17,0.20)',
        }}>
          {uploading
            ? <Loader2 size={22} color="#E60021" className="spin" />
            : <CloudUpload size={22} color={dragOver ? '#FF8095' : 'rgba(241,245,249,0.65)'} />
          }
        </div>

        <p style={{ fontSize:16, fontWeight:600, color:'rgba(241,245,249,0.92)', marginBottom:6, letterSpacing:'-0.01em' }}>
          {dragOver ? 'Release to analyze' : 'Drop your file here'}
        </p>
        <p style={{ fontSize:13, color:'rgba(241,245,249,0.45)', marginBottom:24 }}>
          or click to browse your computer
        </p>

        {/* Primary CTA — RAKBANK red, by design the only red action */}
        <button
          onClick={e => { e.stopPropagation(); !uploading && fileRef.current?.click() }}
          className="btn-red"
          style={{ margin:'0 auto' }}
        >
          Choose file <ArrowRight size={13} />
        </button>

        <p style={{ marginTop:22, fontSize:11, color:'rgba(241,245,249,0.25)', letterSpacing:'0.03em' }}>
          .csv · .xlsx · .xls &nbsp;·&nbsp; requires: complaint_id, raised_date, channel, description
        </p>
      </div>

      {/* ── Processing ─────────────────────────────────────────── */}
      {status && (
        <div className="card fade-up" style={{ marginTop:14, padding:'22px 22px 18px' }}>
          <div style={{ marginBottom:20 }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
              <span style={{ fontSize:10, fontWeight:700, letterSpacing:'0.1em', textTransform:'uppercase', color:'rgba(241,245,249,0.38)' }}>
                Processing
              </span>
              <span style={{ fontSize:11, fontFamily:'JetBrains Mono, monospace', color:'rgba(241,245,249,0.48)' }}>
                {Math.round(status.progress)}%
              </span>
            </div>
            <div style={{ height:2, background:'rgba(241,245,249,0.10)', borderRadius:99, overflow:'hidden' }}>
              <div style={{
                height:'100%', borderRadius:99,
                width:`${status.progress}%`,
                background:'linear-gradient(90deg,#E60021,#FF5570)',
                boxShadow:'0 0 8px rgba(230,0,33,0.35)',
                transition:'width 0.5s cubic-bezier(0.4,0,0.2,1)',
              }} />
            </div>
          </div>

          <div style={{ display:'flex', gap:0 }}>
            {STAGES.map((s, i) => {
              const done = currentIdx > i, active = currentIdx === i, last = i === STAGES.length - 1
              return (
                <div key={s.key} style={{ flex:1, display:'flex', alignItems:'center' }}>
                  <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:6, flex: last ? 0 : undefined }}>
                    <div style={{
                      width:30, height:30, borderRadius:8,
                      display:'flex', alignItems:'center', justifyContent:'center',
                      background: done ? 'rgba(52,211,153,0.12)' : active ? 'rgba(241,245,249,0.08)' : 'rgba(241,245,249,0.04)',
                      border:`1px solid ${done ? 'rgba(52,211,153,0.28)' : active ? 'rgba(241,245,249,0.18)' : 'rgba(241,245,249,0.09)'}`,
                      flexShrink:0, transition:'all 0.3s',
                    }}>
                      {done ? <CheckCircle2 size={12} color="#34d399" />
                        : active ? <Loader2 size={12} color={s.color} className="spin" />
                        : <s.icon size={12} color="rgba(241,245,249,0.28)" />}
                    </div>
                    <span style={{
                      fontSize:10, fontWeight:500, textAlign:'center', whiteSpace:'nowrap',
                      color: done ? '#34d399' : active ? 'rgba(241,245,249,0.80)' : 'rgba(241,245,249,0.34)',
                      transition:'color 0.3s',
                    }}>{s.label}</span>
                  </div>
                  {!last && (
                    <div style={{
                      flex:1, height:1, marginBottom:22,
                      background: done ? 'rgba(52,211,153,0.30)' : 'rgba(241,245,249,0.10)',
                      transition:'background 0.3s',
                    }} />
                  )}
                </div>
              )
            })}
          </div>

          <p style={{ fontSize:12, color:'rgba(241,245,249,0.42)', marginTop:14, textAlign:'center' }}>
            {status.message}
          </p>
        </div>
      )}

      {/* ── Error ──────────────────────────────────────────────── */}
      {error && (
        <div style={{
          marginTop:12, padding:'12px 16px', borderRadius:11,
          background:'rgba(230,0,33,0.08)', border:'1px solid rgba(230,0,33,0.22)',
          backdropFilter:'blur(12px)',
          WebkitBackdropFilter:'blur(12px)',
          display:'flex', gap:10, alignItems:'flex-start',
        }}>
          <AlertCircle size={14} color="#ff5570" style={{ flexShrink:0, marginTop:1 }} />
          <div>
            <p style={{ fontSize:13, fontWeight:600, color:'#ff5570', marginBottom:2 }}>Upload failed</p>
            <p style={{ fontSize:12, color:'rgba(241,245,249,0.55)' }}>{error}</p>
          </div>
        </div>
      )}

      {/* ── Feature cards — frosted glass over the flowing bg ──── */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:10, marginTop:28 }}>
        {FEATURES.map((f, i) => (
          <div key={i} className="card-lift" style={{ padding:18 }}>
            <div style={{
              width:32, height:32, borderRadius:9, marginBottom:13,
              background: f.bg, border:`1px solid ${f.border}`,
              display:'flex', alignItems:'center', justifyContent:'center',
            }}>
              <f.icon size={14} color={f.color} />
            </div>
            <p style={{ fontSize:13, fontWeight:600, color:'#F1F5F9', marginBottom:6, letterSpacing:'-0.01em' }}>
              {f.title}
            </p>
            <p style={{ fontSize:12, color:'rgba(241,245,249,0.55)', lineHeight:1.6 }}>{f.body}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
