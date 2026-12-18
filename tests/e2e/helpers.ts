import { test as base, expect } from '@playwright/test';

export interface SliderInfo {
  readonly sliderBottom: number;
  readonly headlineBottom: number;
  readonly chartBottom: number;
}

export const test = base.extend<{
  setRangeValue: (selector: string, numericValue: number) => Promise<void>;
}>({
  setRangeValue: async ({ page }, use) => {
    await use(async (selector: string, numericValue: number) => {
      await page.locator(selector).evaluate((el, val) => {
        const input = el as HTMLInputElement;
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value',
        )?.set;
        setter?.call(input, String(val));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }, numericValue);
    });
  },
});

export { expect };
