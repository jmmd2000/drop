import { startApp } from "./app";
import { loadConfig, type Config } from "./config";
import { startErrorReporting } from "./errorReporting";
import { logEvent } from "./logger";

function loadConfigOrExit(): Config {
  try {
    return loadConfig(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

const config = loadConfigOrExit();
startErrorReporting(config);
const app = await startApp(config);
logEvent("started", { port: app.port });

async function shutDown(): Promise<void> {
  logEvent("stopping", app.hub.counts);
  await app.hub.drain(config.SHUTDOWN_GRACE_SECONDS * 1000);
  await app.stop();
  process.exit(0);
}

// Node ignores both signals when it's the first process in a container, unless they have a handler.
process.once("SIGTERM", () => void shutDown());
process.once("SIGINT", () => void shutDown());
