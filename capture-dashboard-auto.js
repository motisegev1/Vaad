const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    headless: false,
    slowMo: 500  // Slow down actions for visibility
  });

  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 }
  });

  const page = await context.newPage();

  console.log('🚀 Capturing Dashboard Screenshot with Playwright MCP...\n');

  try {
    // Navigate to localhost
    console.log('📍 Navigating to http://localhost:3000...');
    await page.goto('http://localhost:3000', { waitUntil: 'networkidle', timeout: 15000 });
    await page.waitForTimeout(2000);

    console.log('🔍 Checking current page state...');

    // Check if we see the dashboard or need to login
    const hasLoginButton = await page.locator('text=כניסה').isVisible({ timeout: 2000 }).catch(() => false);
    const hasDashboard = await page.locator('text=לוח בקרה').isVisible({ timeout: 2000 }).catch(() => false);

    if (hasDashboard) {
      console.log('✅ Already on dashboard page!');
    } else if (hasLoginButton) {
      console.log('🔐 Login page detected');
      console.log('\n⚠️  Please login manually in the browser window');
      console.log('⏳ Waiting 20 seconds for manual login...\n');

      // Wait 20 seconds for user to login
      await page.waitForTimeout(20000);

      // Check again if we're on dashboard
      const nowHasDashboard = await page.locator('text=לוח בקרה').isVisible({ timeout: 2000 }).catch(() => false);
      if (!nowHasDashboard) {
        console.log('❌ Still not on dashboard. Exiting...');
        await browser.close();
        return;
      }
      console.log('✅ Successfully logged in!');
    }

    // Wait for dashboard to fully load
    console.log('⏳ Waiting for dashboard to fully load...');
    await page.waitForTimeout(3000);

    // Set optimal viewport
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.waitForTimeout(500);

    console.log('📸 Capturing screenshot...');

    // Try different selectors for the dashboard main content
    let captured = false;

    // Method 1: Try to find main dashboard container
    const selectors = [
      '[class*="dashboard"]',
      '[class*="Dashboard"]',
      'main',
      '[role="main"]',
      '.container',
      '#root > div > div'
    ];

    for (const selector of selectors) {
      try {
        const element = page.locator(selector).first();
        if (await element.isVisible({ timeout: 1000 })) {
          const box = await element.boundingBox();
          if (box && box.width > 500 && box.height > 400) {
            await page.screenshot({
              path: 'src/img/dashboardImg-new.png',
              clip: box
            });
            console.log(`✅ Captured using selector: ${selector}`);
            captured = true;
            break;
          }
        }
      } catch (e) {
        // Try next selector
      }
    }

    // Method 2: If no specific element found, capture viewport
    if (!captured) {
      console.log('📸 Capturing viewport screenshot...');
      await page.screenshot({
        path: 'src/img/dashboardImg-new.png',
        fullPage: false
      });
      console.log('✅ Captured viewport screenshot');
    }

    console.log('\n✨ Screenshot saved successfully!');
    console.log('📁 Location: src/img/dashboardImg-new.png');
    console.log('\n📸 Screenshot details:');

    const stats = await page.evaluate(() => {
      return {
        url: window.location.href,
        title: document.title,
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight
        }
      };
    });

    console.log(`   URL: ${stats.url}`);
    console.log(`   Title: ${stats.title}`);
    console.log(`   Viewport: ${stats.viewport.width}x${stats.viewport.height}`);

    console.log('\n💡 Next steps:');
    console.log('   Review the screenshot and if satisfied, I can replace the old image.');

  } catch (error) {
    console.error('\n❌ Error occurred:', error.message);
  }

  console.log('\n🔚 Closing browser in 3 seconds...');
  await page.waitForTimeout(3000);
  await browser.close();

  console.log('✅ Done!');
  process.exit(0);
})();
