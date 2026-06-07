import { test } from '@playwright/test';
import { setPersona, gotoRendered } from '@pldebug/dev-tools/journey';

test('probe-buttons', async ({ page, context }) => {
  await setPersona(page, context, 'instructor');
  const r = await gotoRendered(page, '/pl/course/1/question/121/preview');
  console.log('RENDERED=' + JSON.stringify(r));
  await page.waitForTimeout(2000);
  const info = await page.evaluate(() => {
    const forms = Array.from(document.querySelectorAll('form')).map((f) => ({
      cls: f.className,
      name: (f as HTMLFormElement).name,
      action: (f as HTMLFormElement).getAttribute('action'),
    }));
    const buttons = Array.from(document.querySelectorAll('button, input[type=submit]')).map((b) => ({
      tag: b.tagName,
      cls: (b as HTMLElement).className,
      txt: (b.textContent || '').trim().slice(0, 40),
      name: b.getAttribute('name'),
      val: b.getAttribute('value'),
      disabled: (b as HTMLButtonElement).disabled,
    }));
    return { url: location.href, forms, buttons };
  });
  console.log('PROBE=' + JSON.stringify(info, null, 2));
});
