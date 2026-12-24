/**
 * Takes the code out of the address, such as /#75-rib-security, and gives it. Null when there is none.
 *
 * What comes after the # never reaches the server. It goes from the address bar too, so that it isn't left in the
 * history or in a screenshot.
 */
export function takeCodeFromAddress(): string | null {
  const code = location.hash.slice(1);
  if (code === "") return null;
  history.replaceState(null, "", location.pathname);
  return code;
}
