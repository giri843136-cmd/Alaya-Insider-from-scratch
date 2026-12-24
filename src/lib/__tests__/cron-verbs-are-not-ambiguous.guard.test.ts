/**
 * THE SCHEDULE MUST NOT DEPEND ON VERB NEGOTIATION.
 *
 * 2026-12-12: the discovery schedule POSTed to /api/cron/discovery and got
 *
 *     HTTP 307 — Location: /api/cron/discovery
 *
 * a redirect to itself, on a build whose route exported POST (delegating to GET)
 * and whose GET answered 200. The same job had succeeded twice that morning on
 * the same code path. Application code cannot emit a self-redirect from a route
 * that declares the verb: the handler either runs or it does not. The refusal
 * came from the layer in front.
 *
 * The route now defines POST — the verb the schedule sends — as its own
 * top-level handler rather than forwarding it to GET. GET still answers, so a
 * bookmarked or hand-rolled call is not broken.
 */
import fs from 'fs';
import path from 'path';

const ROUTE = path.join(process.cwd(), 'src/app/api/cron/discovery/route.ts');
const WORKFLOW = path.join(process.cwd(), '.github/workflows/discovery-index.yml');
const route = () => fs.readFileSync(ROUTE, 'utf8');
const workflow = () => fs.readFileSync(WORKFLOW, 'utf8');

describe('the cron discovery route is unambiguous about its verbs', () => {
  it('defines POST as its own handler', () => {
    expect(route()).toMatch(/export async function POST/);
  });

  it('POST does the work itself, not a hop through GET', () => {
    const post = route().slice(route().indexOf('export async function POST'));
    // A POST that only forwards to GET is the shape that was refused.
    expect(post).toMatch(/verifyCronSecret|isCronAuthorized|runAll|run-all/);
  });

  it('is POST-only: state-changing cron jobs no longer answer GET', () => {
    expect(route()).not.toMatch(/export async function GET/);
  });

  it('the schedule sends the verb the route defines', () => {
    expect(workflow()).toMatch(/inputs\.method \|\| 'POST'/);
    expect(workflow()).toMatch(/--request "\$\{METHOD\}"/);
  });

  it('a refusal names its destination, not just its status', () => {
    // The bare "HTTP 307" cost a whole round of diagnosis. The Location is the
    // only part of a redirect that identifies who inserted it.
    expect(workflow()).toMatch(/location:/i);
    expect(workflow()).toMatch(/redirected to/);
  });
});
