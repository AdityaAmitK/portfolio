import { useId, useState } from 'react'
import { fail, formatter, num, optionalText, parseFormat, record, text, type Format } from './article-chart-values'

const prices = ['open', 'high', 'low', 'close'] as const
const fields = [...prices, 'volume'] as const
type Candle = Record<typeof fields[number], number>
type Range = { min: number; max: number; step: number }
type Row = Candle & { label: string; role?: 'prior' | 'pattern'; tag?: string }
type Shared = { title: string; caption?: string; summary?: string; format: Format }
type Lab = Shared & {
  type: 'ohlcv'
  priceRange: Range
  volume: Range & { average: number; unit?: string }
  initial: Candle
  presets: (Candle & { label: string; note?: string })[]
}
type Pattern = {
  id: string
  name: string
  group: 'single' | 'multiple'
  bias: 'bullish' | 'bearish' | 'indecision'
  priorTrend: 'up' | 'down' | 'none'
  candles: Row[]
  stopLoss?: { price: number; label: string }
  entryNote: string
  psychology: string
  check?: { prompt: string; options: string[]; answerIndex: number; explanation: string }
}
type Explorer = Shared & { type: 'candlestick-patterns'; patterns: Pattern[] }
export type CandleSpec = Lab | Explorer

function list(value: unknown, path: string, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(`${path} needs ${min} to ${max} items`)
  return value
}

function choice<const T extends string>(value: unknown, path: string, choices: T[]): T {
  return choices.find(item => item === value) ?? fail(`${path} must be one of ${choices.join(', ')}`)
}

function range(raw: Record<string, unknown>, path: string): Range {
  const min = num(raw.min, path + '.min', 0)
  const max = num(raw.max, path + '.max', min)
  const step = raw.step === undefined ? 1 : num(raw.step, path + '.step', 1e-6)
  const steps = (max - min) / step
  if (steps < .999999 || steps > 10000.000001 || Math.abs(steps - Math.round(steps)) > 1e-6) fail(`${path} needs 1 to 10000 whole steps`)
  return { min, max, step }
}

function point(value: unknown, path: string, bounds?: Range) {
  const n = num(value, path, bounds?.min ?? 0, bounds?.max)
  if (bounds) {
    const ticks = (n - bounds.min) / bounds.step
    if (Math.abs(ticks - Math.round(ticks)) > 1e-6) fail(`${path} must match the slider step`)
  }
  return n
}

function ohlc(raw: Record<string, unknown>, path: string, bounds?: Range) {
  const [open, high, low, close] = prices.map(k => point(raw[k], path + '.' + k, bounds))
  if (low > Math.min(open, close) || high < Math.max(open, close)) fail(`${path} must contain both open and close between low and high`)
  return { open, high, low, close }
}

function parsePattern(value: unknown, index: number): Pattern {
  const path = `patterns[${index}]`
  const p = record(value, path, ['id', 'name', 'group', 'bias', 'priorTrend', 'candles', 'stopLoss', 'entryNote', 'psychology', 'check'])
  const candles = list(p.candles, path + '.candles', 2, 8).map((value, i) => {
    const key = `${path}.candles[${i}]`
    const row = record(value, key, [...fields, 'label', 'role', 'tag'])
    return {
      ...ohlc(row, key), label: text(row.label, key + '.label', 30), volume: num(row.volume, key + '.volume', 0),
      role: row.role === undefined ? undefined : choice(row.role, key + '.role', ['prior', 'pattern']),
      tag: optionalText(row.tag, key + '.tag', 8),
    }
  })
  let stopLoss, check
  if (p.stopLoss !== undefined) {
    const s = record(p.stopLoss, path + '.stopLoss', ['price', 'label'])
    stopLoss = { price: num(s.price, path + '.stopLoss.price', 0), label: text(s.label, path + '.stopLoss.label', 60) }
  }
  if (p.check !== undefined) {
    const c = record(p.check, path + '.check', ['prompt', 'options', 'answerIndex', 'explanation'])
    const options = list(c.options, path + '.check.options', 2, 8).map((v, i) => text(v, `${path}.check.options[${i}]`, 200))
    const answerIndex = num(c.answerIndex, path + '.check.answerIndex', 0, options.length - 1)
    if (!Number.isInteger(answerIndex)) fail(path + '.check.answerIndex must be an integer')
    check = { options, answerIndex, prompt: text(c.prompt, path + '.check.prompt', 400), explanation: text(c.explanation, path + '.check.explanation', 600) }
  }
  return {
    id: text(p.id, path + '.id', 60), name: text(p.name, path + '.name', 120),
    group: choice(p.group, path + '.group', ['single', 'multiple']),
    bias: choice(p.bias, path + '.bias', ['bullish', 'bearish', 'indecision']),
    priorTrend: choice(p.priorTrend, path + '.priorTrend', ['up', 'down', 'none']),
    entryNote: text(p.entryNote, path + '.entryNote', 600), psychology: text(p.psychology, path + '.psychology', 1000),
    candles, stopLoss, check,
  }
}

export function parseCandles(json: unknown, type: CandleSpec['type']): CandleSpec {
  const keys = type === 'ohlcv' ? ['priceRange', 'volume', 'initial', 'presets'] : ['patterns']
  const raw = record(json, 'spec', ['type', 'title', 'caption', 'summary', 'format', ...keys])
  const shared = {
    title: text(raw.title, 'title', 120), caption: optionalText(raw.caption, 'caption', 400),
    summary: optionalText(raw.summary, 'summary', 600), format: parseFormat(raw.format, '₹'),
  }
  if (type === 'candlestick-patterns') {
    const patterns = list(raw.patterns, 'patterns', 1, 14).map(parsePattern)
    if (new Set(patterns.map(p => p.id)).size !== patterns.length) fail('pattern ids must be unique')
    return { ...shared, type, patterns }
  }
  const bounds = ['min', 'max', 'step']
  const priceRange = range(record(raw.priceRange, 'priceRange', bounds), 'priceRange')
  const v = record(raw.volume, 'volume', [...bounds, 'value', 'average', 'unit'])
  const volume = { ...range(v, 'volume'), average: num(v.average, 'volume.average', 1e-6), unit: optionalText(v.unit, 'volume.unit', 30) }
  const initial = { ...ohlc(record(raw.initial, 'initial', [...prices]), 'initial', priceRange), volume: point(v.value, 'volume.value', volume) }
  const presets = raw.presets === undefined ? [] : list(raw.presets, 'presets', 0, 8).map((value, i) => {
    const path = `presets[${i}]`
    const p = record(value, path, [...fields, 'label', 'note'])
    return {
      ...ohlc(p, path, priceRange), label: text(p.label, path + '.label', 60), note: optionalText(p.note, path + '.note', 400),
      volume: p.volume === undefined ? initial.volume : point(p.volume, path + '.volume', volume),
    }
  })
  return { ...shared, type, priceRange, volume, initial, presets }
}

function direction(c: Candle) {
  return c.close > c.open ? 'Bullish' : c.close < c.open ? 'Bearish' : 'Flat'
}

function reading(c: Candle, body: number, upper: number, lower: number) {
  const side = direction(c)
  if (!body) return ['Doji', c.high === c.low ? 'Every trade took place at the same price.' : 'The price returned to the open. Neither side held a gain at the close.']
  if (upper <= body * .05 && lower <= body * .05) return [side + ' Marubozu', side === 'Bullish'
    ? 'Buyers carried the price from near the low to near the high. Sellers managed little pushback.'
    : 'Sellers pushed the price from near the high to near the low. Buyers recovered little by the close.']
  if (lower >= 2 * body && upper <= body * .25) return ['Paper Umbrella (Hammer / Hanging Man)', 'Buyers recovered most of the fall. After a decline this shape is a hammer, and after a rise it’s a hanging man.']
  if (upper >= 2 * body && lower <= body * .25) return ['Shooting Star', 'Sellers erased most of the rally. This shape needs a preceding rise to qualify as a shooting star.']
  if (Math.min(upper, lower) >= body && Math.max(upper, lower) <= 2 * Math.min(upper, lower)) return ['Spinning Top', 'Both sides moved the price away from the open. Neither kept much of that move.']
  return [`Standard ${side} Candle`, side === 'Bullish' ? 'Buyers held the close above the open.' : 'Sellers held the close below the open.']
}

function confirmation(c: Candle, average: number) {
  if (c.close === c.open) return 'There’s no directional move for volume to confirm.'
  if (c.volume === average) return 'Volume matched the average, giving no extra confirmation.'
  if (c.close > c.open) return c.volume > average ? 'Above-average volume supports a strong bullish move.' : 'Below-average volume suggests weak buying. Treat the rise with caution.'
  return c.volume > average ? 'Above-average volume supports a strong bearish move.' : 'Below-average volume suggests weak selling. Treat the fall with caution.'
}

function ratio(n: number) {
  return n > 0 && n < .05 ? '<0.1×' : n.toFixed(1) + '×'
}

function Plot({ rows, spec, stop }: { rows: Row[]; spec: CandleSpec; stop?: Pattern['stopLoss'] }) {
  const lab = spec.type === 'ohlcv' ? spec : undefined
  const min = lab?.priceRange.min ?? Math.min(...rows.map(r => r.low), stop?.price ?? Infinity)
  const max = lab?.priceRange.max ?? Math.max(...rows.map(r => r.high), stop?.price ?? -Infinity)
  const y = (v: number) => max === min ? 133 : 240 - (v - min) / (max - min) * 214
  const ceiling = lab ? Math.max(lab.volume.max, lab.volume.average) : Math.max(1, ...rows.map(r => r.volume))
  const volumeY = (v: number) => 335 - v / ceiling * 54
  const tick = new Intl.NumberFormat(spec.format.locale, { notation: 'compact', maximumFractionDigits: 2 })
  const band = 290 / rows.length
  const width = lab ? 50 : Math.min(38, band * .55)
  const c = rows[0]
  const top = Math.max(c.open, c.close)
  const bottom = Math.min(c.open, c.close)
  // Ordered leaders fan out to fixed slots, even when all seven anchors coincide.
  const labels = ['High', 'Upper shadow', c.close > c.open ? 'Close' : 'Open', 'Real body', c.close > c.open ? 'Open' : 'Close', 'Lower shadow', 'Low']
  const anchors = [c.high, (c.high + top) / 2, top, (top + bottom) / 2, bottom, (bottom + c.low) / 2, c.low]
  return <svg className="candle-plot" viewBox="0 0 360 362" role="img" aria-label={`${spec.title}. Price above volume. ${rows.map(r => r.label + ' ' + direction(r)).join(', ')}. Values in the table below.`}>
    {(max === min ? [min] : [0, 1, 2, 3, 4].map(i => min + (max - min) * i / 4)).map((value, i) => {
      const label = tick.format(value)
      return <g key={i}>
        <path className="candle-grid" d={`M61 ${y(value)}H${lab ? 198 : 352}`} />
        <text textAnchor="end" x="55" y={y(value) + 4}>{label.length > 7 ? value.toExponential(1) : label}</text>
      </g>
    })}
    <path className="candle-grid" d="M4 257H356M61 335H352" />
    <text x="4" y="274">Volume</text>
    {rows.map((row, i) => {
      const x = lab ? 131 : 61 + band * (i + .5)
      const a = y(row.open), b = y(row.close)
      const label = row.label.length * 8 > band ? String(i + 1) : row.label
      const tag = row.tag || ''
      return <g key={i} className={`candle-mark ${direction(row)} ${row.role === 'prior' ? 'prior' : ''}`}>
        <title>{row.label} {row.tag} · {direction(row)}</title>
        <path d={`M${x} ${y(row.high)}V${y(row.low)}`} />
        {a === b ? <path d={`M${x - width / 2} ${a}h${width}`} /> :
          <rect x={x - width / 2} y={Math.min(a,b)} width={width} height={Math.abs(a - b)} />}
        <rect className="candle-volume" x={x - width / 2} y={volumeY(row.volume)} width={width} height={335 - volumeY(row.volume)} />
        {tag && <text x={x} y="15" textAnchor="middle" textLength={tag.length * 8 > band ? band - 3 : undefined} lengthAdjust="spacingAndGlyphs">{tag}</text>}
        {!lab && <text x={x} y="354" textAnchor="middle">{label}</text>}
      </g>
    })}
    {lab && <>
      {labels.map((label, i) => {
        const start = i >= 2 && i <= 4 ? 157 : 133
        const end = 25 + i * 36
        return <g key={label}>
          <path className="candle-leader" d={`M${start} ${y(anchors[i])}H170L211 ${end}H222`} />
          <text x="229" y={end + 4}>{label}</text>
        </g>
      })}
      <path className="candle-reference" d={`M61 ${volumeY(lab.volume.average)}H221`} />
      <text x="229" y={volumeY(lab.volume.average) + 4}>Avg volume</text>
      <text x="352" y="274" textAnchor="end">{ratio(c.volume / lab.volume.average)} avg</text>
    </>}
    {stop && <g className="candle-stop">
      <path className="candle-reference" d={`M61 ${y(stop.price)}H352`} />
      <text x="350" y={y(stop.price) + (y(stop.price) < 100 ? 15 : -6)} textAnchor="end">{stop.label.length <= 18 ? stop.label : "Stop"} {tick.format(stop.price)}</text>
    </g>}
  </svg>
}

function Table({ spec, rows }: { spec: CandleSpec; rows: Row[] }) {
  const price = formatter(spec.format)
  return <details className="article-chart__data">
    <summary>Show OHLCV data table</summary>
    <div className="article-chart__table"><table>
      <thead><tr><th scope="col">Candle</th>{fields.map(k => <th key={k} scope="col">{k}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>
        <th scope="row">{rows.length > 1 && `${i + 1}. `}{r.label} {r.tag}</th>
        {prices.map(k => <td key={k}>{price(r[k])}</td>)}
        <td>{r.volume.toLocaleString(spec.format.locale, { maximumFractionDigits: 6 })} {spec.type === 'ohlcv' && spec.volume.unit}</td>
      </tr>)}</tbody>
    </table></div>
  </details>
}

function CandleLab({ spec }: { spec: Lab }) {
  const id = useId()
  const [c, setCandle] = useState(spec.initial)
  const [preset, select] = useState(-1)
  const price = formatter(spec.format)
  const body = Math.abs(c.open - c.close)
  const upper = c.high - Math.max(c.open, c.close)
  const lower = Math.min(c.open, c.close) - c.low
  const [name, story] = reading(c, body, upper, lower)
  const rows = [{ ...c, label: direction(c) }]
  const metrics = [['Real body', price(body)], ['Upper shadow', price(upper)], ['Lower shadow', price(lower)], ['Total range', price(c.high - c.low)], ['Shadows / body', body ? ratio((upper + lower) / body) : 'Undefined']]

  function change(key: keyof Candle, value: number) {
    select(-1)
    setCandle(current => {
      const next = { ...current, [key]: value }
      next.high = Math.max(next.high, next.open, next.close)
      next.low = Math.min(next.low, next.open, next.close)
      return next
    })
  }

  return <>
    <div className="candle-options">
      {spec.presets.map((p, i) => <button type="button" key={i} aria-pressed={preset === i} onClick={() => { select(i); setCandle(p) }}>{p.label}</button>)}
      <button type="button" className="candle-reset" onClick={() => { select(-1); setCandle(spec.initial) }}>Reset</button>
    </div>
    {spec.presets[preset]?.note && <div className="candle-note">{spec.presets[preset].note}</div>}
    <div className="candle-layout">
      <Plot spec={spec} rows={rows} />
      <div className="article-chart__controls">
        {fields.map(k => {
          const bounds = k === 'volume' ? spec.volume : spec.priceRange
          const shown = k === 'volume' ? [c.volume.toLocaleString(spec.format.locale, { maximumFractionDigits: 6 }), spec.volume.unit].join(' ').trim() : price(c[k])
          return <div key={k} className="article-chart__control">
            <label htmlFor={id + k}>{k}</label><output htmlFor={id + k}>{shown}</output>
            <input id={id + k} type="range" min={bounds.min} max={bounds.max} step={bounds.step} value={c[k]} aria-valuetext={shown} onChange={e => change(k, e.currentTarget.valueAsNumber)} />
          </div>
        })}
      </div>
    </div>
    <dl className="candle-metrics">{metrics.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    <div className="candle-reading" aria-live="polite" aria-atomic="true">
      <span className="candle-bias">{direction(c)}</span>
      <strong>{name}</strong>
      <div>{story}</div>
      <div>{confirmation(c, spec.volume.average)}</div>
    </div>
    <Table rows={rows} spec={spec} />
  </>
}

function Breakdown({ spec, pattern }: { spec: Explorer; pattern: Pattern }) {
  const [show, toggle] = useState(false)
  const [answer, respond] = useState<number>()
  const { stopLoss, check } = pattern
  return <>
    <div className="candle-layout">
      <div>
        <Plot spec={spec} rows={pattern.candles} stop={show ? stopLoss : undefined} />
        <div className="candle-note">Hollow up · Solid down · Horizontal flat</div>
        {stopLoss && <button type="button" aria-pressed={show} onClick={() => toggle(!show)}>{show ? 'Hide' : 'Show'} stop-loss level</button>}
      </div>
      <div className="candle-reading">
        <span className="candle-bias">{pattern.bias}</span>
        <strong aria-live="polite">{pattern.name}</strong>
        <div>Prior trend · {pattern.priorTrend === "none" ? "None required" : pattern.priorTrend}</div>
        <div>{pattern.psychology}</div>
        <div><b>Entry</b> {pattern.entryNote}</div>
        {stopLoss && <div><b>Stop-loss</b> {stopLoss.label} · {formatter(spec.format)(stopLoss.price)}</div>}
      </div>
    </div>
    {check && <div className="candle-check" role="group" aria-label={check.prompt}>
      <b>{check.prompt}</b>
      <div className="candle-options">{check.options.map((option, i) =>
        <button type="button" key={i} aria-pressed={answer === i} onClick={() => respond(i)}>{option}</button>)}</div>
      <div role="status">{answer !== undefined && <><b>{answer === check.answerIndex ? 'Correct.' : 'Try again.'}</b> {check.explanation}</>}</div>
    </div>}
    <Table spec={spec} rows={pattern.candles} />
  </>
}

const groups = { all: 'All', single: 'Single candle', multiple: 'Multi-candle' } as const

function PatternExplorer({ spec }: { spec: Explorer }) {
  const [group, filter] = useState<keyof typeof groups>('all')
  const [active, select] = useState(spec.patterns[0])
  const visible = spec.patterns.filter(p => group === 'all' || p.group === group)
  return <>
    <div className="candle-options" role="group" aria-label="Filter patterns">
      {(Object.keys(groups) as (keyof typeof groups)[]).map(key => {
        const first = spec.patterns.find(p => key === 'all' || p.group === key)
        return <button type="button" key={key} disabled={!first} aria-pressed={group === key} onClick={() => {
          filter(key)
          if (first && key !== 'all' && active.group !== key) select(first)
        }}>{groups[key]}</button>
      })}
    </div>
    <div className="candle-options candle-patterns" role="group" aria-label="Choose a pattern">
      {visible.map(p => <button type="button" key={p.id} aria-pressed={active === p} onClick={() => select(p)}>{p.name}</button>)}
    </div>
    <Breakdown key={active.id} spec={spec} pattern={active} />
  </>
}

export function CandleChart({ spec }: { spec: CandleSpec }) {
  return <figure className="article-chart candle-chart">
    <figcaption className="article-chart__title">{spec.title}</figcaption>
    {spec.summary && <div className="candle-note">{spec.summary}</div>}
    {spec.type === 'ohlcv' ? <CandleLab spec={spec} /> : <PatternExplorer spec={spec} />}
    {spec.caption && <p className="article-chart__caption">{spec.caption}</p>}
  </figure>
}
