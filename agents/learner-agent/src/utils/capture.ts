import { Page, Locator } from 'playwright';
import { TestFailure, NetworkError } from '../types/index.js';

export class CaptureUtility {
  private consoleLogs: string[] = [];
  private networkErrors: NetworkError[] = [];

  constructor(private page: Page) {
    this.setupListeners();
  }

  private setupListeners(): void {
    this.page.on('console', (msg) => {
      const type = msg.type();
      const text = msg.text();
      this.consoleLogs.push(`[${type.toUpperCase()}] ${text}`);
    });

    this.page.on('requestfailed', (request) => {
      const failure = request.failure();
      this.networkErrors.push({
        url: request.url(),
        status: 0,
        method: request.method(),
        timestamp: new Date().toISOString(),
        error: failure?.errorText || 'Unknown error',
      });
    });

    this.page.on('response', (response) => {
      if (response.status() >= 400) {
        this.networkErrors.push({
          url: response.url(),
          status: response.status(),
          method: response.request().method(),
          timestamp: new Date().toISOString(),
        });
      }
    });
  }

  async captureFullScreenshot(testId: string, stepIndex: number): Promise<string> {
    const timestamp = Date.now();
    const filename = `screenshots/${testId}_step${stepIndex}_full_${timestamp}.png`;
    await this.page.screenshot({
      path: filename,
      fullPage: true,
    });
    return filename;
  }

  async captureElementScreenshot(
    selector: string,
    testId: string,
    stepIndex: number
  ): Promise<string | undefined> {
    try {
      const element = this.page.locator(selector);
      if (!(await element.isVisible())) {
        return undefined;
      }
      const timestamp = Date.now();
      const filename = `screenshots/${testId}_step${stepIndex}_element_${timestamp}.png`;
      await element.screenshot({ path: filename });
      return filename;
    } catch (error) {
      console.warn(`Could not capture element screenshot for ${selector}:`, error);
      return undefined;
    }
  }

  async captureDOMSnapshot(selector?: string): Promise<string> {
    if (selector) {
      try {
        const element = this.page.locator(selector);
        const html = await element.evaluate((el) => el.outerHTML);
        return html;
      } catch (error) {
        console.warn(`Could not capture DOM snapshot for ${selector}, capturing full document`);
      }
    }

    return await this.page.evaluate(() => document.documentElement.outerHTML);
  }

  async captureComputedStyles(selector: string): Promise<Record<string, string> | undefined> {
    try {
      const styles = await this.page.locator(selector).evaluate((el) => {
        const computed = window.getComputedStyle(el);
        const important = [
          'display',
          'visibility',
          'opacity',
          'position',
          'top',
          'left',
          'width',
          'height',
          'margin',
          'padding',
          'border',
          'background-color',
          'color',
          'font-size',
          'z-index',
          'overflow',
        ];
        const result: Record<string, string> = {};
        important.forEach((prop) => {
          result[prop] = computed.getPropertyValue(prop);
        });
        return result;
      });
      return styles;
    } catch (error) {
      console.warn(`Could not capture computed styles for ${selector}:`, error);
      return undefined;
    }
  }

  async captureBoundingBox(selector: string): Promise<{ x: number; y: number; width: number; height: number } | undefined> {
    try {
      const box = await this.page.locator(selector).boundingBox();
      return box || undefined;
    } catch (error) {
      console.warn(`Could not capture bounding box for ${selector}:`, error);
      return undefined;
    }
  }

  getConsoleLogs(): string[] {
    return [...this.consoleLogs];
  }

  getNetworkErrors(): NetworkError[] {
    return [...this.networkErrors];
  }

  clearLogs(): void {
    this.consoleLogs = [];
    this.networkErrors = [];
  }

  async redactPII(screenshotPath: string): Promise<void> {
    // Placeholder: In production, use image processing to blur sensitive areas
    // Could integrate with services like AWS Rekognition or local OCR + blur
    console.log(`PII redaction requested for ${screenshotPath} (not implemented)`);
  }
}
