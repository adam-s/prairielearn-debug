/**
 * Playwright journey helpers for the PrairieLearn debug harness.
 *
 * PL bugs are usually role-specific and timing-specific, so the primitives here
 * are: persona switching (dev-mode auth), render-gating (don't screenshot a
 * blank/500 and call it "fine"), numbered step screenshots, and a socket-safe
 * wait (PL keeps a socket.io connection open, so `networkidle` never fires).
 *
 * See reference/control-surfaces.md Part B for the surfaces these drive.
 */
import type { Page, BrowserContext, APIRequestContext } from '@playwright/test';

export type Persona = 'student' | 'instructor' | 'admin';

export interface JourneyOptions {
  baseUrl?: string; // default http://localhost:3001
  artifactsDir?: string; // where screenshots land
}

const DEFAULT_BASE = process.env.PL_BASE_URL ?? 'http://localhost:3001';
const DEFAULT_ARTIFACTS = process.env.PL_ARTIFACTS_DIR ?? '/tmp/prairielearn-debug/artifacts';

/**
 * Log in (dev) and set the effective persona.
 *
 * Empirically confirmed against a running PL (see reference/boot-and-state.md):
 * dev auth is NOT header-based. Two steps:
 *   1. visit `GET /pl/dev_login` — logs in as the config dev user (an ADMIN).
 *   2. set PL's effective-user cookies (`pl2_requested_*`) to view as a lower role.
 *
 * `admin` is the raw dev user (no emulation). `instructor`/`student` set the
 * course-role cookie. NOTE: the exact role *values* below still need live
 * Playwright verification within a course context — the mechanism (cookies) is
 * confirmed; the role strings are PL's documented roles and may need tuning.
 */
export async function setPersona(
  page: Page,
  context: BrowserContext,
  persona: Persona,
  opts: JourneyOptions = {},
): Promise<void> {
  const base = opts.baseUrl ?? DEFAULT_BASE;
  // 1. dev login (sets the session cookie as the dev admin user)
  await page.goto(base + '/pl/dev_login', { waitUntil: 'domcontentloaded' });

  // 2. effective-user emulation via cookies (admin = no emulation)
  const url = new URL(base);
  const cookie = (name: string, value: string) => ({
    name,
    value,
    domain: url.hostname,
    path: '/',
  });
  if (persona === 'admin') {
    await context.clearCookies({ name: 'pl2_requested_course_role' });
    return;
  }
  // PL course roles: None | Previewer | Viewer | Editor | Owner
  const courseRole = persona === 'instructor' ? 'Editor' : 'None';
  await context.addCookies([cookie('pl2_requested_course_role', courseRole)]);
}

export interface RenderResult {
  rendered: boolean;
  status: number | null;
  reason?: string;
}

/**
 * Navigate and verify the page actually rendered. Returns rendered:false (with
 * a reason) instead of silently capturing a broken page. Use the result to gate
 * screenshots and assertions.
 */
export async function gotoRendered(
  page: Page,
  path: string,
  opts: JourneyOptions = {},
): Promise<RenderResult> {
  const base = opts.baseUrl ?? DEFAULT_BASE;
  const url = path.startsWith('http') ? path : base + path;
  let status: number | null = null;
  try {
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded' });
    status = resp?.status() ?? null;
  } catch (e) {
    return { rendered: false, status, reason: `navigation error: ${String(e)}` };
  }
  if (status && status >= 400) {
    return { rendered: false, status, reason: `http ${status}` };
  }
  // socket.io keeps the connection open → networkidle never fires; settle DOM instead
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(400);
  // broken-state heuristics: PL error page, empty body
  const broken = await page.evaluate(() => {
    const text = document.body?.innerText ?? '';
    if (/Internal Server Error|Error ID|something went wrong/i.test(text)) return 'error page';
    if ((document.body?.children.length ?? 0) === 0) return 'empty body';
    return null;
  });
  if (broken) return { rendered: false, status, reason: broken };
  return { rendered: true, status };
}

let stepCounter = 0;
/** Numbered step screenshot into the artifacts dir: 01-..., 02-..., ... */
export async function shot(
  page: Page,
  name: string,
  opts: JourneyOptions = {},
): Promise<string> {
  const dir = opts.artifactsDir ?? DEFAULT_ARTIFACTS;
  stepCounter += 1;
  const n = String(stepCounter).padStart(2, '0');
  const file = `${dir}/${n}-${name}.png`;
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

/** Reset the step counter (call at the start of each journey variant). */
export function resetSteps(): void {
  stepCounter = 0;
}

/**
 * Access-gap probe: compare what the browser sees vs a direct API hit. Useful
 * for auth/CSRF/serialization bugs without UI noise. Returns both statuses.
 */
export async function accessGap(
  request: APIRequestContext,
  path: string,
  opts: JourneyOptions = {},
): Promise<{ status: number; body: string }> {
  const base = opts.baseUrl ?? DEFAULT_BASE;
  const resp = await request.get(path.startsWith('http') ? path : base + path);
  return { status: resp.status(), body: (await resp.text()).slice(0, 500) };
}
