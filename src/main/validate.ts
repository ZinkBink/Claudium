// Small runtime type guards used to validate everything that arrives over IPC or from disk.

export const isStr = (v: unknown, max = 4096): v is string => typeof v === 'string' && v.length <= max

export const isBool = (v: unknown): v is boolean => typeof v === 'boolean'

export const isInt = (v: unknown, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max

export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

export function isOneOf<T extends string>(v: unknown, list: readonly T[]): v is T {
  return typeof v === 'string' && (list as readonly string[]).includes(v)
}

export const isStrArray = (v: unknown, maxItems: number, maxLen: number): v is string[] =>
  Array.isArray(v) && v.length <= maxItems && v.every((x) => isStr(x, maxLen))

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
