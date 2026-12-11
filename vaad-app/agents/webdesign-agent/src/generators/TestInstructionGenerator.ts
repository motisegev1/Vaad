import { Diagnosis, TestInstruction, TestFailure } from '../types/index.js';

export class TestInstructionGenerator {
  /**
   * Generate test instructions for validating fixes
   */
  generateInstructions(diagnosis: Diagnosis, failures?: TestFailure[]): TestInstruction[] {
    const instructions: TestInstruction[] = [];

    // Always include manual testing
    instructions.push(this.generateManualTest(diagnosis, failures));

    // Add automated Playwright tests
    instructions.push(this.generatePlaywrightTest(diagnosis, failures));

    // Add React Testing Library tests
    instructions.push(this.generateRTLTest(diagnosis));

    // Add Jest snapshot test if relevant
    if (this.shouldAddSnapshotTest(diagnosis)) {
      instructions.push(this.generateSnapshotTest(diagnosis));
    }

    return instructions;
  }

  private generateManualTest(diagnosis: Diagnosis, failures?: TestFailure[]): TestInstruction {
    const testIds = diagnosis.related_test_ids.join(', ');
    const viewport = failures?.[0]?.test_id ? this.extractViewport(failures[0]) : '360x800';

    let description = '';

    switch (diagnosis.category) {
      case 'responsive_layout':
        description = `Open the application at ${viewport} viewport:\n`;
        description += `1. Resize browser to ${viewport}\n`;
        description += `2. Navigate through affected pages: ${testIds}\n`;
        description += `3. Verify all elements are visible and properly positioned\n`;
        description += `4. Check that no horizontal scrolling is required\n`;
        description += `5. Test at other breakpoints: 768x1024, 1920x1080`;
        break;

      case 'css_visibility':
        description = `Manual visibility check:\n`;
        description += `1. Open affected pages\n`;
        description += `2. Verify all interactive elements are visible\n`;
        description += `3. Check that hidden elements only hide when intended\n`;
        description += `4. Test with screen reader to ensure accessibility`;
        break;

      case 'z_index_stacking':
        description = `Z-index and layering check:\n`;
        description += `1. Open modal/dropdown/overlay components\n`;
        description += `2. Verify they appear above all other content\n`;
        description += `3. Check that backdrop/overlay blocks interaction with content below\n`;
        description += `4. Test clicking outside to dismiss`;
        break;

      case 'accessibility':
        description = `Accessibility verification:\n`;
        description += `1. Navigate affected components using only keyboard (Tab, Enter, Space)\n`;
        description += `2. Verify focus indicators are visible\n`;
        description += `3. Test with screen reader (NVDA/JAWS/VoiceOver)\n`;
        description += `4. Run axe DevTools or Lighthouse accessibility audit`;
        break;

      case 'component_state':
        description = `State and timing check:\n`;
        description += `1. Trigger the affected interaction multiple times\n`;
        description += `2. Test rapid repeated actions (button mashing)\n`;
        description += `3. Test with slow network (Chrome DevTools throttling)\n`;
        description += `4. Verify loading states appear and resolve correctly`;
        break;

      default:
        description = `Manual verification:\n`;
        description += `1. Test affected components: ${testIds}\n`;
        description += `2. Verify expected behavior\n`;
        description += `3. Check for console errors or warnings`;
    }

    return {
      type: 'manual',
      description,
      expected_outcome: 'All manual tests pass without visual regressions or errors.',
    };
  }

  private generatePlaywrightTest(diagnosis: Diagnosis, failures?: TestFailure[]): TestInstruction {
    const testId = diagnosis.related_test_ids[0] || 'new-test';
    const viewport = failures?.[0] ? this.extractViewport(failures[0]) : '360x800';
    const [width, height] = viewport.split('x').map(Number);

    let code = '';

    switch (diagnosis.category) {
      case 'responsive_layout':
        code = `// tests/responsive/${testId}.spec.ts
import { test, expect } from '@playwright/test';

test.describe('Responsive Layout - ${testId}', () => {
  test('should render correctly at ${viewport}', async ({ page }) => {
    await page.setViewportSize({ width: ${width}, height: ${height} });
    await page.goto('/');

    // Verify element is visible and within viewport
    const element = page.locator('[data-testid="target-element"]');
    await expect(element).toBeVisible();

    // Check bounding box is within viewport
    const box = await element.boundingBox();
    expect(box).toBeTruthy();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(${width});

    // No horizontal scroll
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(${width});
  });

  test('should work at multiple breakpoints', async ({ page }) => {
    const breakpoints = [
      { width: 375, height: 667 },
      { width: 768, height: 1024 },
      { width: 1920, height: 1080 }
    ];

    for (const viewport of breakpoints) {
      await page.setViewportSize(viewport);
      await page.goto('/');
      await expect(page.locator('[data-testid="target-element"]')).toBeVisible();
    }
  });
});`;
        break;

      case 'css_visibility':
        code = `// tests/visibility/${testId}.spec.ts
import { test, expect } from '@playwright/test';

test('element visibility - ${testId}', async ({ page }) => {
  await page.goto('/');

  const element = page.locator('[data-testid="target-element"]');

  // Element should be visible
  await expect(element).toBeVisible();

  // Element should have correct computed styles
  const opacity = await element.evaluate(el =>
    window.getComputedStyle(el).opacity
  );
  expect(parseFloat(opacity)).toBeGreaterThan(0);

  const display = await element.evaluate(el =>
    window.getComputedStyle(el).display
  );
  expect(display).not.toBe('none');
});`;
        break;

      case 'z_index_stacking':
        code = `// tests/stacking/${testId}.spec.ts
import { test, expect } from '@playwright/test';

test('z-index stacking - ${testId}', async ({ page }) => {
  await page.goto('/');

  // Open modal/dropdown
  await page.click('[data-testid="trigger-button"]');

  const modal = page.locator('[data-testid="modal"]');
  await expect(modal).toBeVisible();

  // Check z-index is high enough
  const zIndex = await modal.evaluate(el =>
    window.getComputedStyle(el).zIndex
  );
  expect(parseInt(zIndex)).toBeGreaterThan(100);

  // Verify it appears above other content
  const backdrop = page.locator('[data-testid="backdrop"]');
  await expect(backdrop).toBeVisible();
});`;
        break;

      case 'accessibility':
        code = `// tests/a11y/${testId}.spec.ts
import { test, expect } from '@playwright/test';

test('accessibility - ${testId}', async ({ page }) => {
  await page.goto('/');

  const button = page.locator('[data-testid="submit-button"]');

  // Keyboard navigation
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();

  // Activate with keyboard
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-testid="success-message"]')).toBeVisible();

  // Check ARIA attributes
  const ariaLabel = await button.getAttribute('aria-label');
  expect(ariaLabel).toBeTruthy();
  expect(ariaLabel).not.toBe('');
});`;
        break;

      default:
        code = `// tests/${testId}.spec.ts
import { test, expect } from '@playwright/test';

test('${testId}', async ({ page }) => {
  await page.goto('/');
  const element = page.locator('[data-testid="target-element"]');
  await expect(element).toBeVisible();
});`;
    }

    return {
      type: 'automated_playwright',
      description: `Playwright end-to-end test for ${diagnosis.category}`,
      code,
      expected_outcome: 'Playwright test passes without errors or timeouts.',
      file_path: `tests/${diagnosis.category}/${testId}.spec.ts`,
    };
  }

  private generateRTLTest(diagnosis: Diagnosis): TestInstruction {
    const componentName = diagnosis.affected_components[0] || 'Component';

    let code = '';

    switch (diagnosis.category) {
      case 'responsive_layout':
        code = `// src/components/${componentName}.test.tsx
import { render, screen } from '@testing-library/react';
import ${componentName} from './${componentName}';

describe('${componentName} - Responsive', () => {
  it('should render without horizontal overflow', () => {
    const { container } = render(<${componentName} />);
    const element = screen.getByTestId('target-element');

    expect(element).toBeInTheDocument();
    expect(element).toBeVisible();

    // Check that element doesn't exceed container width
    const elementWidth = element.getBoundingClientRect().width;
    const containerWidth = container.getBoundingClientRect().width;
    expect(elementWidth).toBeLessThanOrEqual(containerWidth);
  });

  it('should have responsive class applied', () => {
    render(<${componentName} />);
    const element = screen.getByTestId('target-element');
    expect(element).toHaveClass('responsive-container');
  });
});`;
        break;

      case 'accessibility':
        code = `// src/components/${componentName}.test.tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ${componentName} from './${componentName}';

describe('${componentName} - Accessibility', () => {
  it('should be keyboard accessible', async () => {
    const user = userEvent.setup();
    render(<${componentName} />);

    const button = screen.getByRole('button', { name: /submit/i });

    // Tab to button
    await user.tab();
    expect(button).toHaveFocus();

    // Activate with keyboard
    await user.keyboard('{Enter}');
    expect(screen.getByText(/success/i)).toBeInTheDocument();
  });

  it('should have proper ARIA attributes', () => {
    render(<${componentName} />);
    const button = screen.getByRole('button');

    expect(button).toHaveAttribute('aria-label');
    expect(button).not.toHaveAttribute('aria-hidden', 'true');
  });
});`;
        break;

      default:
        code = `// src/components/${componentName}.test.tsx
import { render, screen } from '@testing-library/react';
import ${componentName} from './${componentName}';

describe('${componentName}', () => {
  it('should render correctly', () => {
    render(<${componentName} />);
    expect(screen.getByTestId('target-element')).toBeInTheDocument();
  });
});`;
    }

    return {
      type: 'automated_rtl',
      description: `React Testing Library unit test for ${componentName}`,
      code,
      expected_outcome: 'RTL test passes with all assertions satisfied.',
      file_path: `src/components/${componentName}.test.tsx`,
    };
  }

  private generateSnapshotTest(diagnosis: Diagnosis): TestInstruction {
    const componentName = diagnosis.affected_components[0] || 'Component';

    const code = `// src/components/${componentName}.snapshot.test.tsx
import { render } from '@testing-library/react';
import ${componentName} from './${componentName}';

describe('${componentName} - Snapshot', () => {
  it('should match snapshot', () => {
    const { container } = render(<${componentName} />);
    expect(container.firstChild).toMatchSnapshot();
  });

  it('should match snapshot at mobile viewport', () => {
    // Mock window.innerWidth
    global.innerWidth = 375;
    global.dispatchEvent(new Event('resize'));

    const { container } = render(<${componentName} />);
    expect(container.firstChild).toMatchSnapshot();
  });
});`;

    return {
      type: 'automated_jest',
      description: `Jest snapshot test for ${componentName}`,
      code,
      expected_outcome: 'Snapshot test passes or creates new baseline snapshot.',
      file_path: `src/components/${componentName}.snapshot.test.tsx`,
    };
  }

  private shouldAddSnapshotTest(diagnosis: Diagnosis): boolean {
    return ['responsive_layout', 'styling_regression'].includes(diagnosis.category);
  }

  private extractViewport(failure: TestFailure): string {
    // Try to extract viewport from test_id or use default
    return '360x800';
  }
}
