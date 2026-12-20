// Windows APIs through koffi (prebuilt FFI, no compiling).
import type { Point } from '../../shared/geometry'

type Koffi = typeof import('koffi')
type KoffiLib = ReturnType<Koffi['load']>

export interface Native {
  koffi: Koffi
  user32: KoffiLib
}

let native: Native | null | undefined

/** Loaded on first use; null (features off) if not on Windows or koffi fails to load. */
export function loadNative(): Native | null {
  if (native !== undefined) return native
  native = null
  if (process.platform !== 'win32') return null
  try {
    // Plain require so a broken koffi install disables the features instead of crashing startup.
    const koffi = require('koffi') as Koffi
    native = { koffi, user32: koffi.load('user32.dll') }
  } catch (err) {
    console.error('[cursor] could not load koffi; cursor features are disabled', err)
  }
  return native
}

export interface User32 {
  setCursorPos(x: number, y: number): boolean
  getCursorPos(): Point | null
}

let cursorApi: User32 | null | undefined

export function user32(): User32 | null {
  if (cursorApi !== undefined) return cursorApi
  cursorApi = null
  const n = loadNative()
  if (!n) return null
  try {
    n.koffi.struct('POINT', { x: 'long', y: 'long' })
    // Win32 BOOL is a 4-byte int.
    const SetCursorPos = n.user32.func('int __stdcall SetCursorPos(int X, int Y)')
    const GetCursorPos = n.user32.func('int __stdcall GetCursorPos(_Out_ POINT *lpPoint)')
    cursorApi = {
      setCursorPos: (x, y) => SetCursorPos(Math.round(x), Math.round(y)) !== 0,
      getCursorPos: () => {
        const pt = { x: 0, y: 0 }
        return GetCursorPos(pt) !== 0 ? { x: pt.x, y: pt.y } : null
      }
    }
  } catch (err) {
    console.error('[cursor] could not bind SetCursorPos/GetCursorPos', err)
  }
  return cursorApi
}
