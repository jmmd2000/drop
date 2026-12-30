import { parseArgs } from "node:util";

export const USAGE = `Usage:
  drop login --server <site>
  drop logout [--everywhere]
  drop send <file or folder> [...]
  drop receive <code or link>

Options:
  -s, --server <site>  The Drop site, such as drop.example.com. DROP_SERVER sets it too,
                       and drop login remembers it
  -y, --yes            Accept the files without asking
      --no-qr          Leave out the QR code when sending
      --everywhere     Sign out on every device, not only this one
  -h, --help           Show this
  -v, --version        Show the version`;

/** Where the site can come from when the command doesn't name one. */
export interface Defaults {
  /** DROP_SERVER */
  environmentSite?: string;
  /** The site that this computer is signed in to. */
  signedInSite?: string;
}

export type Command =
  | { name: "help" }
  | { name: "version" }
  | { name: "login"; siteURL: string }
  | { name: "logout"; isEverywhere: boolean }
  | { name: "send"; siteURL: string; filePaths: string[]; showsQRCode: boolean }
  | { name: "receive"; siteURL: string; code: string; acceptWithoutAsking: boolean };

/** Turns what someone typed for a site into its address. Only this computer can be reached without https. */
export function parseSiteURL(site: string): string {
  const isLocal = /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:|\/|$)/.test(site);
  const withProtocol = /^https?:\/\//.test(site) ? site : `${isLocal ? "http" : "https"}://${site}`;
  if (!URL.canParse(withProtocol)) throw new Error(`${site} is not the address of a site.`);
  const url = new URL(withProtocol);
  if (url.protocol === "http:" && !isLocal) throw new Error(`Use https for ${url.host}.`);
  return url.origin;
}

function requireSite(site: string | undefined): string {
  if (!site) throw new Error("Which server? Add --server drop.example.com, or set DROP_SERVER.");
  return parseSiteURL(site);
}

/** A link looks like https://drop.example.com/#75-rib-security, so it has the site and the code in it. */
function parseLink(input: string): { site: string; code: string } | null {
  if (!URL.canParse(input)) return null;
  const url = new URL(input);
  return url.hash ? { site: url.origin, code: url.hash.slice(1) } : null;
}

/** Reads the command line. Throws a message for the person when it doesn't make sense. */
export function parseCommand(commandLine: string[], defaults: Defaults): Command {
  const { values, positionals } = parseArgs({
    args: commandLine,
    allowPositionals: true,
    allowNegative: true,
    options: {
      server: { type: "string", short: "s" },
      yes: { type: "boolean", short: "y", default: false },
      qr: { type: "boolean", default: true },
      everywhere: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
  });
  if (values.version) return { name: "version" };
  const [name, ...rest] = positionals;
  if (values.help || name === undefined) return { name: "help" };

  const site = values.server ?? defaults.environmentSite ?? defaults.signedInSite;
  if (name === "login" && rest.length === 0) return { name: "login", siteURL: requireSite(site) };
  if (name === "logout" && rest.length === 0) return { name: "logout", isEverywhere: values.everywhere };
  if (name === "send" && rest.length > 0) {
    return { name: "send", siteURL: requireSite(site), filePaths: rest, showsQRCode: values.qr };
  }
  if (name === "receive" && rest.length > 0) {
    // A code can be typed with spaces, and then it arrives as several arguments.
    const input = rest.join(" ");
    const link = parseLink(input);
    return { name: "receive", siteURL: requireSite(link?.site ?? site), code: link?.code ?? input, acceptWithoutAsking: values.yes };
  }
  throw new Error(USAGE);
}
