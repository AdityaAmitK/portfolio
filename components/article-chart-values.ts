export const MAX_ABS = 1e15

export type Format = { locale: string; prefix: string; suffix: string; decimals: number }
export class SpecError extends Error {}

export function fail(message: string): never {
  throw new SpecError(message)
}

export function record(value: unknown, path: string, allowed: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${path} must be an object`)
  const unknown = Object.keys(value).find(key => !allowed.includes(key))
  if (unknown !== undefined) fail(`unknown field "${path === 'spec' ? '' : `${path}.`}${unknown}"`)
  return value as Record<string, unknown>
}

export function text(value: unknown, path: string, max: number, fallback?: string) {
  if (value === undefined && fallback !== undefined) return fallback
  if (typeof value !== 'string' || (fallback === undefined && !value.trim()) || value.length > max) fail(`${path} must be text up to ${max} characters`)
  return value
}

export function optionalText(value: unknown, path: string, max: number) {
  return value === undefined ? undefined : text(value, path, max)
}

export function num(value: unknown, path: string, min = -MAX_ABS, max = MAX_ABS) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) fail(`${path} must be a finite number between ${min} and ${max}`)
  return value
}

export function parseFormat(value: unknown, defaultPrefix = ''): Format {
  const raw = record(value === undefined ? {} : value, 'format', ['locale', 'prefix', 'suffix', 'decimals'])
  const locale = text(raw.locale, 'format.locale', 35, 'en-IN')
  try {
    if (!Intl.NumberFormat.supportedLocalesOf(locale).length) fail('format.locale is not supported')
  } catch (error) {
    if (error instanceof SpecError) throw error
    fail('format.locale is not a valid locale')
  }
  const decimals = num(raw.decimals === undefined ? 0 : raw.decimals, 'format.decimals', 0, 4)
  if (!Number.isInteger(decimals)) fail('format.decimals must be a whole number')
  return { locale, prefix: text(raw.prefix, 'format.prefix', 8, defaultPrefix), suffix: text(raw.suffix, 'format.suffix', 12, ''), decimals }
}

export function formatter({ locale, prefix, suffix, decimals }: Format, compact = false) {
  const number = new Intl.NumberFormat(locale, compact ? { notation: 'compact', maximumFractionDigits: 1 } : { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  return (value: number) => `${value < 0 ? '−' : ''}${prefix}${number.format(Math.abs(value))}${suffix}`
}
