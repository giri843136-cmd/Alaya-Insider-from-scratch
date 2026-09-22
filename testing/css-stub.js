/**
 * Jest stub for CSS imports (incl. *.module.css).
 *
 * Server-render guard tests import real page components; those transitively
 * import CSS modules (HeroCarousel.module.css, CategoryShowcase.module.css).
 * jest has no CSS pipeline, and the class names are irrelevant to the guard's
 * contract (link presence in server HTML), so every class key maps to ''.
 */
module.exports = new Proxy({}, { get: () => '', });
