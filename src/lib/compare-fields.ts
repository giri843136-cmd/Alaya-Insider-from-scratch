/**
 * The one shared number between the shopper's tray and the endpoint that
 * resolves it.
 *
 * The tray is a client module ('use client' in compare-basket.ts) and the route
 * is a server module, so neither can import the other's constant without
 * dragging a directive across the boundary. It lives here, plain, and both read
 * it: the tray refuses a fifth product with a reason, and the endpoint truncates
 * a hand-edited ?slugs= list to the same cap.
 */
export const COMPARE_MAX_PRODUCTS = 4;
