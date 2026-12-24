import { getWhoAmI } from "./api";

/** Who this browser was signed in as when the page loaded. Asked once, for every part of the page that needs it. */
export const whoAmIAtLoad = getWhoAmI();
