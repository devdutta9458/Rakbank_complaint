import { useState, useCallback, useRef } from 'react'
import { CloudUpload, BarChart3, Table2, Settings, Activity } from 'lucide-react'
import UploadConfig      from './components/UploadConfig'
import ExecutiveInsights from './components/ExecutiveInsights'
import DeepDiveExplorer  from './components/DeepDiveExplorer'
import Preloader             from './components/Preloader'
import Background3D          from './components/Background3D'
import ScrollVideoBackground from './components/ScrollVideoBackground'
import DataOverlays          from './components/DataOverlays'

const NAV = [
  { id:'upload',   label:'Upload',    icon:CloudUpload },
  { id:'insights', label:'Insights',  icon:BarChart3   },
  { id:'explorer', label:'Deep Dive', icon:Table2      },
]

// Max content width per tab — upload is a narrow landing form;
// insights/explorer need more horizontal real-estate for charts and tables.
const CONTENT_MAX = { upload:640, insights:1100, explorer:1200 }

// Sidebar geometry constants — used to position the header pill.
const SB_LEFT = 24, SB_W = 212, SB_GAP = 24
const HEADER_LEFT = SB_LEFT + SB_W + SB_GAP   // 260 px
const HEADER_H    = 44

function NavItem({ id, label, icon:Icon, active, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        width:'100%', display:'flex', alignItems:'center', gap:9,
        padding:'8px 12px', borderRadius:10, border:'none', cursor:'pointer',
        fontSize:13, fontFamily:'Inter, system-ui, sans-serif',
        fontWeight: active ? 500 : 400, textAlign:'left', marginBottom:2,
        background: active ? 'rgba(230,0,33,0.14)' : 'transparent',
        color:      active ? '#fff' : 'rgba(241,245,249,0.50)',
        boxShadow:  active ? 'inset 3px 0 0 #E60021' : 'none',
        transition:'all 0.13s ease',
      }}
      onMouseEnter={e => {
        if (!active) {
          e.currentTarget.style.background = 'rgba(255,255,255,0.07)'
          e.currentTarget.style.color      = 'rgba(255,255,255,0.85)'
        }
      }}
      onMouseLeave={e => {
        if (!active) {
          e.currentTarget.style.background = 'transparent'
          e.currentTarget.style.color      = 'rgba(255,255,255,0.50)'
        }
      }}
    >
      <Icon size={14} strokeWidth={active ? 2.2 : 1.7} />
      <span style={{ flex:1 }}>{label}</span>
    </button>
  )
}

// Shared glass surface style — slate tinted, frosty blur, delicate 1px border.
const glass = (alpha = 0.50, blur = 12) => ({
  background:            `rgba(15,23,42,${alpha})`,
  backdropFilter:        `blur(${blur}px) saturate(150%)`,
  WebkitBackdropFilter:  `blur(${blur}px) saturate(150%)`,
  border:                '1px solid rgba(255,255,255,0.10)',
})

export default function App() {
  const [tab, setTab]                       = useState('upload')
  const [jobId, setJobId]                   = useState(null)
  const [analytics, setAnalytics]           = useState(null)
  const [complaints, setComplaints]         = useState([])
  const [categoryFilter, setCategoryFilter] = useState(null)
  const [preloaderDone, setPreloaderDone]   = useState(false)
  const scrollRef                           = useRef(null)
  const progressRef                         = useRef(0)   // lerped scroll progress, written by the video scrubber

  const onComplete = useCallback((id, data, rows) => {
    setJobId(id); setAnalytics(data.analytics); setComplaints(rows); setTab('insights')
  }, [])

  const onCategoryClick = useCallback((cat) => {
    setCategoryFilter(p => p === cat ? null : cat); setTab('explorer')
  }, [])

  // Upload tab → full living bg.  Other tabs → same scene, dimmed.
  const isVideoTab = tab === 'upload'

  return (
    <div style={{
      position:'relative', height:'100vh', width:'100vw',
      overflow:'hidden', isolation:'isolate',
      background:'#0F172A',
    }}>

      {/* ── Background stack ──────────────────────────────────────
        * Base:  flat brand texture (all tabs; dimmed off-upload).
        * Above: scroll-scrubbed 3D card video — upload tab only.
        *        Scrubbing writes lerped progress into progressRef,
        *        which the data overlays read to choreograph fades.
        */}
      <div style={{ position:'absolute', inset:0, zIndex:0, pointerEvents:'none' }}>
        <Background3D scrollRef={scrollRef} dimmed={!isVideoTab} />
        <ScrollVideoBackground scrollRef={scrollRef} progressRef={progressRef} active={isVideoTab} />
      </div>

      {/* ── z: 15 ── Floating data overlays synced to the video ── */}
      {isVideoTab && <DataOverlays progressRef={progressRef} />}

      {/* ── z: 9999 ── Splash preloader ──────────────────────── */}
      {!preloaderDone && <Preloader onComplete={() => setPreloaderDone(true)} />}

      {/* ── z: 50 ── Floating Glass Island — sidebar nav ─────── */}
      <aside style={{
        position:'absolute',
        left:SB_LEFT, top:24, bottom:24, width:SB_W,
        zIndex:50,
        borderRadius:20,
        ...glass(0.50, 12),
        boxShadow:'0 24px 64px rgba(2,6,17,0.45), 0 2px 8px rgba(2,6,17,0.22), inset 0 1px 0 rgba(255,255,255,0.08)',
        display:'flex', flexDirection:'column', overflow:'hidden',
      }}>

        {/* Wordmark */}
        <div style={{ padding:'24px 18px 16px' }}>
          <div style={{
            fontSize:16, fontWeight:800, letterSpacing:'-0.045em',
            lineHeight:1, color:'#FFFFFF', userSelect:'none', marginBottom:5,
          }}>
            RAK<em style={{ fontStyle:'normal', color:'#E60021' }}>BANK</em>
          </div>
          <div style={{ fontSize:10, fontWeight:600, color:'rgba(255,255,255,0.28)', letterSpacing:'0.1em', textTransform:'uppercase' }}>
            Complaint Analyzer
          </div>
        </div>

        <div style={{ height:1, background:'rgba(255,255,255,0.07)', margin:'0 14px 8px' }} />

        <div style={{ padding:'6px 14px 4px' }}>
          <span style={{ fontSize:10, fontWeight:600, letterSpacing:'0.1em', textTransform:'uppercase', color:'rgba(255,255,255,0.20)' }}>
            Workspace
          </span>
        </div>

        <nav style={{ padding:'2px 8px', flex:1 }}>
          {NAV.map(item => (
            <NavItem key={item.id} {...item} active={tab===item.id} onClick={() => setTab(item.id)} />
          ))}
        </nav>

        {/* Bottom job status pill */}
        <div>
          <div style={{ height:1, background:'rgba(255,255,255,0.07)', margin:'0 14px' }} />
          <div style={{ padding:'12px 12px 20px' }}>
            {jobId ? (
              <div style={{
                display:'flex', alignItems:'center', gap:8,
                padding:'9px 11px', borderRadius:10,
                background:'rgba(230,0,33,0.12)', border:'1px solid rgba(230,0,33,0.24)',
              }}>
                <Activity size={12} color="#E60021" className="pulse-anim" style={{ flexShrink:0 }} />
                <div style={{ flex:1, overflow:'hidden' }}>
                  <div style={{ fontSize:10, color:'rgba(255,255,255,0.28)', letterSpacing:'0.07em', textTransform:'uppercase', marginBottom:2 }}>Active Job</div>
                  <div style={{ fontSize:11, fontFamily:'JetBrains Mono, monospace', color:'rgba(255,255,255,0.48)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>#{jobId}</div>
                </div>
              </div>
            ) : (
              <div style={{
                display:'flex', alignItems:'center', gap:8,
                padding:'9px 11px', borderRadius:10,
                background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.07)',
              }}>
                <div style={{ width:6, height:6, borderRadius:'50%', background:'rgba(255,255,255,0.16)', flexShrink:0 }} />
                <span style={{ fontSize:12, color:'rgba(255,255,255,0.26)' }}>No active job</span>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* ── z: 20 ── Floating header pill (breadcrumb + meta) ── */}
      <header style={{
        position:'absolute',
        left:HEADER_LEFT, right:24, top:24, height:HEADER_H,
        zIndex:20,
        borderRadius:12,
        ...glass(0.40, 12),
        boxShadow:'0 4px 20px rgba(2,6,17,0.28)',
        display:'flex', alignItems:'center', padding:'0 16px',
      }}>
        <div style={{ display:'flex', alignItems:'center', gap:8, flex:1 }}>
          <span style={{ fontSize:13, fontWeight:500, color:'rgba(255,255,255,0.52)' }}>
            {NAV.find(n => n.id===tab)?.label}
          </span>
          {categoryFilter && tab==='explorer' && (
            <>
              <span style={{ fontSize:11, color:'rgba(255,255,255,0.20)' }}>/</span>
              <span style={{
                fontSize:11, fontWeight:500, padding:'2px 8px', borderRadius:5,
                background:'rgba(230,0,33,0.14)', color:'#FF8095', border:'1px solid rgba(230,0,33,0.28)',
              }}>
                {categoryFilter}
              </span>
            </>
          )}
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
          {analytics && tab!=='upload' && (
            <div style={{
              fontSize:11, fontFamily:'JetBrains Mono, monospace',
              color:'rgba(255,255,255,0.36)', padding:'3px 9px', borderRadius:6,
              border:'1px solid rgba(255,255,255,0.09)', background:'rgba(255,255,255,0.05)',
            }}>
              {analytics.total?.toLocaleString()} rows
            </div>
          )}
          <button
            style={{
              display:'inline-flex', alignItems:'center', padding:'5px 7px',
              background:'transparent', border:'none', cursor:'pointer',
              color:'rgba(255,255,255,0.36)', borderRadius:7,
              transition:'color 0.12s, background 0.12s',
            }}
            onMouseEnter={e => { e.currentTarget.style.color='rgba(255,255,255,0.78)'; e.currentTarget.style.background='rgba(255,255,255,0.07)' }}
            onMouseLeave={e => { e.currentTarget.style.color='rgba(255,255,255,0.36)'; e.currentTarget.style.background='transparent' }}
          >
            <Settings size={14} />
          </button>
        </div>
      </header>

      {/* ── z: 10 ── Full-viewport scroll container ───────────── */}
      {/*
       * Fills the entire viewport (inset:0) and scrolls vertically.
       * Content inside is centered horizontally via align-items:center.
       * The video is visible through this transparent layer.
       * The sidebar and header (higher z-index) float on top.
       */}
      <div ref={scrollRef} style={{
        position:'absolute',
        top:0, right:0, bottom:0,
        left: isVideoTab ? 0 : HEADER_LEFT,
        zIndex:10,
        overflowY:'auto', overflowX:'hidden',
        display:'flex', flexDirection:'column', alignItems:'center',
      }}>
        <main style={{
          width:'100%',
          maxWidth: CONTENT_MAX[tab] ?? 1100,
          /* Top padding clears the floating header pill (24px offset + 44px height + 20px gap) */
          padding:'88px 32px 48px',
          flex:1,
        }}>
          {tab==='upload'   && (
            <>
              <UploadConfig onComplete={onComplete} />
              {/* Scroll runway — gives the scrubber ~3 viewports of depth.
                * Empty by design: the story plays out in the fixed video
                * and the floating overlays, not in the document flow. */}
              <div aria-hidden style={{ height:'280vh' }} />
            </>
          )}
          {tab==='insights' && <ExecutiveInsights analytics={analytics} onCategoryClick={onCategoryClick} />}
          {tab==='explorer' && (
            <DeepDiveExplorer
              complaints={complaints}
              categoryFilter={categoryFilter}
              onClearFilter={() => setCategoryFilter(null)}
            />
          )}
        </main>
      </div>
    </div>
  )
}
