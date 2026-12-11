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

  console.log('🚀 Full Dashboard Screenshot Capture\n');
  console.log('📋 Opening browser...');
  console.log('📝 You have 30 seconds to:');
  console.log('   1. Login with your credentials');
  console.log('   2. Navigate to the actual dashboard page with data\n');

  try {
    // Navigate to the app
    console.log('📍 Opening http://localhost:3000/app/dashboard...');
    await page.goto('http://localhost:3000/app/dashboard', { timeout: 10000 }).catch(async () => {
      console.log('⚠️  Redirected, opening homepage...');
      await page.goto('http://localhost:3000', { timeout: 10000 });
    });

    // Wait 30 seconds for user to login and navigate
    console.log('\n⏰ Waiting 30 seconds...');
    for (let i = 30; i > 0; i--) {
      process.stdout.write(`\r   ${i} seconds remaining...`);
      await page.waitForTimeout(1000);
    }
    console.log('\n');

    const currentUrl = page.url();
    console.log(`📍 Current URL: ${currentUrl}`);

    // Set viewport
    console.log('📐 Setting viewport to 1600x1000...');
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.waitForTimeout(1000);

    console.log('📸 Capturing full page screenshot...');

    // Capture the entire visible content
    await page.screenshot({
      path: 'src/img/dashboardImg-new.png',
      fullPage: true  // Capture entire scrollable page
    });

    // Get page dimensions
    const dimensions = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight
    }));

    console.log('✅ Full page screenshot captured!');
    console.log(`   Page size: ${dimensions.width}x${dimensions.height}px`);
    console.log(`   Viewport: ${dimensions.viewportWidth}x${dimensions.viewportHeight}px`);
    console.log('\n✨ Screenshot saved to: src/img/dashboardImg-new.png\n');

  } catch (error) {
    console.error('\n❌ Error:', error.message);
  }

  console.log('Closing browser in 3 seconds...');
  await page.waitForTimeout(3000);
  await browser.close();
  process.exit(0);
})();
