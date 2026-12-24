import { z } from "zod";

// Zod tries out eval when it loads, and the site's content security policy reports that as an attack.
z.config({ jitless: true });

/** Browser code takes Zod from here, so the setting above always comes first. */
export { z };
