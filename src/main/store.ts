import { app } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const files = new Set<JsonFile>()

/**
 * A JSON file in %APPDATA%\Claudium, written atomically and debounced.
 * `write` takes a getter so the newest data is serialised at flush time;
 * a getter returning `undefined` skips the write.
 */
export class JsonFile {
  private timer: ReturnType<typeof setTimeout> | null = null
  private getter: (() => unknown) | null = null
  private resolved: string | null = null

  constructor(private readonly name: string) {
    files.add(this)
  }

  /** Resolved lazily so app.setPath('userData') in index.ts always applies first. */
  get path(): string {
    if (this.resolved === null) this.resolved = join(app.getPath('userData'), this.name) as string
    return this.resolved
  }

  read(): unknown {
    try {
      return JSON.parse(readFileSync(this.path, 'utf8')) as unknown
    } catch {
      return undefined
    }
  }

  write(getter: () => unknown): void {
    this.getter = getter
    this.timer ??= setTimeout(() => this.flush(), 1000)
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const getter = this.getter
    this.getter = null
    if (!getter) return
    const value = getter()
    if (value === undefined) return
    try {
      mkdirSync(dirname(this.path), { recursive: true })
      const tmp = this.path + '.tmp'
      writeFileSync(tmp, JSON.stringify(value))
      renameSync(tmp, this.path)
    } catch (err) {
      console.error(`[store] could not write ${this.path}`, err)
    }
  }
}

export function flushAllStores(): void {
  for (const f of files) f.flush()
}
