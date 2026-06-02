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
 * Set the dev-mode persona. PL's dev login (NODE_ENV=development) accepts an
 * impersonated user via request headers; we set them on the context so every
 * navigation carries the role. Adjust uid/name to match your seeded users.
 */
export async function setPersona(
  context: BrowserContext,
  persona: Persona,
): Promise<void> {
  const map: Record<Persona, { uid: string; name: string; isAdmin?: boolean }> = {
    student: { uid: 'student@example.com', name: 'Dev Student' },
    instructor: { uid: 'instructor@example.com', name: 'Dev Instructor' },
    admin: { uid: 'admin@example.com', name: 'Dev Admin', isAdmin: true },
  };
  const u = map[persona];
  await context.setExtraHTTPHeaders({
    'X-Trust-Auth-Uid': u.uid,
    'X-Trust-Auth-Name': u.name,
    'X-Trust-Auth-Uin': '000',
    ...(u.isAdmin ? { 'X-Trust-Auth-Is-Administrator': 'true' } : {}),
  });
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
