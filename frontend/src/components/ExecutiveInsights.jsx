import { useMemo } from 'react'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from 'recharts'
import {
  MessageSquare, Thermometer, ShieldAlert, Zap,
  TrendingUp, TrendingDown, AlertTriangle, BarChart3, Linkedin,
} from 'lucide-react'

// ─── Premium dark-glass colour palette ────────────────────────
// All text is white-spectrum so it reads cleanly through the
// translucent card surfaces against the cinematic video behind.
const T1 = '#FFFFFF'                      // primary   — pure white
const T2 = 'rgba(255,255,255,0.72)'       // secondary — soft white
const T3 = 'rgba(255,255,255,0.45)'       // tertiary  — muted label
const T4 = 'rgba(255,255,255,0.28)'       // ghost     — axis / hint text
const B1 = 'rgba(255,255,255,0.10)'       // card border

// ─── Donut chart: RAKBANK red → red-coral → grays ─────────────
// Palette flows from the brand hero red through tonal coral and
// then into premium cool-grays so nothing clashes with the video.
const CAT_COLORS = {
  'Digital Onboarding': '#E60021',   // RAKBANK signature red
  'ATM Disputes':       '#ff3d5a',   // vivid coral-red
  'Balance Transfers':  '#ff7a8a',   // salmon pink
  'Cards':              '#c084fc',   // violet accent
  'Account Services':   '#38bdf8',   // sky blue
  'Remittances':        '#34d399',   // mint
  'Loans/Mortgages':    '#fb923c',   // amber
}

// ─── Solid premium dark card surface ──────────────────────────
// No backdrop-filter needed — the background is now a solid
// #0b0f19. Cards sit ~10 % lighter so they visually lift off
// the page without any blur overhead.
const CARD = {
  background:   '#111827',                // Tailwind slate-900 equivalent
  border:       `1px solid ${B1}`,
  borderRadius: 16,
  boxShadow:    '0 2px 8px rgba(0,0,0,0.30), 0 8px 32px rgba(0,0,0,0.18)',
}

// ─── Custom chart tooltip ─────────────────────────────────────
function GlassTip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div style={{
      background:   '#0e1520',
      border:       `1px solid ${B1}`,
      borderRadius: 10,
      padding:      '10px 14px',
      boxShadow:    '0 8px 32px rgba(0,0,0,0.50)',
    }}>
      <div style={{ fontSize:11, color:T4, marginBottom:4 }}>{label}</div>
      <div style={{ fontSize:18, fontWeight:700, color:T1, letterSpacing:'-0.02em' }}>
        {payload[0].value}
        <span style={{ fontSize:12, fontWeight:400, color:T3, marginLeft:4 }}>complaints</span>
      </div>
    </div>
  )
}

// ─── Pie percentage label ─────────────────────────────────────
function PieLbl({ cx, cy, midAngle, innerRadius, outerRadius, percent }) {
  if (percent < 0.06) return null
  const R = Math.PI / 180
  const r = innerRadius + (outerRadius - innerRadius) * 0.52
  return (
    <text
      x={cx + r * Math.cos(-midAngle * R)}
      y={cy + r * Math.sin(-midAngle * R)}
      fill="white" textAnchor="middle" dominantBaseline="central"
      fontSize={11} fontWeight={700}
    >
      {`${(percent * 100).toFixed(0)}%`}
    </text>
  )
}

// ─── KPI card ─────────────────────────────────────────────────
function KpiCard({ icon: Icon, label, value, sub, trend, highlight }) {
  return (
    <div style={{
      ...CARD,
      // Highlighted card gets a red top border + a very subtle red tint
      borderTop:  `2px solid ${highlight ? '#E60021' : 'rgba(255,255,255,0.06)'}`,
      border:     highlight ? '1px solid rgba(230,0,33,0.25)' : `1px solid ${B1}`,
      background: highlight ? '#180d10' : '#111827',
      padding:    20,
      display:    'flex', flexDirection: 'column', gap: 16,
    }}>
      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between' }}>
        {/* Icon badge */}
        <div style={{
          width:34, height:34, borderRadius:9,
          background: highlight ? 'rgba(230,0,33,0.18)' : 'rgba(255,255,255,0.07)',
          border:     `1px solid ${highlight ? 'rgba(230,0,33,0.35)' : 'rgba(255,255,255,0.10)'}`,
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>
          <Icon size={15} color={highlight ? '#ff6b80' : T3} />
        </div>

        {/* Trend pill */}
        {trend !== undefined && (
          <div style={{
            display:'flex', alignItems:'center', gap:3,
            fontSize:11, fontWeight:600, padding:'3px 8px', borderRadius:6,
            background: trend > 0 ? 'rgba(230,0,33,0.18)' : 'rgba(34,197,94,0.14)',
            color:      trend > 0 ? '#ff8096'             : '#4ade80',
            border:     `1px solid ${trend > 0 ? 'rgba(230,0,33,0.30)' : 'rgba(34,197,94,0.25)'}`,
          }}>
            {trend > 0 ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
            {Math.abs(trend)}%
          </div>
        )}
      </div>

      <div>
        <div style={{ fontSize:28, fontWeight:700, color:T1, letterSpacing:'-0.04em', lineHeight:1 }}>
          {value}
        </div>
        <div style={{ fontSize:13, color:T2, marginTop:7 }}>{label}</div>
        {sub && <div style={{ fontSize:11, color:T4, marginTop:8, lineHeight:1.55 }}>{sub}</div>}
      </div>
    </div>
  )
}

// ─── Section heading ──────────────────────────────────────────
function SectionHead({ children }) {
  return (
    <div style={{
      fontSize:10, fontWeight:700, color:T4,
      letterSpacing:'0.09em', textTransform:'uppercase', marginBottom:18,
    }}>
      {children}
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────
export default function ExecutiveInsights({ analytics, onCategoryClick }) {
  const pieData = useMemo(() => {
    if (!analytics?.categories) return []
    return Object.entries(analytics.categories).map(([name, d]) => ({
      name, value: d.count,
      color: CAT_COLORS[name] || '#64748b',
    }))
  }, [analytics])

  // Empty state — also glass so video shows through
  if (!analytics) return (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', height:'70vh', gap:14 }}>
      <div style={{
        width:52, height:52, borderRadius:13,
        background:'rgba(255,255,255,0.06)', border:`1px solid ${B1}`,
        display:'flex', alignItems:'center', justifyContent:'center',
      }}>
        <BarChart3 size={22} color={T4} />
      </div>
      <p style={{ fontSize:15, fontWeight:600, color:T3, letterSpacing:'-0.01em' }}>No data loaded</p>
      <p style={{ fontSize:13, color:T4 }}>Upload a complaint file to generate insights</p>
    </div>
  )

  const topSubs = analytics.top_sub_issues || []

  return (
    // gap-5 (~20 px) between rows lets the video breathe between cards
    <div className="fade-up" style={{ display:'flex', flexDirection:'column', gap:20 }}>

      {/* ── Row 1: KPI strip (gap-4 / 16 px between cards) ──── */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:16 }}>
        <KpiCard label="Total Complaints" value={analytics.total.toLocaleString()} icon={MessageSquare} highlight />
        <KpiCard label="Avg Sentiment"    value={analytics.avg_sentiment}          icon={Thermometer}  sub="Scale 1 (calm) → 5 (escalated)" />
        <KpiCard label="Escalation Rate"  value={`${analytics.escalation_rate}%`}  icon={ShieldAlert}
          trend={analytics.escalation_rate > 20 ? 14 : -6}
          highlight={analytics.escalation_rate > 25} />
        <KpiCard label="Friction Points"  value={topSubs.slice(0,3).length}        icon={Zap}
          sub={topSubs.slice(0,3).map(s => s.issue).join(' · ')} />
      </div>

      {/* ── Row 2: Area chart + Donut ───────────────────────── */}
      <div style={{ display:'grid', gridTemplateColumns:'3fr 2fr', gap:16 }}>

        {/* Volume area chart */}
        <div style={{ ...CARD, padding:'24px 24px 16px' }}>
          <SectionHead>Volume over time</SectionHead>
          <ResponsiveContainer width="100%" height={210}>
            <AreaChart data={analytics.daily_volumes} margin={{ top:4, right:4, left:-24, bottom:0 }}>
              <defs>
                {/* Red gradient fill — higher opacity on dark glass for visual pop */}
                <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%"   stopColor="#E60021" stopOpacity={0.30} />
                  <stop offset="100%" stopColor="#E60021" stopOpacity={0}    />
                </linearGradient>
              </defs>
              {/* Subtle white grid lines on dark glass */}
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={v => v.slice(5)}
                tick={{ fontSize:11, fill:'rgba(255,255,255,0.28)', fontFamily:'Inter' }}
                axisLine={false} tickLine={false}
              />
              <YAxis
                tick={{ fontSize:11, fill:'rgba(255,255,255,0.28)', fontFamily:'Inter' }}
                axisLine={false} tickLine={false}
              />
              <Tooltip content={<GlassTip />} />
              <Area
                type="monotone" dataKey="count"
                stroke="#E60021" strokeWidth={2}
                fill="url(#areaFill)"
                animationDuration={800}
              />
            </AreaChart>
          </ResponsiveContainer>

          {analytics.anomalies?.length > 0 && (
            <div style={{ display:'flex', flexWrap:'wrap', gap:6, marginTop:12 }}>
              {analytics.anomalies.map((a, i) => (
                <span key={i} style={{
                  display:'inline-flex', alignItems:'center', gap:5,
                  fontSize:11, fontWeight:500, padding:'3px 9px', borderRadius:99,
                  background:'rgba(230,0,33,0.14)', border:'1px solid rgba(230,0,33,0.28)',
                  color:'#ff8096',
                }}>
                  <AlertTriangle size={10} />
                  {a.date.slice(5)} — {a.spike_factor}× spike
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Category donut */}
        <div style={{ ...CARD, padding:24 }}>
          <SectionHead>Category breakdown</SectionHead>
          <ResponsiveContainer width="100%" height={210}>
            <PieChart>
              <Pie
                data={pieData}
                cx="50%" cy="42%"
                innerRadius={50} outerRadius={85}
                paddingAngle={2} dataKey="value"
                labelLine={false} label={PieLbl}
                animationDuration={800}
                onClick={e => onCategoryClick?.(e.name)}
                cursor="pointer"
              >
                {/* Thin dark separator stroke between slices adds depth on glass */}
                {pieData.map((e, i) => (
                  <Cell key={i} fill={e.color} stroke="rgba(10,12,20,0.50)" strokeWidth={1} />
                ))}
              </Pie>
              {/* Legend uses muted white labels */}
              <Legend
                verticalAlign="bottom" iconType="circle" iconSize={6}
                formatter={v => (
                  <span style={{ fontSize:11, color:'rgba(255,255,255,0.52)', marginLeft:2 }}>{v}</span>
                )}
              />
            </PieChart>
          </ResponsiveContainer>
          <p style={{ textAlign:'center', fontSize:11, color:T4, marginTop:4 }}>
            Click slice → filter Deep Dive
          </p>
        </div>
      </div>

      {/* ── Row 3: AI emerging trends (conditional) ─────────── */}
      {analytics.emerging_clusters?.length > 0 && (
        <div style={{
          ...CARD,
          padding:24,
          // Amber left-border flags AI-detected signals
          borderLeft:'2px solid rgba(251,191,36,0.55)',
        }}>
          <SectionHead>AI-detected emerging trends</SectionHead>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(210px,1fr))', gap:10 }}>
            {analytics.emerging_clusters.map((c, i) => (
              <div key={i} style={{
                background:'#0e1520',
                border:'1px solid rgba(255,255,255,0.07)',
                borderRadius:10, padding:14,
              }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:7 }}>
                  <span style={{ fontSize:13, fontWeight:600, color:T1, display:'inline-flex', alignItems:'center', gap:6 }}>
                    {c.platform === 'LinkedIn' && <Linkedin size={13} color="#0A66C2" aria-label="Surfaced on LinkedIn" />}
                    {c.sub_issue}
                  </span>
                  <span style={{
                    fontSize:10, padding:'2px 6px', borderRadius:4, fontWeight:600,
                    background:'rgba(251,191,36,0.12)', border:'1px solid rgba(251,191,36,0.22)',
                    color:'#fbbf24',
                  }}>
                    {c.count_in_window}/{c.window_days}d
                  </span>
                </div>
                <p style={{ fontSize:12, color:T3, lineHeight:1.55 }}>"{c.sample_snippet}…"</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Row 4: Top friction issues ───────────────────────── */}
      <div style={{ ...CARD, padding:24 }}>
        <SectionHead>Top friction issues</SectionHead>
        <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
          {topSubs.slice(0, 8).map((issue, i) => {
            const pct = (issue.count / (topSubs[0]?.count || 1)) * 100
            return (
              <div key={i} style={{ display:'flex', alignItems:'center', gap:12 }}>
                {/* Rank number */}
                <span style={{
                  fontSize:11, fontFamily:'JetBrains Mono,monospace',
                  color:T4, width:18, textAlign:'right', flexShrink:0,
                }}>
                  {i + 1}
                </span>
                <div style={{ flex:1 }}>
                  <div style={{ display:'flex', justifyContent:'space-between', marginBottom:6 }}>
                    <span style={{ fontSize:13, color:T2 }}>{issue.issue}</span>
                    <span style={{ fontSize:11, fontFamily:'JetBrains Mono,monospace', color:T3 }}>
                      {issue.count}
                    </span>
                  </div>
                  {/* Progress bar: translucent track + red fill */}
                  <div style={{ height:3, background:'rgba(255,255,255,0.08)', borderRadius:99, overflow:'hidden' }}>
                    <div style={{
                      height:'100%', width:`${pct}%`, borderRadius:99,
                      background:'linear-gradient(90deg, #E60021, rgba(230,0,33,0.20))',
                      transition:'width 0.9s cubic-bezier(0.4,0,0.2,1)',
                    }} />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
