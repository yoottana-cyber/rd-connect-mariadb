'use strict';
/* RD Care Mobile Bottom — deprecated V2 observer shim.
 * Some installed PWAs may still refer to this old script in cached HTML.
 * It is intentionally inert: staff navigation now moves synchronously
 * inside the served app.js mount() after mobile button events are bound.
 * Avoid running two independent DOM movers against the same footer.
 */
