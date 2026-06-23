const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    headless: false,
    slowMo: 500
  });

  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 }
  });

  const page = await context.newPage();

  console.log('🚀 Logging in and navigating to dashboard...\n');

  try {
    // Navigate to localhost
    console.log('📍 Navigating to http://localhost:3000...');
    await page.goto('http://localhost:3000', { waitUntil: 'networkidle', timeout: 15000 });
    await page.waitForTimeout(2000);

    // Check if we need to login
    const hasLoginButton = await page.locator('text=כניסה').isVisible({ timeout: 2000 }).catch(() => false);

    if (hasLoginButton) {
      console.log('🔐 Clicking login button...');
      await page.click('text=כניסה');
      await page.waitForTimeout(1500);

      // Fill in credentials
      console.log('📝 Entering credentials...');
      const emailInput = page.locator('input[type="email"], input[name="email"]').first();
      const passwordInput = page.locator('input[type="password"], input[name="password"]').first();

      await emailInput.fill('motisegev1@gmail.com');
      await page.waitForTimeout(500);
      await passwordInput.fill('ms230982');
      await page.waitForTimeout(500);

      // Click login submit button
      console.log('🔑 Submitting login...');
      await page.click('button[type="submit"]');
      await page.waitForTimeout(5000);
    }

    // Now navigate to /app or dashboard route
    console.log('🏠 Navigating to dashboard...');

    // Try different approaches to get to dashboard
    const dashboardRoutes = [
      'http://localhost:3000/app',
      'http://localhost:3000/app/dashboard',
      'http://localhost:3000/dashboard'
    ];

    let foundDashboard = false;

    for (const route of dashboardRoutes) {
      try {
        await page.goto(route, { waitUntil: 'networkidle', timeout: 5000 });
        await page.waitForTimeout(2000);

        // Check if we see dashboard content
        const hasDashboardContent = await page.locator('[class*="dashboard"], [class*="Dashboard"]').isVisible({ timeout: 2000 }).catch(() => false);

        if (hasDashboardContent) {
          console.log(`✅ Found dashboard at: ${route}`);
          foundDashboard = true;
          break;
        }
      } catch (e) {
        console.log(`   Tried ${route} - not found`);
      }
    }

    if (!foundDashboard) {
      console.log('⚠️  Could not find dashboard route, capturing current page...');
    }

    // Wait for content to load
    await page.waitForTimeout(3000);

    // Set viewport
    console.log('📐 Setting viewport...');
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.waitForTimeout(1000);

    // Capture screenshot
    console.log('📸 Capturing screenshot...');

    // Try to capture the main content area
    const selectors = [
      '[class*="dashboard"]',
      '[class*="Dashboard"]',
      '[class*="DashboardContainer"]',
      'main',
      '[role="main"]',
      '.container',
      '#root > div > div > div'
    ];

    let captured = false;

    for (const selector of selectors) {
      try {
        const element = page.locator(selector).first();
        if (await element.isVisible({ timeout: 1000 })) {
          const box = await element.boundingBox();
          if (box && box.width > 800 && box.height > 400) {
            await element.screenshot({
              path: 'src/img/dashboardImg-new.png'
            });
            console.log(`✅ Captured element: ${selector}`);
            console.log(`   Size: ${Math.round(box.width)}x${Math.round(box.height)}px`);
            captured = true;
            break;
          }
        }
      } catch (e) {
        // Continue
      }
    }

    if (!captured) {
      console.log('📸 Capturing full page...');
      await page.screenshot({
        path: 'src/img/dashboardImg-new.png',
        fullPage: true
      });
    }

    const pageInfo = await page.evaluate(() => ({
      url: window.location.href,
      title: document.title
    }));

    console.log('\n✨ Screenshot saved!');
    console.log('📁 File: src/img/dashboardImg-new.png');
    console.log(`📄 Page: ${pageInfo.title}`);
    console.log(`🌐 URL: ${pageInfo.url}\n`);

  } catch (error) {
    console.error('\n❌ Error:', error.message);
  }

  console.log('Closing browser in 3 seconds...');
  await page.waitForTimeout(3000);
  await browser.close();
  process.exit(0);
})();
