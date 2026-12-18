# Article charts

Article bodies (and the About page) are Markdown. To add a chart, write a fenced code block whose language is exactly `article-chart` and whose body is a JSON object. Nothing else changes: other code blocks, tables, images and links render as before, and existing articles need no edits.

The JSON is data only. It cannot contain HTML, scripts, formulas or URLs, and nothing is fetched. If a block cannot be read (bad JSON, an unknown `type`, an unknown field, a missing required field, a value out of range, or more than 10,000 characters, or 64,000 for candlestick-patterns), the article shows a one-line "Chart not shown: …" note with the reason, then the original block as an ordinary code block. The admin live preview uses the same renderer, so mistakes show up while editing.

Line, bar and projection charts render a title, a legend, an SVG chart that resizes to the column, a one-sentence text summary, an optional caption and a collapsible data table with exact values. Series are told apart by dash pattern and marker shape (lines) or fill pattern (bars) as well as colour.

## Shared fields

| Field | Required | Limit | Meaning |
| --- | --- | --- | --- |
| `type` | yes | `"line"`, `"bar"`, `"projection"`, `"ohlcv"` or `"candlestick-patterns"` | Chart kind |
| `title` | yes | 120 chars | Shown above the chart and used in its accessible name |
| `caption` | no | 400 chars | Small note under the summary, such as a source or a disclaimer |
| `summary` | no | 600 chars | Line/bar: replaces the generated summary. Projection: appended after the generated summary |
| `xLabel` | no | 40 chars | Horizontal axis name. Default `"Category"` (line/bar) or `"Year"` (projection) |
| `yLabel` | no | 40 chars | Shown under the chart as the value axis name |
| `format` | no | object | How values are printed: `locale` (default `"en-IN"`), `prefix` (≤ 8 chars, e.g. `"₹"`, `"$"`), `suffix` (≤ 12 chars, e.g. `"%"`, `" kg"`), `decimals` (0–4, default 0) |

Axis ticks use compact notation for the locale (for `en-IN`: `12L`, `1.2Cr`); the summary and data table use full numbers.

## Line and bar charts

`labels` lists 2–60 horizontal positions (text up to 30 chars, or numbers). `series` lists 1–4 entries, each with a `name` (≤ 60 chars) and one finite number per label in `values` (absolute value ≤ 10^15). Bars grow from zero, so negative values point down. The generated summary reports every series at the last label.

````md
```article-chart
{
  "type": "bar",
  "title": "Weekly running distance",
  "xLabel": "Week",
  "yLabel": "Kilometres",
  "format": { "suffix": " km", "decimals": 1 },
  "labels": ["1", "2", "3", "4"],
  "series": [
    { "name": "Planned", "values": [20, 24, 26, 18] },
    { "name": "Actual", "values": [18.5, 25, 21, 19.2] }
  ]
}
```
````

Change `"type"` to `"line"` for the same data as lines.

## Projection

An interactive chart of a quantity that starts at an initial amount, receives a fixed addition every period, and grows or shrinks at a constant yearly rate. It draws two lines for each whole year from 0 to the chosen number of years: the running total of what was added (initial amount plus every addition) and the projected value.

The calculation, for each period: `value = value × (1 + r) + perPeriod`, where `r = (1 + ratePercent / 100)^(1 / periodsPerYear) − 1`. Additions arrive at the end of each period. A 0% rate makes both lines equal; a negative rate makes the projected value fall below the amount added; −100% reduces the value to only the latest addition.

| Field | Required | Limit | Meaning |
| --- | --- | --- | --- |
| `periodsPerYear` | no | whole number 1–365, default 12 | Additions per year (12 monthly, 52 weekly, 1 yearly) |
| `inputs.initial` | no | −10^12 to 10^12 | Starting amount. Default: fixed at 0 |
| `inputs.perPeriod` | yes | −10^12 to 10^12 | Amount added each period (negative means a withdrawal) |
| `inputs.ratePercent` | yes | −100 to 100 | Yearly rate in percent |
| `inputs.years` | yes | whole numbers 1–100 | Length of the projection |
| `seriesLabels.added` | no | 60 chars, default `"Total added"` | Name of the running total line |
| `seriesLabels.projected` | no | 60 chars, default `"Projected value"` | Name of the projected line |

Each input is an object: `label` (required, ≤ 60 chars), `value` (required starting value), optional `min`, `max`, `step` (default 1) and display-only `prefix`/`suffix` for its readout. When `min` and `max` are given and differ, the reader gets a labelled slider (arrow keys, Page Up/Down, Home/End work as with any native range input). When they are omitted the input is fixed at `value` and no slider is shown. `min ≤ value ≤ max` must hold, and a slider may have at most 10,000 steps. The chart is rejected if the extreme corners of the slider ranges could produce values above 10^15.

The generated summary reads, for example: "Year 20: Total put in ₹24,00,000; Hypothetical value ₹56,89,991, ₹32,89,991 more." and updates as sliders move (announced politely to screen readers).

````md
```article-chart
{
  "type": "projection",
  "title": "Regular contributions versus hypothetical growth",
  "caption": "Illustration only. Assumes a constant rate, which real returns never are.",
  "xLabel": "Year",
  "yLabel": "Rupees",
  "format": { "locale": "en-IN", "prefix": "₹" },
  "periodsPerYear": 12,
  "inputs": {
    "perPeriod": { "label": "Monthly contribution", "value": 10000, "min": 1000, "max": 100000, "step": 1000, "prefix": "₹" },
    "ratePercent": { "label": "Yearly rate", "value": 8, "min": -10, "max": 15, "step": 0.5, "suffix": "%" },
    "years": { "label": "Years", "value": 20, "min": 1, "max": 40, "step": 1 }
  },
  "seriesLabels": { "added": "Total put in", "projected": "Hypothetical value" }
}
```
````

Add `"initial": { "label": "Starting amount", "value": 50000, "min": 0, "max": 1000000, "step": 10000, "prefix": "₹" }` inside `inputs` to include a lump sum.

## Candle labs

Both labs accept only `type`, `title`, optional `caption`, `summary` and `format` from the shared fields above, plus the fields listed below. Summary appears above the controls. Price formatting defaults to `{"locale":"en-IN","prefix":"₹","suffix":"","decimals":0}`. Set decimals to match fractional prices. Volume uses the same locale without price affixes.

All prices and volumes are finite numbers from 0 through 10^15. Every candle needs `open`, `high`, `low` and `close`, with both open and close between low and high inclusive. Text must be nonblank except format affixes. Omit unused optional fields.

### OHLCV

````md
```article-chart
{
  "type": "ohlcv",
  "title": "Can buyers hold the high?",
  "priceRange": { "min": 80, "max": 140, "step": 1 },
  "volume": { "value": 1800, "average": 1000, "min": 0, "max": 3000, "step": 100, "unit": "shares" },
  "initial": { "open": 100, "high": 132, "low": 96, "close": 125 },
  "presets": [
    { "label": "Doji", "open": 110, "high": 130, "low": 90, "close": 110, "note": "Move Close up one step." },
    { "label": "Bearish Marubozu", "open": 130, "high": 130, "low": 95, "close": 95, "volume": 700 }
  ]
}
```
````

- `priceRange` and `volume` require `min` and `max`. Optional `step` defaults to 1 and must be at least 0.000001. Each range must span 1–10,000 whole steps. Slider values must land on a step from min.
- `volume` also requires `value` and `average` (at least 0.000001). Optional `unit` is up to 30 characters.
- `initial` contains only the four prices. Optional `presets` holds 0–8 sets of those prices plus `label` (60 characters), optional `volume` (defaults to the initial volume) and optional `note` (400 characters).

Opening and closing prices extend the wicks as needed. High and low stop at the body. The ratio divides combined shadows by body size. A doji has no body, so its ratio is undefined.

These are teaching heuristics. Equal open and close give a doji. A Marubozu allows each shadow up to 5% of the body. An umbrella or shooting star needs a shadow at least twice the body and an opposite shadow at most a quarter of the body. A spinning top needs both shadows at least as long as the body and within a factor of two of each other. Prior trend matters when interpreting a shape. The lab adapts [Varsity’s volume table](https://zerodha.com/varsity/chapter/volumes/) by comparing close with open and volume with the supplied average.

### Candlestick patterns

````md
```article-chart
{
  "type": "candlestick-patterns",
  "title": "Who took control on the second day?",
  "patterns": [{
    "id": "engulfing",
    "name": "Bullish Engulfing",
    "group": "multiple",
    "bias": "bullish",
    "priorTrend": "down",
    "candles": [
      { "label": "Monday", "open": 126, "high": 128, "low": 111, "close": 113, "volume": 800, "role": "prior" },
      { "label": "Tuesday", "open": 112, "high": 114, "low": 102, "close": 104, "volume": 900, "role": "pattern", "tag": "P1" },
      { "label": "Wednesday", "open": 102, "high": 119, "low": 100, "close": 117, "volume": 1700, "role": "pattern", "tag": "P2" }
    ],
    "stopLoss": { "price": 100, "label": "Pattern low" },
    "entryNote": "Compare entering near the second close with waiting for another bullish session.",
    "psychology": "Sellers pushed the second open below the first close. Buyers then lifted the price above the first open.",
    "check": {
      "prompt": "What did the second body cover?",
      "options": ["The first body", "Only the lower shadow"],
      "answerIndex": 0,
      "explanation": "The second body spans 102 to 117 and contains the first body from 104 to 112."
    }
  }]
}
```
````

`patterns` requires 1–14 objects. Each requires all of the following.

- Unique string `id` (60 characters), `name` (120), `entryNote` (600), `psychology` (1,000).
- `group` of `single` or `multiple`, `bias` of `bullish`, `bearish` or `indecision`, and `priorTrend` of `up`, `down` or `none`.
- `candles` of 2–8 objects in time order. Each needs the four prices, numeric `volume` and `label` (30 characters). Optional `role` is `prior` (muted) or `pattern` (default appearance). Optional `tag` (8 characters) appears above the candle. Long axis labels use row numbers.

Two objects are optional per pattern. If included, all their fields are required.

- `stopLoss` contains numeric `price` and `label` (60 characters).
- `check` contains `prompt` (400 characters), `options` (2–8 strings of up to 200 characters each), integer `answerIndex` (zero-based, within options), and `explanation` (600 characters).
