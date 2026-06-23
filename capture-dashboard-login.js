const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    headless: false,
    slowMo: 300
  });

  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 }
  });

  const page = await context.newPage();

  console.log('🚀 Logging in and capturing dashboard screenshot...\n');

  try {
    // Navigate to localhost
    console.log('📍 Navigating to http://localhost:3000...');
    await page.goto('http://localhost:3000', { waitUntil: 'networkidle', timeout: 15000 });
    await page.waitForTimeout(2000);

    // Check if we need to login
    const hasLoginButton = await page.locator('text=כניסה').isVisible({ timeout: 3000 }).catch(() => false);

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

      // Wait for navigation/login to complete
      console.log('⏳ Waiting for dashboard to load...');
      await page.waitForTimeout(4000);

      // Check if login was successful
      const hasDashboard = await page.locator('text=לוח בקרה').isVisible({ timeout: 5000 }).catch(() => false);

      if (!hasDashboard) {
        console.log('⚠️  Login might have failed or dashboard not detected');
        console.log('📸 Will capture current page anyway...');
      } else {
        console.log('✅ Successfully logged in to dashboard!');
      }
    } else {
      console.log('✅ Already logged in or on dashboard page');
    }

    // Wait for dashboard content to fully load
    await page.waitForTimeout(3000);

    // Set viewport for best screenshot
    console.log('📐 Setting optimal viewport...');
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.waitForTimeout(1000);

    // Capture screenshot
    console.log('📸 Capturing dashboard screenshot...');

    // Try to find the main dashboard content area
    let captured = false;

    const selectors = [
      '[class*="dashboard"]',
      '[class*="Dashboard"]',
      'main',
      '[role="main"]',
      '#root > div > div'
    ];

    for (const selector of selectors) {
      try {
        const element = page.locator(selector).first();
        if (await element.isVisible({ timeout: 1000 })) {
          const box = await element.boundingBox();
          if (box && box.width > 600 && box.height > 400) {
            await page.screenshot({
              path: 'src/img/dashboardImg-new.png',
              clip: box
            });
            console.log(`✅ Captured dashboard using selector: ${selector}`);
            console.log(`   Size: ${Math.round(box.width)}x${Math.round(box.height)}px`);
            captured = true;
            break;
          }
        }
      } catch (e) {
        // Continue to next selector
      }
    }

    // Fallback: capture full viewport
    if (!captured) {
      console.log('📸 Capturing full viewport...');
      await page.screenshot({
        path: 'src/img/dashboardImg-new.png',
        fullPage: false
      });
      console.log('✅ Captured viewport screenshot');
    }

    // Get page info
    const pageInfo = await page.evaluate(() => {
      return {
        url: window.location.href,
        title: document.title,
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight
        }
      };
    });

    console.log('\n✨ Screenshot saved successfully!');
    console.log('📁 Location: src/img/dashboardImg-new.png');
    console.log(`📄 Page: ${pageInfo.title}`);
    console.log(`🌐 URL: ${pageInfo.url}`);
    console.log(`📐 Size: ${pageInfo.viewport.width}x${pageInfo.viewport.height}px`);

  } catch (error) {
    console.error('\n❌ Error occurred:', error.message);
  }

  console.log('\n🔚 Closing browser in 3 seconds...');
  await page.waitForTimeout(3000);
  await browser.close();

  console.log('✅ Done!\n');
  process.exit(0);
})();
