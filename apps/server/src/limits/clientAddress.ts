import { isIPv4, isIPv6 } from "node:net";

/**
 * Finds the address a client connects from. A proxy adds the real one at the end of X-Forwarded-For.
 * Everything before that came from the client, so it can be made up.
 *
 * Returns null when a proxy is expected and there is no address from it.
 */
export function readClientAddress(forwardedFor: string | undefined, socketAddress: string | undefined, trustedProxies: number): string | null {
  const address = trustedProxies === 0 ? socketAddress : forwardedFor?.split(",").at(-1)?.trim();
  return address && (isIPv4(address) || isIPv6(address)) ? address : null;
}

/** The first four of the eight groups in an IPv6 address. */
function ipv6Network(address: string): string {
  const [withoutZone = ""] = address.split("%");
  // The URL parser writes every IPv6 address in the same short form.
  const [start = "", end = ""] = new URL(`http://[${withoutZone}]`).hostname.slice(1, -1).split("::");
  const startGroups = start.split(":").filter(Boolean);
  const endGroups = end.split(":").filter(Boolean);
  const zeroGroups = Array.from({ length: 8 - startGroups.length - endGroups.length }, () => "0");
  return [...startGroups, ...zeroGroups, ...endGroups].slice(0, 4).join(":");
}

/** What limits count by. A home or a phone gets a whole IPv6 network to itself, so counting single IPv6 addresses would limit nothing. */
export function limitKeyFor(address: string): string {
  const ipv4 = address.replace(/^::ffff:/i, "");
  return isIPv4(ipv4) ? ipv4 : ipv6Network(address);
}
