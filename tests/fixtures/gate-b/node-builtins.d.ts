// The few node built-ins that the gate B harness uses, typed by hand so the check needs no new dependency.
// Each signature is narrowed to the way the harness calls it; it is not a general description of node.

declare const process: {
  readonly env: Readonly<Record<string, string | undefined>>
  readonly argv: readonly string[]
  readonly stdout: { write(text: string): boolean }
  exitCode: number | undefined
  kill(pid: number, signal: 'SIGTERM' | 'SIGKILL'): boolean
}

declare function setInterval(callback: () => void, ms: number): unknown
declare function clearInterval(handle: unknown): void
declare function setTimeout(callback: () => void, ms: number): unknown
declare function clearTimeout(handle: unknown): void

interface ImportMeta {
  readonly dirname: string
}

declare module 'node:fs' {
  export function appendFileSync(path: string, data: string): void
  export function copyFileSync(from: string, to: string): void
  export function cpSync(from: string, to: string, options: { readonly recursive: true; readonly filter?: (source: string) => boolean }): void
  export function existsSync(path: string): boolean
  export function mkdirSync(path: string, options: { readonly recursive: true }): void
  export function mkdtempSync(prefix: string): string
  export function readdirSync(path: string): string[]
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function readFileSync(path: string): Uint8Array
  export function realpathSync(path: string): string
  export function unlinkSync(path: string): void
  export function writeFileSync(path: string, data: string): void
}

declare module 'node:path' {
  export function basename(path: string): string
  export function join(...parts: readonly string[]): string
  export function resolve(...parts: readonly string[]): string
}

declare module 'node:crypto' {
  export function randomInt(max: number): number
  export type Hash = {
    update(data: Uint8Array | string): Hash
    digest(encoding: 'hex'): string
  }
  export function createHash(algorithm: 'sha256'): Hash
}

declare module 'node:child_process' {
  export type SpawnSyncOptions = {
    readonly encoding: 'utf8'
    readonly timeout: number
    readonly maxBuffer?: number
    readonly input?: string
    readonly cwd?: string
    readonly env?: Readonly<Record<string, string | undefined>>
  }
  export type SpawnSyncResult = {
    readonly status: number | null
    readonly signal: string | null
    readonly stdout: string
    readonly stderr: string
    readonly error?: Error
  }
  export function spawnSync(command: string, args: readonly string[], options: SpawnSyncOptions): SpawnSyncResult

  export type SpawnOptions = {
    readonly cwd: string
    readonly env: Readonly<Record<string, string | undefined>>
    readonly stdio: readonly ['ignore', 'pipe', 'pipe']
    readonly detached: boolean
  }
  export type TextStream = {
    setEncoding(encoding: 'utf8'): void
    on(event: 'data', listener: (chunk: string) => void): unknown
  }
  export type ChildProcess = {
    readonly pid: number | undefined
    readonly stdout: TextStream
    readonly stderr: TextStream
    on(event: 'close', listener: (code: number | null, signal: string | null) => void): unknown
    on(event: 'exit', listener: (code: number | null, signal: string | null) => void): unknown
    on(event: 'error', listener: (error: Error) => void): unknown
  }
  export function spawn(command: string, args: readonly string[], options: SpawnOptions): ChildProcess
}
