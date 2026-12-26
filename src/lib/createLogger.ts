export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface Logger {
  debug: (message: string) => void
  info: (message: string) => void
  warn: (message: string) => void
  error: (message: string) => void
}

/** One buffered log entry; the Technik view renders the buffer (SPEC §13). */
export interface LogEntry {
  timestampMs: number
  level: LogLevel
  namespace: string
  message: string
}

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
}

let minimumLevel: LogLevel = 'info'

export function setMinimumLogLevel(level: LogLevel): void {
  minimumLevel = level
}

function shouldLog(level: LogLevel): boolean {
  return LEVEL_ORDER[level] >= LEVEL_ORDER[minimumLevel]
}

/** Bounded in-memory ring buffer of recent entries for the in-app log. */
const LOG_BUFFER_CAPACITY = 200
const logBuffer: LogEntry[] = []
const logListeners = new Set<() => void>()

function appendToBuffer(entry: LogEntry): void {
  logBuffer.push(entry)
  if (logBuffer.length > LOG_BUFFER_CAPACITY) {
    logBuffer.splice(0, logBuffer.length - LOG_BUFFER_CAPACITY)
  }
  logListeners.forEach((listener) => listener())
}

/** Recent log entries, newest first. */
export function getLogEntries(): LogEntry[] {
  return [...logBuffer].reverse()
}

/** Notifies on every appended entry; returns the unsubscribe function. */
export function subscribeToLogEntries(listener: () => void): () => void {
  logListeners.add(listener)
  return () => {
    logListeners.delete(listener)
  }
}

export function createLogger(namespace: string): Logger {
  const logWithLevel = (level: LogLevel) => (message: string) => {
    // Console output keeps the §13 behaviour exactly: the level filter applies.
    if (shouldLog(level)) {
      const timestamp = new Date().toISOString()
      const prefixedMessage = `[${timestamp}] [${namespace}] [${level.toUpperCase()}] ${message}`
      switch (level) {
        case 'debug':
          console.debug(prefixedMessage)
          break
        case 'info':
          console.info(prefixedMessage)
          break
        case 'warn':
          console.warn(prefixedMessage)
          break
        case 'error':
          console.error(prefixedMessage)
          break
      }
    }
    // The Technik view buffer keeps every entry; its own filter decides what is shown.
    appendToBuffer({ timestampMs: Date.now(), level, namespace, message })
  }

  return {
    debug: logWithLevel('debug'),
    info: logWithLevel('info'),
    warn: logWithLevel('warn'),
    error: logWithLevel('error'),
  }
}
