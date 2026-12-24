import { HIGHEST_ROOM } from "@drop/protocol/server";
import { z } from "zod";

/** Every setting, by its environment variable. `.env.example` lists the same ones. */
export const configSchema = z.object({
  /** The address people open. Only pages from this address can connect to the relay. */
  PUBLIC_ORIGIN: z.url({ protocol: /^https?$/ }).transform(value => new URL(value).origin),
  /** 0 picks any free port. */
  PORT: z.coerce.number().int().min(0).max(65_535).default(3000),

  /** How many codes can wait for someone to join. */
  MAX_WAITING_CODES: z.coerce.number().int().positive().max(HIGHEST_ROOM).default(200),
  /** How many transfers can run at once. */
  MAX_TRANSFERS: z.coerce.number().int().positive().default(16),

  /** How long a code waits for someone to join. */
  CODE_LIFETIME_SECONDS: z.coerce.number().positive().default(600),
  /** How long a client gets to say what it wants after it connects. */
  FIRST_MESSAGE_SECONDS: z.coerce.number().positive().default(10),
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
