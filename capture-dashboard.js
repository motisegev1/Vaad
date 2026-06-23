const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 }
  });
  const page = await context.newPage();

  console.log('🚀 Capturing Dashboard Screenshot...\n');

  try {
    // Navigate to localhost
    await page.goto('http://localhost:3000', { waitUntil: 'networkidle', timeout: 15000 });
    await page.waitForTimeout(2000);

    // Check if already logged in by looking for dashboard elements
    const isDashboard = await page.locator('text=לוח בקרה').isVisible({ timeout: 3000 }).catch(() => false);

    if (!isDashboard) {
      console.log('📝 Not logged in, attempting to login...');

      // Try to find and click login button
      try {
        await page.click('text=כניסה', { timeout: 3000 });
        await page.waitForTimeout(1500);

        // Fill in demo credentials (you may need to adjust these)
        const emailInput = await page.locator('input[type="email"], input[name="email"]').first();
        const passwordInput = await page.locator('input[type="password"], input[name="password"]').first();

        if (await emailInput.isVisible({ timeout: 2000 })) {
          console.log('🔐 Entering demo credentials...');
          await emailInput.fill('demo@test.com');
          await passwordInput.fill('demo123');

          // Click login button
          await page.click('button[type="submit"]', { timeout: 3000 });
          await page.waitForTimeout(3000);
        }
      } catch (e) {
        console.log('⚠️  Could not auto-login. Please login manually in the browser window.');
        console.log('   Press Enter when ready to capture screenshot...');

        // Wait for user to login manually
        await new Promise(resolve => {
          process.stdin.once('data', () => resolve());
        });
      }
    } else {
      console.log('✅ Already logged in to dashboard');
    }

    // Wait for dashboard to load
    await page.waitForTimeout(2000);

    // Set optimal viewport for dashboard screenshot
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.waitForTimeout(500);

    // Try to find the dashboard/main content area
    const dashboardArea = await page.locator('[class*="dashboard"], [class*="Dashboard"], main, [role="main"]').first();

    let screenshotOptions;
    if (await dashboardArea.isVisible({ timeout: 2000 }).catch(() => false)) {
      console.log('📸 Capturing dashboard area...');
      screenshotOptions = {
        path: 'src/img/dashboardImg-new.png',
        clip: await dashboardArea.boundingBox()
      };
    } else {
      console.log('📸 Capturing full page...');
      screenshotOptions = {
        path: 'src/img/dashboardImg-new.png',
        fullPage: false
      };
    }

    await page.screenshot(screenshotOptions);

    console.log('\n✅ Screenshot saved to: src/img/dashboardImg-new.png');
    console.log('📝 Original image: src/img/dashboardImg.png');
    console.log('\n💡 Next steps:');
    console.log('   1. Review the new screenshot');
    console.log('   2. If satisfied, replace dashboardImg.png with dashboardImg-new.png');
    console.log('   3. Or I can do it for you automatically\n');

  } catch (error) {
    console.error('❌ Error:', error.message);
  }

  console.log('Press Enter to close browser...');
  await new Promise(resolve => {
    process.stdin.once('data', () => resolve());
  });

  await browser.close();
})();
