// Web version of monitoring.ts. Sentry is most of a megabyte of script, so
// the browser only fetches it when a DSN is set, and never before the first
// screen is up.

type SentryModule = typeof import('@sentry/react-native')

const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN

let sentry: Promise<SentryModule | null> | null = null

function withSentry(run: (module: SentryModule) => void) {
  if (!sentryDsn || typeof window === 'undefined') return

  sentry ??= import('@sentry/react-native')
    .then((module) => {
      module.init({ dsn: sentryDsn, tracesSampleRate: 0, enabled: !__DEV__ })
      return module
    })
    .catch(() => null)

  void sentry.then((module) => {
    if (module) run(module)
  })
}

export function initMonitoring() {
  if (!sentryDsn || typeof window === 'undefined') return

  const start = () => withSentry(() => {})

  if (document.readyState === 'complete') start()
  else window.addEventListener('load', start, { once: true })
}

export function captureError(error: unknown, context?: Record<string, unknown>) {
  withSentry((module) => {
    module.captureException(error, context ? { extra: context } : undefined)
  })
}

export function setMonitoringUser(userId: string | null) {
  withSentry((module) => {
    module.setUser(userId ? { id: userId } : null)
  })
}

export const wrapRootComponent = <T,>(component: T): T => component
