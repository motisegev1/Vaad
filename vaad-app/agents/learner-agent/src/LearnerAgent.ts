import { chromium, Browser, BrowserContext, Page } from 'playwright';
import { CaptureUtility } from './utils/capture.js';
import {
  TestPlan,
  TestCase,
  TestStep,
  TestResult,
  TestFailure,
  RunOptions,
  Environment,
} from './types/index.js';
import * as fs from 'fs';
import * as path from 'path';

export class LearnerAgent {
  private browser?: Browser;
  private context?: BrowserContext;
  private page?: Page;
  private captureUtil?: CaptureUtility;

  private readonly DEFAULT_BREAKPOINTS = [
    { width: 360, height: 800 },
    { width: 420, height: 800 },
    { width: 768, height: 1024 },
    { width: 1366, height: 768 },
  ];

  constructor(private testPlan: TestPlan) {
    this.ensureDirectories();
  }

  private ensureDirectories(): void {
    const dirs = ['screenshots', 'reports', 'dom-snapshots'];
    dirs.forEach((dir) => {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    });
  }

  async initialize(headless: boolean = true): Promise<void> {
    this.browser = await chromium.launch({ headless });
    this.context = await this.browser.newContext();
  }

  async authenticate(auth: Environment['auth']): Promise<boolean> {
    if (!auth) return true;
    if (!auth.username || !auth.password) {
      console.error('❌ Authentication required but credentials not provided.');
      console.log('Please provide username and password in the environment configuration.');
      return false;
    }

    // This is a placeholder - actual implementation depends on auth mechanism
    console.log(`🔐 Authenticating as ${auth.username}...`);
    return true;
  }

  async runTests(): Promise<TestResult[]> {
    const results: TestResult[] = [];
    const options = this.testPlan.run_options || {};
    const maxRetries = options.retries || 2;

    if (!await this.authenticate(this.testPlan.environment.auth)) {
      throw new Error('Authentication failed or credentials missing');
    }

    for (const testCase of this.testPlan.test_cases) {
      console.log(`\n🧪 Running test: ${testCase.title} (${testCase.id})`);

      const viewports = testCase.viewport
        ? [testCase.viewport]
        : options.breakpoints || this.DEFAULT_BREAKPOINTS;

      for (const viewport of viewports) {
        const result = await this.runTestWithRetries(testCase, viewport, maxRetries, options);
        results.push(result);
      }
    }

    return results;
  }

  private async runTestWithRetries(
    testCase: TestCase,
    viewport: { width: number; height: number },
    maxRetries: number,
    options: RunOptions
  ): Promise<TestResult> {
    const failures: TestFailure[] = [];
    let attempts = 0;
    let lastError: Error | null = null;

    while (attempts <= maxRetries) {
      attempts++;
      console.log(`  Attempt ${attempts}/${maxRetries + 1} at ${viewport.width}x${viewport.height}...`);

      try {
        await this.setupPage(viewport);
        await this.executeTest(testCase, attempts, options);

        const duration = Date.now();
        console.log(`  ✅ PASSED`);

        return {
          test_id: testCase.id,
          title: testCase.title,
          status: 'pass',
          duration_ms: duration,
          attempts,
          viewport,
        };
      } catch (error) {
        lastError = error as Error;
        const failure = await this.captureFailure(testCase, error as Error, attempts);
        failures.push(failure);
        console.log(`  ❌ FAILED: ${(error as Error).message}`);
      } finally {
        await this.page?.close();
      }
    }

    const status = failures.length > 0 && failures.length < maxRetries + 1 ? 'intermittent' : 'fail';

    return {
      test_id: testCase.id,
      title: testCase.title,
      status,
      duration_ms: Date.now(),
      attempts,
      failures,
      viewport,
    };
  }

  private async setupPage(viewport: { width: number; height: number }): Promise<void> {
    if (!this.context) throw new Error('Browser context not initialized');

    this.page = await this.context.newPage();
    await this.page.setViewportSize(viewport);
    this.captureUtil = new CaptureUtility(this.page);
  }

  private async executeTest(testCase: TestCase, attempt: number, options: RunOptions): Promise<void> {
    if (!this.page) throw new Error('Page not initialized');

    const timeout = options.timeout_ms || 30000;

    for (let i = 0; i < testCase.steps.length; i++) {
      const step = testCase.steps[i];
      await this.executeStep(step, timeout);
    }
  }

  private async executeStep(step: TestStep, timeout: number): Promise<void> {
    if (!this.page) throw new Error('Page not initialized');

    switch (step.action) {
      case 'navigate':
        await this.page.goto(step.value || this.testPlan.environment.base_url, {
          timeout,
          waitUntil: 'networkidle',
        });
        break;

      case 'click':
        if (!step.selector) throw new Error('Selector required for click action');
        await this.page.click(step.selector, { timeout });
        break;

      case 'type':
        if (!step.selector || !step.value) throw new Error('Selector and value required for type action');
        await this.page.fill(step.selector, step.value, { timeout });
        break;

      case 'select':
        if (!step.selector || !step.value) throw new Error('Selector and value required for select action');
        await this.page.selectOption(step.selector, step.value, { timeout });
        break;

      case 'wait':
        await this.page.waitForTimeout(step.timeout || 1000);
        break;

      case 'screenshot':
        // Non-blocking screenshot for documentation
        break;

      case 'assertVisible':
        if (!step.selector) throw new Error('Selector required for assertVisible action');
        await this.page.waitForSelector(step.selector, { state: 'visible', timeout });
        break;

      case 'assertText':
        if (!step.selector || !step.expected) throw new Error('Selector and expected text required');
        const text = await this.page.textContent(step.selector, { timeout });
        if (text?.trim() !== step.expected) {
          throw new Error(`Expected text "${step.expected}" but got "${text}"`);
        }
        break;

      case 'assertStyle':
        if (!step.selector || !step.expected) throw new Error('Selector and expected styles required');
        const styles = await this.captureUtil?.captureComputedStyles(step.selector);
        const expectedStyles = step.expected as Record<string, string>;
        for (const [prop, value] of Object.entries(expectedStyles)) {
          if (styles?.[prop] !== value) {
            throw new Error(`Expected ${prop}="${value}" but got "${styles?.[prop]}"`);
          }
        }
        break;

      default:
        throw new Error(`Unknown action: ${step.action}`);
    }
  }

  private async captureFailure(testCase: TestCase, error: Error, attempt: number): Promise<TestFailure> {
    if (!this.captureUtil || !this.page) {
      throw new Error('Capture utility not initialized');
    }

    const stepIndex = 0; // Would need to track actual failing step
    const testId = testCase.id;

    const screenshotUrl = await this.captureUtil.captureFullScreenshot(testId, stepIndex);
    const domSnapshot = await this.captureUtil.captureDOMSnapshot();
    const consoleLogs = this.captureUtil.getConsoleLogs();
    const networkErrors = this.captureUtil.getNetworkErrors();

    // Save DOM snapshot
    const domPath = `dom-snapshots/${testId}_step${stepIndex}_${Date.now()}.html`;
    fs.writeFileSync(domPath, domSnapshot);

    return {
      test_id: testId,
      step_index: stepIndex,
      error_message: error.message,
      screenshot_url: screenshotUrl,
      dom_snapshot: domPath,
      console_logs: consoleLogs,
      network_errors: networkErrors,
      attempt,
      timestamp: new Date().toISOString(),
    };
  }

  async close(): Promise<void> {
    await this.context?.close();
    await this.browser?.close();
  }

  async detectReactInfo(): Promise<{ version?: string; bundleType?: string }> {
    if (!this.page) return {};

    try {
      const reactInfo = await this.page.evaluate(() => {
        // @ts-ignore
        const react = window.React;
        // @ts-ignore
        const reactDOM = window.ReactDOM;

        return {
          version: react?.version || reactDOM?.version || undefined,
          // Detection heuristics for bundle type
          bundleType:
            // @ts-ignore
            window.__NEXT_DATA__ ? 'Next' :
            // @ts-ignore
            window.__vite__ ? 'Vite' :
            'CRA'
        };
      });
      return reactInfo;
    } catch {
      return {};
    }
  }
}
