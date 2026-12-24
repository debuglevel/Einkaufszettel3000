export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface Logger {
  debug: (message: string) => void
  info: (message: string) => void
  warn: (message: string) => void
  error: (message: string) => void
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

export function createLogger(namespace: string): Logger {
  const logWithLevel = (level: LogLevel) => (message: string) => {
    if (!shouldLog(level)) {
      return
    }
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

  return {
    debug: logWithLevel('debug'),
    info: logWithLevel('info'),
    warn: logWithLevel('warn'),
    error: logWithLevel('error'),
  }
}
