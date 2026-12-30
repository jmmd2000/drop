import { HIGHEST_ROOM } from "@drop/protocol/server";
import { z } from "zod";

/** Node's timers can't wait for longer than about 24 days. */
const MAX_SECONDS = 24 * 86_400;
const secondsSchema = z.coerce.number().positive().max(MAX_SECONDS);

const MIB = 1024 ** 2;
const GIB = 1024 ** 3;
const bytesSchema = z.coerce.number().int().positive();

/** Every setting, by its environment variable. `.env.example` lists the same ones. */
export const configSchema = z.object({
  /** The address people open. Only pages from this address can connect to the relay. */
  PUBLIC_ORIGIN: z.url({ protocol: /^https?$/ }).transform(value => new URL(value).origin),
  /** What the owner signs in with. A long one can't be guessed at the speed that the server allows. */
  OWNER_PASSWORD: z.string().min(16, "Use at least 16 characters"),
  /** 0 picks any free port. */
  PORT: z.coerce.number().int().min(0).max(65_535).default(3000),
  /** The folder that the site was built into. */
  SITE_PATH: z.string().min(1).default("apps/web/dist"),
  /** Where the server keeps what must survive a restart. */
  DATABASE_PATH: z.string().min(1).default("data/drop.sqlite"),
  /** 1 when a reverse proxy is in front, 0 when clients connect straight to this server. */
  TRUSTED_PROXIES: z.coerce.number().int().min(0).max(1).default(0),

  /** Refuses new transfers, and leaves everything else working. */
  RELAY_PAUSED: z.stringbool().default(false),

  /** How many connections can be open at once. */
  MAX_CONNECTIONS: z.coerce.number().int().positive().default(1000),
  MAX_CONNECTIONS_PER_ADDRESS: z.coerce.number().int().positive().default(8),
  /** How many codes one address can ask for in a minute. */
  CLAIMS_PER_MINUTE_PER_ADDRESS: z.coerce.number().int().positive().default(10),
  /** How many codes one address can try to join in a minute. */
  JOINS_PER_MINUTE_PER_ADDRESS: z.coerce.number().int().positive().default(10),
  /** How many codes everyone together can join in a minute. Tries that find no code don't count. */
  JOINS_PER_MINUTE: z.coerce.number().int().positive().default(60),

  /** How many codes can wait for someone to join. */
  MAX_WAITING_CODES: z.coerce.number().int().positive().max(HIGHEST_ROOM).default(200),
  /** How many transfers can run at once. */
  MAX_TRANSFERS: z.coerce.number().int().positive().default(16),

  /** How fast one transfer can go, and all of them together. */
  MAX_BYTES_PER_SECOND_PER_TRANSFER: bytesSchema.default(40 * MIB),
  MAX_BYTES_PER_SECOND: bytesSchema.default(80 * MIB),
  /** How much one transfer can move. This is 20 GiB of files, and room for what goes around them. */
  MAX_BYTES_PER_TRANSFER: bytesSchema.default(21 * GIB),
  /** How much one address, and everyone together, can move in a day. */
  MAX_BYTES_PER_DAY_PER_ADDRESS: bytesSchema.default(50 * GIB),
  MAX_BYTES_PER_DAY: bytesSchema.default(200 * GIB),

  /** How long a code waits for someone to join. */
  CODE_LIFETIME_SECONDS: secondsSchema.default(600),
  /** How long someone who asks for files waits for them. It's longer, because it's someone else's time. */
  REQUEST_LIFETIME_SECONDS: secondsSchema.default(3600),
  /** How long a client gets to say what it wants after it connects. */
  FIRST_MESSAGE_SECONDS: secondsSchema.default(10),
  /** How often the server checks that each client is still there. */
  HEARTBEAT_SECONDS: secondsSchema.default(25),
  /** How long a transfer can go with nothing moving. */
  TRANSFER_IDLE_SECONDS: secondsSchema.default(900),
  /** How long a transfer can take in all. */
  TRANSFER_MAX_SECONDS: secondsSchema.default(43_200),
  /** How long running transfers get to finish when the server stops. */
  SHUTDOWN_GRACE_SECONDS: secondsSchema.default(25),

  /** Where errors are sent. Nothing is sent when it's empty. */
  SENTRY_DSN: z.union([z.literal(""), z.url()], "Use the address that the error service gives you").default(""),
  SENTRY_ENVIRONMENT: z.string().default("production"),

  /** The commit that this was built from, and when. The image build fills these in. */
  GIT_SHA: z.string().default("dev"),
  BUILT_AT: z.string().default(""),
});

export type Config = z.infer<typeof configSchema>;

/** Checks the environment. Throws one error that names every setting with a problem. */
export function loadConfig(environment: Record<string, string | undefined>): Config {
  const result = configSchema.safeParse(environment);
  if (!result.success) {
    const problems = result.error.issues.map(issue => `- ${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`These settings need fixing:\n${problems.join("\n")}`);
  }
  return result.data;
}
