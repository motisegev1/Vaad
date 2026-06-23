const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    headless: false,
    slowMo: 300
  });

  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 }
  });

  const page = await context.newPage();

  console.log('🚀 Dashboard Screenshot Capture\n');
  console.log('📋 Opening browser...');
  console.log('📝 Please:');
  console.log('   1. Login with your credentials');
  console.log('   2. Navigate to the dashboard');
  console.log('   3. Wait - screenshot will be captured automatically in 30 seconds\n');

  try {
    // Navigate to the app
    console.log('📍 Navigating to http://localhost:3000/app/dashboard...');
    await page.goto('http://localhost:3000/app/dashboard', { timeout: 10000 }).catch(async () => {
      console.log('⚠️  Redirected, opening homepage...');
      await page.goto('http://localhost:3000', { timeout: 10000 });
    });

    // Wait 30 seconds for user to login and navigate
    console.log('\n⏰ Waiting 30 seconds for you to login and navigate to dashboard...');
    for (let i = 30; i > 0; i--) {
      process.stdout.write(`\r   ${i} seconds remaining...`);
      await page.waitForTimeout(1000);
    }
    console.log('\n');

    // Set viewport
    console.log('📐 Setting viewport...');
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.waitForTimeout(500);

    const currentUrl = page.url();
    console.log(`📍 Current URL: ${currentUrl}`);

    console.log('📸 Capturing screenshot...');

    // Try different selectors
    let captured = false;
    const selectors = [
      '[class*="Dashboard_container"]',
      '[class*="dashboard_container"]',
      '[class*="dashboardContainer"]',
      '[class*="dashboard"]',
      'main',
      '#root > div > div',
      '#root > div'
    ];

    for (const selector of selectors) {
      try {
        const element = page.locator(selector).first();
        if (await element.isVisible({ timeout: 1000 })) {
          const box = await element.boundingBox();
          if (box && box.width > 900) {
            await element.screenshot({
              path: 'src/img/dashboardImg-new.png'
            });
            console.log(`✅ Captured: ${selector}`);
            console.log(`   Size: ${Math.round(box.width)}x${Math.round(box.height)}px`);
            captured = true;
            break;
          }
        }
      } catch (e) {
        // Try next
      }
    }

    if (!captured) {
      console.log('📸 Capturing full page...');
      await page.screenshot({
        path: 'src/img/dashboardImg-new.png',
        fullPage: true
      });
      console.log('✅ Full page captured');
    }

    console.log('\n✨ Screenshot saved to: src/img/dashboardImg-new.png\n');

  } catch (error) {
    console.error('\n❌ Error:', error.message);
  }

  console.log('Closing in 3 seconds...');
  await page.waitForTimeout(3000);
  await browser.close();
  process.exit(0);
})();
