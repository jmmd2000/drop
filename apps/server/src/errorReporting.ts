import * as Sentry from "@sentry/node";
import type { Config } from "./config";
import { logEvent, type LogEvent } from "./logger";

/**
 * Sends errors to Sentry, or to a service that works like it, when SENTRY_DSN is set.
 * The default integrations are off and the event is stripped, because they add the request and the client's address.
 */
export function startErrorReporting(config: Config): void {
  if (config.SENTRY_DSN === "") return;
  Sentry.init({
    dsn: config.SENTRY_DSN,
    environment: config.SENTRY_ENVIRONMENT,
    release: config.GIT_SHA,
    defaultIntegrations: false,
    // Strict stops the server after a rejection that nothing handles, the same as Node does by itself.
    integrations: [Sentry.onUncaughtExceptionIntegration(), Sentry.onUnhandledRejectionIntegration({ mode: "strict" })],
    beforeSend: event => ({ ...event, request: undefined, user: undefined, server_name: undefined, breadcrumbs: undefined }),
  });
}

/** Logs that something failed, and reports the error. The log leaves out the error itself, because its message can hold data. */
export function reportError(event: LogEvent, error: unknown): void {
  logEvent(event);
  Sentry.captureException(error);
}
