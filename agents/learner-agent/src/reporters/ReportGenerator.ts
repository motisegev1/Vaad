import { TestReport, TestResult, Environment, WebDesignAgentMessage } from '../types/index.js';
import * as fs from 'fs';
import * as os from 'os';

export class ReportGenerator {
  constructor(
    private results: TestResult[],
    private environment: Environment,
    private startTime: number
  ) {}

  generateReport(): TestReport {
    const endTime = Date.now();
    const passed = this.results.filter((r) => r.status === 'pass').length;
    const failed = this.results.filter((r) => r.status === 'fail').length;
    const intermittent = this.results.filter((r) => r.status === 'intermittent').length;

    return {
      summary: {
        total: this.results.length,
        passed,
        failed,
        intermittent,
        duration_ms: endTime - this.startTime,
        timestamp: new Date().toISOString(),
      },
      environment: this.environment,
      results: this.results,
      system_info: {
        playwright_version: this.getPlaywrightVersion(),
        browser_version: 'Chromium (latest)',
        os: `${os.platform()} ${os.release()}`,
      },
    };
  }

  saveReport(report: TestReport): string {
    const filename = `reports/report_${Date.now()}.json`;
    fs.writeFileSync(filename, JSON.stringify(report, null, 2));
    console.log(`\n📊 Report saved: ${filename}`);
    return filename;
  }

  generateHumanSummary(report: TestReport): string {
    const { summary } = report;
    const passRate = ((summary.passed / summary.total) * 100).toFixed(1);

    let lines: string[] = [];
    lines.push(`🎯 Test Run Complete: ${summary.passed}/${summary.total} passed (${passRate}%)`);

    if (summary.failed > 0) {
      lines.push(`❌ ${summary.failed} test(s) failed`);
    }

    if (summary.intermittent > 0) {
      lines.push(`⚠️  ${summary.intermittent} test(s) intermittent (flaky)`);
    }

    lines.push(`⏱️  Duration: ${(summary.duration_ms / 1000).toFixed(2)}s`);

    const failedTests = report.results.filter((r) => r.status === 'fail' || r.status === 'intermittent');
    if (failedTests.length > 0) {
      lines.push(`\nFailing tests:`);
      failedTests.forEach((test) => {
        const icon = test.status === 'intermittent' ? '⚠️' : '❌';
        lines.push(`  ${icon} ${test.test_id}: ${test.title}`);
        if (test.failures && test.failures.length > 0) {
          lines.push(`     └─ ${test.failures[0].error_message}`);
        }
      });
    }

    return lines.join('\n');
  }

  generateWebDesignAgentMessage(report: TestReport, reportUrl: string): WebDesignAgentMessage {
    const failedTests = report.results.filter((r) => r.status === 'fail' || r.status === 'intermittent');
    const screenshotUrls: string[] = [];
    const failingTestIds: string[] = [];

    failedTests.forEach((test) => {
      failingTestIds.push(test.test_id);
      test.failures?.forEach((failure) => {
        if (failure.screenshot_url) {
          screenshotUrls.push(failure.screenshot_url);
        }
      });
    });

    const hypothesis = this.generateHypothesis(failedTests);
    const priority = this.determinePriority(report);

    return {
      from: 'LearnerAgent',
      report_url: reportUrl,
      screenshot_urls: screenshotUrls,
      failing_test_ids: failingTestIds,
      hypothesis,
      priority,
      timestamp: new Date().toISOString(),
    };
  }

  saveWebDesignAgentMessage(message: WebDesignAgentMessage): string {
    const filename = `reports/message_to_webdesign_${Date.now()}.json`;
    fs.writeFileSync(filename, JSON.stringify(message, null, 2));
    console.log(`\n📨 WebDesignAgent message saved: ${filename}`);
    return filename;
  }

  private generateHypothesis(failedTests: TestResult[]): string {
    if (failedTests.length === 0) return 'All tests passed';

    const errorPatterns = new Map<string, number>();

    failedTests.forEach((test) => {
      test.failures?.forEach((failure) => {
        const msg = failure.error_message;
        // Group similar errors
        if (msg.includes('timeout') || msg.includes('Timeout')) {
          errorPatterns.set('timeout', (errorPatterns.get('timeout') || 0) + 1);
        } else if (msg.includes('not visible') || msg.includes('hidden')) {
          errorPatterns.set('visibility', (errorPatterns.get('visibility') || 0) + 1);
        } else if (msg.includes('selector') || msg.includes('not found')) {
          errorPatterns.set('missing_element', (errorPatterns.get('missing_element') || 0) + 1);
        } else if (msg.includes('text') || msg.includes('content')) {
          errorPatterns.set('content_mismatch', (errorPatterns.get('content_mismatch') || 0) + 1);
        } else if (msg.includes('style') || msg.includes('css')) {
          errorPatterns.set('styling_issue', (errorPatterns.get('styling_issue') || 0) + 1);
        } else {
          errorPatterns.set('other', (errorPatterns.get('other') || 0) + 1);
        }
      });
    });

    const topPattern = Array.from(errorPatterns.entries()).sort((a, b) => b[1] - a[1])[0];

    const hypothesisMap: Record<string, string> = {
      timeout: 'Performance or loading issues causing timeouts',
      visibility: 'Elements not properly displayed (CSS display/visibility issues)',
      missing_element: 'DOM structure changes or incorrect selectors',
      content_mismatch: 'Dynamic content or incorrect text rendering',
      styling_issue: 'CSS styling inconsistencies across viewports',
      other: 'Multiple unrelated issues detected',
    };

    return hypothesisMap[topPattern[0]] || 'Unknown failure pattern';
  }

  private determinePriority(report: TestReport): 'high' | 'medium' | 'low' {
    const { summary } = report;
    const failureRate = (summary.failed + summary.intermittent) / summary.total;

    if (failureRate > 0.3 || summary.failed > 5) return 'high';
    if (failureRate > 0.1 || summary.failed > 2) return 'medium';
    return 'low';
  }

  private getPlaywrightVersion(): string {
    try {
      const pkg = JSON.parse(fs.readFileSync('package.json', 'utf-8'));
      return pkg.dependencies?.playwright || pkg.devDependencies?.playwright || 'unknown';
    } catch {
      return 'unknown';
    }
  }

  printSummary(report: TestReport): void {
    console.log('\n' + '='.repeat(60));
    console.log(this.generateHumanSummary(report));
    console.log('='.repeat(60));
  }
}
