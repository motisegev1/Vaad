const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  console.log('🚀 Testing Registry Page Responsiveness...\n');

  // Navigate to localhost first
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle', timeout: 10000 });
  await page.waitForTimeout(1000);

  // Try to find and click on registration/registry button
  console.log('🔍 Looking for registry/registration button...');

  // Try different possible selectors
  const possibleSelectors = [
    'text=הרשם',
    'text=הרשמה',
    'text=רישום',
    'text=הרשם עכשיו',
    'text=התחל עכשיו',
    'a:has-text("הרשם")',
    'button:has-text("הרשם")',
    '[href*="register"]',
    '[href*="registry"]'
  ];

  let foundRegistry = false;
  for (const selector of possibleSelectors) {
    try {
      const element = await page.locator(selector).first();
      if (await element.isVisible({ timeout: 2000 })) {
        console.log(`✅ Found element with selector: ${selector}`);
        await element.click();
        await page.waitForTimeout(1000);
        foundRegistry = true;
        break;
      }
    } catch (e) {
      // Try next selector
    }
  }

  if (!foundRegistry) {
    console.log('⚠️  Could not find registry button automatically');
    console.log('📸 Taking screenshots of current page instead...\n');
  } else {
    console.log('✅ Navigated to registry page\n');
  }

  // Test different viewport sizes
  const viewports = [
    { name: 'Desktop', width: 1200, height: 800 },
    { name: 'Tablet', width: 768, height: 1024 },
    { name: 'Mobile Large', width: 640, height: 900 },
    { name: 'Mobile', width: 375, height: 667 },
    { name: 'Mobile Small', width: 320, height: 568 }
  ];

  for (const viewport of viewports) {
    console.log(`📱 Testing ${viewport.name} (${viewport.width}x${viewport.height})...`);

    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height
    });

    // Wait a bit for resize and any animations
    await page.waitForTimeout(500);

    // Take screenshot
    const filename = `registry-${viewport.name.toLowerCase().replace(/\s+/g, '-')}.png`;
    await page.screenshot({
      path: filename,
      fullPage: true
    });

    console.log(`   ✅ Screenshot saved: ${filename}`);

    // Get some metrics if we can find the registry card
    const dimensions = await page.evaluate(() => {
      const card = document.querySelector('[class*="registryCard"]') ||
                   document.querySelector('[class*="Registry"]') ||
                   document.querySelector('form');
      if (card) {
        const rect = card.getBoundingClientRect();
        const styles = window.getComputedStyle(card);
        return {
          width: rect.width,
          height: rect.height,
          padding: styles.padding,
          visible: rect.width > 0 && rect.height > 0
        };
      }
      return null;
    });

    if (dimensions && dimensions.visible) {
      console.log(`   📏 Card: ${Math.round(dimensions.width)}px × ${Math.round(dimensions.height)}px`);
      console.log(`   📐 Padding: ${dimensions.padding}`);
    }

    console.log('');
  }

  console.log('✨ Testing complete!');
  console.log('\n📸 Screenshots have been saved to the project directory');
  console.log('💡 Open them to see how the registry page looks at different screen sizes\n');

  await browser.close();
})();
