import { useState, useMemo } from 'react'
import { Search, X, SlidersHorizontal, ChevronRight, FileText, Bot, Lightbulb, Hash, Linkedin, ExternalLink, Database } from 'lucide-react'

// A complaint originates from LinkedIn social listening when platform === 'LinkedIn';
// everything else is an internal (IBPS upload) complaint.
const isSocial = (c) => c.platform === 'LinkedIn'

const T1 = '#0D1117'
const T2 = 'rgba(13,17,23,0.62)'
const T3 = 'rgba(13,17,23,0.42)'
const T4 = 'rgba(13,17,23,0.26)'
const B1 = 'rgba(13,17,23,0.08)'

const S = {
  1:{ label:'Calm',       cls:'b1' },
  2:{ label:'Mild',       cls:'b2' },
  3:{ label:'Moderate',   cls:'b3' },
  4:{ label:'Frustrated', cls:'b4' },
  5:{ label:'Escalated',  cls:'b5' },
}

function Block({ icon: Icon, title, children }) {
  return (
    <div style={{ marginBottom:22 }}>
      <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:10 }}>
        <Icon size={11} color={T4} />
        <span style={{ fontSize:10, fontWeight:700, letterSpacing:'0.1em', textTransform:'uppercase', color:T4 }}>
          {title}
        </span>
      </div>
      {children}
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div style={{ display:'flex', gap:10, marginBottom:9, alignItems:'flex-start' }}>
      <span style={{ fontSize:12, color:T4, width:76, flexShrink:0, paddingTop:1 }}>{label}</span>
      <span style={{ fontSize:13, color:T2, flex:1 }}>{value}</span>
    </div>
  )
}

function Empty({ icon: Icon, title, sub }) {
  return (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', height:'100%', minHeight:280, gap:10 }}>
      <div style={{ width:44, height:44, borderRadius:11, background:'rgba(13,17,23,0.04)', border:`1px solid ${B1}`, display:'flex', alignItems:'center', justifyContent:'center' }}>
        <Icon size={18} color={T4} />
      </div>
      <p style={{ fontSize:14, fontWeight:500, color:T3 }}>{title}</p>
      {sub && <p style={{ fontSize:12, color:T4 }}>{sub}</p>}
    </div>
  )
}

export default function DeepDiveExplorer({ complaints, categoryFilter, onClearFilter }) {
  const [search, setSearch]         = useState('')
  const [sentFilter, setSentFilter] = useState(null)
  const [sortBy, setSortBy]         = useState('date')
  const [sourceFilter, setSourceFilter] = useState('all')
  const [selectedId, setSelectedId] = useState(null)

  const filtered = useMemo(() => {
    let d = [...complaints]
    if (sourceFilter === 'linkedin') d = d.filter(isSocial)
    else if (sourceFilter === 'internal') d = d.filter(c => !isSocial(c))
    if (categoryFilter) d = d.filter(c => c.analysis?.primary_category === categoryFilter)
    if (sentFilter) d = d.filter(c => c.analysis?.sentiment_score === sentFilter)
    if (search) {
      const q = search.toLowerCase()
      d = d.filter(c =>
        (c.description||'').toLowerCase().includes(q) ||
        String(c.complaint_id||'').toLowerCase().includes(q) ||
        (c.analysis?.sub_issue||'').toLowerCase().includes(q) ||
        (c.analysis?.primary_category||'').toLowerCase().includes(q)
      )
    }
    return d.sort((a, b) =>
      sortBy === 'sentiment'
        ? (b.analysis?.sentiment_score||0) - (a.analysis?.sentiment_score||0)
        : (b.raised_date||'').localeCompare(a.raised_date||'')
    )
  }, [complaints, categoryFilter, sentFilter, search, sortBy, sourceFilter])

  const selected = useMemo(
    () => selectedId ? complaints.find(c => c.complaint_id === selectedId) ?? null : null,
    [selectedId, complaints]
  )

  if (!complaints.length) return <Empty icon={FileText} title="No complaints loaded" sub="Upload a file to start exploring" />

  return (
    <div style={{ display:'flex', gap:12, height:'calc(100vh - 108px)' }}>

      {/* ── Table panel ─────────────────────────────────────── */}
      <div style={{ flex:1, minWidth:0, display:'flex', flexDirection:'column' }}>

        {/* Toolbar */}
        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:11, flexWrap:'wrap' }}>
          <div style={{ position:'relative', flex:'1 1 200px', minWidth:160 }}>
            <Search size={13} color={T4} style={{ position:'absolute', left:10, top:'50%', transform:'translateY(-50%)', pointerEvents:'none' }} />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search ID, category, issue…"
              className="field" style={{ paddingLeft:32 }} />
          </div>

          {categoryFilter && (
            <button onClick={onClearFilter} style={{
              display:'inline-flex', alignItems:'center', gap:5,
              fontSize:12, fontWeight:500, padding:'7px 11px', borderRadius:9,
              background:'rgba(230,0,33,0.08)', border:'1px solid rgba(230,0,33,0.18)',
              color:'#be0020', cursor:'pointer', flexShrink:0,
            }}>
              <SlidersHorizontal size={11} />
              {categoryFilter}
              <X size={11} />
            </button>
          )}

          <select value={sentFilter||''} onChange={e => setSentFilter(e.target.value ? +e.target.value : null)}
            className="field" style={{ width:'auto', flexShrink:0 }}>
            <option value="">All sentiments</option>
            {[5,4,3,2,1].map(s => <option key={s} value={s}>{S[s].label} ({s})</option>)}
          </select>

          <select value={sourceFilter} onChange={e => setSourceFilter(e.target.value)}
            className="field" style={{ width:'auto', flexShrink:0 }}>
            <option value="all">All Sources</option>
            <option value="internal">Internal DB</option>
            <option value="linkedin">LinkedIn</option>
          </select>

          <select value={sortBy} onChange={e => setSortBy(e.target.value)}
            className="field" style={{ width:'auto', flexShrink:0 }}>
            <option value="date">By date</option>
            <option value="sentiment">By severity</option>
          </select>

          <span style={{ marginLeft:'auto', fontSize:11, fontFamily:'JetBrains Mono,monospace', color:T4, flexShrink:0 }}>
            {filtered.length} rows
          </span>
        </div>

        {/* Table */}
        <div style={{
          flex:1, overflow:'auto', borderRadius:14,
          border:`1px solid ${B1}`,
          background:'#FFFFFF',
          boxShadow:'0 1px 4px rgba(13,17,23,0.06), 0 4px 16px rgba(13,17,23,0.03)',
        }}>
          <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
            <thead>
              <tr style={{ background:'#F5F7FB', position:'sticky', top:0, zIndex:5 }}>
                {['ID','Date','Source','Category','Sub-Issue','Sentiment','Channel',''].map((h, i) => (
                  <th key={i} style={{
                    padding:'10px 16px',
                    textAlign: (h==='Sentiment'||h==='Source')?'center':h===''?'right':'left',
                    fontSize:10, fontWeight:700, letterSpacing:'0.08em', textTransform:'uppercase',
                    color:T4, borderBottom:`1px solid ${B1}`, whiteSpace:'nowrap',
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((c, i) => {
                const sc  = c.analysis?.sentiment_score || 3
                const sel = selectedId === c.complaint_id
                return (
                  <tr key={c.complaint_id||i}
                    onClick={() => setSelectedId(sel ? null : c.complaint_id)}
                    style={{
                      borderBottom:`1px solid ${B1}`,
                      background: sel ? 'rgba(230,0,33,0.04)' : 'transparent',
                      cursor:'pointer',
                      transition:'background 0.1s',
                      boxShadow: sel ? 'inset 3px 0 0 #E60021' : 'none',
                    }}
                    onMouseEnter={e => { if (!sel) e.currentTarget.style.background='rgba(13,17,23,0.025)' }}
                    onMouseLeave={e => { if (!sel) e.currentTarget.style.background='transparent' }}
                  >
                    <td style={{ padding:'11px 16px', fontFamily:'JetBrains Mono,monospace', fontSize:11, color:T4, whiteSpace:'nowrap' }}>{c.complaint_id}</td>
                    <td style={{ padding:'11px 16px', fontSize:12, color:T4, whiteSpace:'nowrap', fontVariantNumeric:'tabular-nums' }}>{(c.raised_date||'').slice(0,10)}</td>
                    <td style={{ padding:'11px 16px', textAlign:'center' }}>
                      {isSocial(c)
                        ? <Linkedin size={14} color="#0A66C2" style={{ verticalAlign:'middle' }} aria-label="LinkedIn" />
                        : <Database size={13} color={T4} style={{ verticalAlign:'middle' }} aria-label="Internal DB" />}
                    </td>
                    <td style={{ padding:'11px 16px' }}>
                      <span style={{ fontSize:13, fontWeight:500, color:T1 }}>{c.analysis?.primary_category}</span>
                    </td>
                    <td style={{ padding:'11px 16px', maxWidth:180 }}>
                      <span style={{ fontSize:12, color:T3, display:'block', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{c.analysis?.sub_issue}</span>
                    </td>
                    <td style={{ padding:'11px 16px', textAlign:'center' }}>
                      <span className={`badge ${S[sc].cls}`}>{S[sc].label}</span>
                    </td>
                    <td style={{ padding:'11px 16px', fontSize:12, color:T4 }}>{c.channel}</td>
                    <td style={{ padding:'11px 16px', textAlign:'right' }}>
                      {isSocial(c) && c.url
                        ? <a href={c.url} target="_blank" rel="noopener noreferrer"
                             onClick={e => e.stopPropagation()}
                             title="Open on LinkedIn to reply"
                             style={{ color:'#0A66C2', display:'inline-flex' }}>
                            <ExternalLink size={13} />
                          </a>
                        : <ChevronRight size={13} color={sel ? '#E60021' : T4} />}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {filtered.length === 0 && <Empty icon={Search} title="No matches" sub="Adjust your search or filters" />}
        </div>
      </div>

      {/* ── Detail drawer ────────────────────────────────────── */}
      {selected && (
        <div className="slide-in" style={{
          width:360, flexShrink:0, overflow:'auto',
          background:'#FFFFFF', borderRadius:16,
          border:`1px solid ${B1}`,
          borderTop:'2px solid #E60021',
          padding:22,
          boxShadow:'0 1px 4px rgba(13,17,23,0.06), 0 8px 32px rgba(13,17,23,0.08)',
        }}>
          {/* Header */}
          <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:20 }}>
            <div>
              <div style={{ fontSize:10, fontWeight:700, letterSpacing:'0.1em', textTransform:'uppercase', color:T4, marginBottom:5 }}>
                Complaint Detail
              </div>
              <h3 style={{ fontSize:16, fontWeight:700, color:T1, letterSpacing:'-0.02em', lineHeight:1 }}>
                {selected.complaint_id}
              </h3>
              <p style={{ fontSize:12, color:T4, marginTop:4 }}>
                {(selected.raised_date||'').slice(0,10)} · {selected.channel}
              </p>
              {isSocial(selected) && (
                <a href={selected.url} target="_blank" rel="noopener noreferrer"
                   style={{ display:'inline-flex', alignItems:'center', gap:5, marginTop:7,
                            fontSize:12, fontWeight:600, color:'#0A66C2', textDecoration:'none' }}>
                  <Linkedin size={13} /> View on LinkedIn to reply <ExternalLink size={11} />
                </a>
              )}
            </div>
            <button className="btn-ghost" onClick={() => setSelectedId(null)} style={{ padding:'5px 7px', flexShrink:0 }}>
              <X size={14} />
            </button>
          </div>

          <div className="hr" style={{ marginBottom:20 }} />

          <Block icon={FileText} title="Original Description">
            <div style={{
              background:'rgba(13,17,23,0.03)', border:`1px solid ${B1}`,
              borderRadius:10, padding:13,
              fontSize:13, color:T2, lineHeight:1.65,
            }}>
              {selected.description || 'No description available'}
            </div>
          </Block>

          <Block icon={Bot} title="AI Analysis">
            <Row label="Category" value={selected.analysis?.primary_category} />
            <Row label="Sub-Issue" value={selected.analysis?.sub_issue} />
            <Row label="Sentiment" value={
              <span className={`badge ${S[selected.analysis?.sentiment_score||3].cls}`}>
                {selected.analysis?.sentiment_score} — {S[selected.analysis?.sentiment_score||3].label}
              </span>
            } />
          </Block>

          {selected.analysis?.extracted_entities && Object.values(selected.analysis.extracted_entities).some(Boolean) && (
            <Block icon={Hash} title="Extracted Entities">
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:7 }}>
                {Object.entries(selected.analysis.extracted_entities)
                  .filter(([,v]) => v)
                  .map(([k,v]) => (
                    <div key={k} style={{ background:'rgba(13,17,23,0.03)', border:`1px solid ${B1}`, borderRadius:8, padding:'8px 10px' }}>
                      <div style={{ fontSize:9.5, textTransform:'uppercase', letterSpacing:'0.07em', color:T4, marginBottom:3 }}>
                        {k.replace(/_/g,' ')}
                      </div>
                      <div style={{ fontSize:12, fontFamily:'JetBrains Mono,monospace', color:'#0284c7' }}>{v}</div>
                    </div>
                  ))
                }
              </div>
            </Block>
          )}

          <Block icon={Lightbulb} title="Recommended Action">
            <div style={{
              background:'rgba(230,0,33,0.04)', border:'1px solid rgba(230,0,33,0.12)',
              borderRadius:10, padding:13,
              fontSize:13, color:T2, lineHeight:1.65,
            }}>
              {selected.analysis?.actionable_resolution || 'Route to relevant department for manual review.'}
            </div>
          </Block>
        </div>
      )}
    </div>
  )
}
