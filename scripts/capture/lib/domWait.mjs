// Shared Playwright wait helper: state badges (grid-badge, story-caption, …) update client-side a tick after a
// console command's `ack`, so screenshots/recordings poll text content rather than trusting visibility alone.
export async function waitForTextMatch(page, testId, regex, timeoutMs = 8000) {
  const start = Date.now();
  const locator = page.getByTestId(testId).first();
  while (Date.now() - start < timeoutMs) {
    const text = (await locator.textContent().catch(() => null)) ?? '';
    if (regex.test(text)) return;
    await page.waitForTimeout(200);
  }
  throw new Error(`${testId} text never matched ${regex} (waited ${timeoutMs}ms)`);
}
