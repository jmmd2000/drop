/**
 * Takes what comes after the # in the address: a code, or an invite's secret. Null when there is nothing.
 *
 * That part never reaches the server. It goes from the address bar too, so that it isn't left in the history or
 * in a screenshot.
 */
export function takeSecretFromAddress(): string | null {
  const secret = location.hash.slice(1);
  if (secret === "") return null;
  history.replaceState(null, "", location.pathname);
  return secret;
}
