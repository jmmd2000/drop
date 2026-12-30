/** Where the tests run the built site. The port is below the ones that systems hand out for outgoing connections. */
export const SITE_URL = "http://localhost:29600";
/** The same site with a low speed limit. A few megabytes take seconds there, so a test can stop a transfer part way on any machine. */
export const SLOW_SITE_URL = "http://localhost:29601";
export const OWNER_PASSWORD = "a password for tests";
