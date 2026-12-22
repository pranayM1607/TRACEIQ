import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {
  INSPECTOR_DIVIDER_WIDTH,
  INSPECTOR_MIN_WIDTH,
  GRAPH_MIN_WIDTH,
  KEYBOARD_RESIZE_STEP,
  computeInspectorBounds,
  getDefaultInspectorWidth,
  clampInspectorWidth,
} from '../src/utils/inspectorResize';

interface TestResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  durationMs: number;
  details: string;
}

async function runCase(
  results: TestResult[],
  id: string,
  name: string,
  fn: () => Promise<string> | string
) {
  const start = Date.now();
  try {
    const details = await fn();
    results.push({ id, name, status: 'PASS', durationMs: Date.now() - start, details });
    console.log(`[PASS] ${id}: ${name} (${Date.now() - start}ms) — ${details}`);
  } catch (err: any) {
    const msg = err?.message || String(err);
    results.push({ id, name, status: 'FAIL', durationMs: Date.now() - start, details: msg });
    console.error(`[FAIL] ${id}: ${name} — ${msg}`);
  }
}

async function main() {
  console.log('===================================================================');
  console.log('TRACEIQ PHASE 4: ADJUSTABLE ARCHITECTURE GRAPH INSPECTOR TEST SUITE');
  console.log('===================================================================\n');

  const results: TestResult[] = [];
  const baseUrl = process.env.TRACEIQ_TEST_URL || 'http://127.0.0.1:5173';

  // Unit & Constraint Model Tests
  await runCase(results, 'P4-UNIT', 'Constraint clamping & responsive narrow/wide math', () => {
    assert.equal(getDefaultInspectorWidth(1440), 384);
    assert.equal(getDefaultInspectorWidth(900), 320);

    const desktopBounds = computeInspectorBounds(1200);
    assert.equal(desktopBounds.isNarrow, false);
    assert.equal(desktopBounds.minInspector, INSPECTOR_MIN_WIDTH);
    assert.equal(desktopBounds.minGraph, GRAPH_MIN_WIDTH);
    assert.equal(desktopBounds.maxInspector, 1200 - INSPECTOR_MIN_WIDTH * 0 - GRAPH_MIN_WIDTH - INSPECTOR_DIVIDER_WIDTH);

    assert.equal(clampInspectorWidth(50, 1200), INSPECTOR_MIN_WIDTH);
    assert.equal(clampInspectorWidth(1100, 1200), 1200 - GRAPH_MIN_WIDTH - INSPECTOR_DIVIDER_WIDTH);

    const narrowBounds = computeInspectorBounds(640);
    assert.equal(narrowBounds.isNarrow, true);
    return 'Default, desktop min/max clamping, and narrow breakpoint math verified';
  });

  // Live Browser Interaction Tests
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    const runtimeErrors: string[] = [];
    page.on('pageerror', (e) => runtimeErrors.push(`PageError: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') runtimeErrors.push(`ConsoleError: ${m.text()}`);
    });

    await page.goto(`${baseUrl}/#/architecture`, { waitUntil: 'networkidle0', timeout: 30000 });
    await page.waitForSelector('.react-flow__node', { timeout: 15000 });
    await page.waitForSelector('[data-testid="inspector-resize-divider"]', { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 700));

    const getPaneRects = () =>
      page.evaluate(() => {
        const container = document.querySelector('[data-testid="architecture-split-container"]')?.getBoundingClientRect();
        const graph = document.querySelector('[data-testid="architecture-graph-pane"]')?.getBoundingClientRect();
        const divider = document.querySelector('[data-testid="inspector-resize-divider"]')?.getBoundingClientRect();
        const inspector = document.querySelector('[data-testid="architecture-inspector-pane"]')?.getBoundingClientRect();
        const aside = document.querySelector('[data-testid="architecture-inspector-pane"] aside')?.getBoundingClientRect();
        return {
          containerW: container ? Math.round(container.width) : 0,
          graphW: graph ? Math.round(graph.width) : 0,
          dividerW: divider ? Math.round(divider.width) : 0,
          dividerX: divider ? Math.round(divider.left + divider.width / 2) : 0,
          dividerY: divider ? Math.round(divider.top + divider.height / 2) : 0,
          inspectorW: inspector ? Math.round(inspector.width) : 0,
          asideW: aside ? Math.round(aside.width) : 0,
        };
      });

    // 1. Default graph/inspector dimensions
    let defaultInspectorW = 0;
    await runCase(results, 'P4-01', 'Default graph & inspector dimensions rendered cleanly', async () => {
      const r = await getPaneRects();
      defaultInspectorW = r.inspectorW;
      assert.equal(r.inspectorW, 384, `Expected default desktop inspector width 384px, got ${r.inspectorW}px`);
      assert.equal(r.asideW, r.inspectorW, 'Inspector <aside> must fill resized pane cleanly');
      assert.ok(r.graphW >= GRAPH_MIN_WIDTH, `Graph width ${r.graphW}px below min`);
      assert.ok(r.graphW + r.dividerW + r.inspectorW <= r.containerW + 1, 'Combined widths must not exceed container');
      return `container=${r.containerW}px, graph=${r.graphW}px, divider=${r.dividerW}px, inspector=${r.inspectorW}px`;
    });

    // Select a node and adjust zoom/pan first so state preservation across all drags is tested!
    await page.evaluate(() => {
      const node = document.querySelector('.react-flow__node') as HTMLElement | null;
      node?.click();
    });
    await new Promise((r) => setTimeout(r, 250));
    const zoomInBtn = await page.$('.react-flow__controls-zoomin');
    if (zoomInBtn) {
      await zoomInBtn.click();
      await zoomInBtn.click();
      await new Promise((r) => setTimeout(r, 250));
    }

    const readGraphState = () =>
      page.evaluate(() => {
        const vp = document.querySelector('.react-flow__viewport') as HTMLElement | null;
        const aside = document.querySelector('[data-testid="architecture-inspector-pane"] aside');
        const asideText = aside?.textContent || '';
        const selectedCount = document.querySelectorAll('.react-flow__node').length;
        return {
          transform: vp?.style.transform || '',
          asideHeader: asideText.slice(0, 120),
          selectedNodesRendered: selectedCount,
        };
      });

    const baselineState = await readGraphState();
    assert.ok(!baselineState.asideHeader.includes('No Component Selected'), 'Must have a selected component before resize tests');

    // Helper for real pointer drag on divider
    const dragDividerBy = async (deltaX: number) => {
      const r = await getPaneRects();
      await page.mouse.move(r.dividerX, r.dividerY);
      await page.mouse.down();
      await page.mouse.move(r.dividerX + deltaX, r.dividerY, { steps: 10 });
      await page.mouse.up();
      await new Promise((res) => setTimeout(res, 150));
      return getPaneRects();
    };

    // 2. Dragging divider left increases inspector width
    await runCase(results, 'P4-02', 'Dragging divider left widens inspector and narrows graph', async () => {
      const before = await getPaneRects();
      const after = await dragDividerBy(-140);
      assert.ok(after.inspectorW > before.inspectorW + 100, `Expected inspector width > ${before.inspectorW + 100}, got ${after.inspectorW}`);
      assert.ok(after.graphW < before.graphW, 'Expected graph width to shrink when dragging divider left');
      assert.ok(after.graphW + after.dividerW + after.inspectorW <= after.containerW + 1);
      return `inspector: ${before.inspectorW}px -> ${after.inspectorW}px, graph: ${before.graphW}px -> ${after.graphW}px`;
    });

    // 3. Dragging divider right increases graph width
    await runCase(results, 'P4-03', 'Dragging divider right widens graph and narrows inspector', async () => {
      const before = await getPaneRects();
      const after = await dragDividerBy(180);
      assert.ok(after.inspectorW < before.inspectorW - 100, `Expected inspector width to shrink from ${before.inspectorW}, got ${after.inspectorW}`);
      assert.ok(after.graphW > before.graphW, 'Expected graph width to increase when dragging divider right');
      return `inspector: ${before.inspectorW}px -> ${after.inspectorW}px, graph: ${before.graphW}px -> ${after.graphW}px`;
    });

    // 4. Inspector minimum-width enforcement
    await runCase(results, 'P4-04', 'Inspector minimum-width constraint enforced on extreme right drag', async () => {
      const after = await dragDividerBy(600);
      assert.equal(after.inspectorW, INSPECTOR_MIN_WIDTH, `Expected min inspector width ${INSPECTOR_MIN_WIDTH}px, got ${after.inspectorW}px`);
      const visible = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="architecture-inspector-pane"]') as HTMLElement | null;
        return !!el && el.offsetWidth >= 280 && el.offsetHeight > 200;
      });
      assert.ok(visible, 'Inspector must remain visible');
      return `Clamped at min inspector=${after.inspectorW}px; remains visible`;
    });

    // 5. Graph minimum-width enforcement
    await runCase(results, 'P4-05', 'Graph minimum-width constraint enforced on extreme left drag', async () => {
      const after = await dragDividerBy(-1200);
      assert.ok(after.graphW >= GRAPH_MIN_WIDTH, `Expected graph width >= ${GRAPH_MIN_WIDTH}px, got ${after.graphW}px`);
      assert.ok(after.graphW + after.dividerW + after.inspectorW <= after.containerW + 1);
      return `Clamped max inspector=${after.inspectorW}px while preserving graph=${after.graphW}px (>= ${GRAPH_MIN_WIDTH}px)`;
    });

    // 6. Pointer cleanup after releasing divider
    await runCase(results, 'P4-06', 'Pointer release cleans up listeners and body styles', async () => {
      const beforeMove = await getPaneRects();
      await page.mouse.move(beforeMove.dividerX - 200, beforeMove.dividerY);
      await page.mouse.move(beforeMove.dividerX + 200, beforeMove.dividerY);
      await new Promise((r) => setTimeout(r, 100));
      const afterMove = await getPaneRects();
      assert.equal(afterMove.inspectorW, beforeMove.inspectorW, 'Mouse move after pointerup must not resize panel');
      const bodyStyles = await page.evaluate(() => ({
        userSelect: document.body.style.userSelect,
        cursor: document.body.style.cursor,
      }));
      assert.equal(bodyStyles.userSelect, '', 'body.style.userSelect must be restored');
      assert.equal(bodyStyles.cursor, '', 'body.style.cursor must be restored');
      return 'No post-release drag leak; body userSelect/cursor restored';
    });

    // 7, 9, 10. Reset button restores default & preserves selection + zoom/pan
    await runCase(results, 'P4-07/09/10', 'Reset restores default width while preserving selection, zoom, and pan', async () => {
      const resetBtn = await page.$('[data-testid="reset-inspector-width"]');
      assert.ok(resetBtn, 'Reset width button must be present');
      await resetBtn.click();
      await new Promise((r) => setTimeout(r, 150));
      const afterReset = await getPaneRects();
      assert.equal(afterReset.inspectorW, defaultInspectorW, `Expected reset to ${defaultInspectorW}px, got ${afterReset.inspectorW}px`);

      const currentState = await readGraphState();
      assert.equal(currentState.transform, baselineState.transform, 'Graph zoom/pan transform must be preserved after resize & reset');
      assert.ok(!currentState.asideHeader.includes('No Component Selected'), 'Selected entity must remain open');
      return `Reset=${afterReset.inspectorW}px; transform preserved (${currentState.transform}); selection preserved`;
    });

    // 8. Keyboard resizing (ArrowLeft / ArrowRight / Enter reset)
    await runCase(results, 'P4-08', 'Keyboard resizing (ArrowLeft/ArrowRight/Shift/Enter) updates width & ARIA', async () => {
      await page.focus('[data-testid="inspector-resize-divider"]');
      await page.keyboard.press('ArrowLeft');
      await new Promise((r) => setTimeout(r, 100));
      let afterLeft = await getPaneRects();
      assert.equal(afterLeft.inspectorW, defaultInspectorW + KEYBOARD_RESIZE_STEP);

      const ariaNow = await page.$eval('[data-testid="inspector-resize-divider"]', (el) => el.getAttribute('aria-valuenow'));
      assert.equal(Number(ariaNow), afterLeft.inspectorW);

      await page.keyboard.down('Shift');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.up('Shift');
      await new Promise((r) => setTimeout(r, 100));
      const afterShiftRight = await getPaneRects();
      assert.equal(afterShiftRight.inspectorW, defaultInspectorW - KEYBOARD_RESIZE_STEP);

      await page.keyboard.press('Enter');
      await new Promise((r) => setTimeout(r, 100));
      const afterEnter = await getPaneRects();
      assert.equal(afterEnter.inspectorW, defaultInspectorW);
      return `ArrowLeft=${afterLeft.inspectorW}px, Shift+ArrowRight=${afterShiftRight.inspectorW}px, Enter reset=${afterEnter.inspectorW}px`;
    });

    // 11. Preservation of Execution-Flow state & current step across resize & reset
    await runCase(results, 'P4-11', 'Execution-flow state & active step preserved during resize & reset', async () => {
      const clickedTrace = await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Trace Execution Path')
        ) as HTMLButtonElement | undefined;
        if (!btn) return false;
        btn.click();
        return true;
      });
      assert.ok(clickedTrace, 'Trace Execution Path button not found');
      await new Promise((r) => setTimeout(r, 350));

      // Ensure an entry point with multiple steps is selected (e.g. first [API] or [SERVICE] option)
      await page.evaluate(() => {
        const sel = document.querySelector('select[aria-label="Execution Flow Entry Point"]') as HTMLSelectElement | null;
        if (sel && sel.options.length > 0) {
          const apiOpt = Array.from(sel.options).find((o) => o.text.includes('[API]')) || sel.options[0];
          sel.value = apiOpt.value;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      await new Promise((r) => setTimeout(r, 250));

      const nextClicked = await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('[data-testid="architecture-inspector-pane"] aside button')).find((b) =>
          b.textContent?.trim().startsWith('Next')
        ) as HTMLButtonElement | undefined;
        if (!btn || btn.disabled) return false;
        btn.click();
        return true;
      });
      assert.ok(nextClicked, 'Next step button must appear and be enabled in Execution Path Inspector');
      await new Promise((r) => setTimeout(r, 200));

      const readFlowBanner = () =>
        page.evaluate(() => {
          const sel = document.querySelector('select[aria-label="Execution Flow Entry Point"]') as HTMLSelectElement | null;
          const asideTxt = document.querySelector('[data-testid="architecture-inspector-pane"] aside')?.textContent || '';
          const stepMatch = asideTxt.match(/Step\s+\d+\s+of\s+\d+/);
          return { entryVal: sel?.value, stepTxt: stepMatch?.[0] || '' };
        });

      const beforeResizeFlow = await readFlowBanner();
      assert.ok(beforeResizeFlow.stepTxt.startsWith('Step 2 of '), `Expected Step 2 before resize, got "${beforeResizeFlow.stepTxt}"`);

      await dragDividerBy(-120);
      const midFlow = await readFlowBanner();
      assert.equal(midFlow.entryVal, beforeResizeFlow.entryVal, 'Flow entry point changed on resize');
      assert.equal(midFlow.stepTxt, beforeResizeFlow.stepTxt, 'Flow active step changed on resize');

      await page.evaluate(() => {
        const btn = document.querySelector('[data-testid="reset-inspector-width"]') as HTMLButtonElement | null;
        btn?.click();
      });
      await new Promise((r) => setTimeout(r, 150));
      const afterResetFlow = await readFlowBanner();
      assert.equal(afterResetFlow.entryVal, beforeResizeFlow.entryVal);
      assert.equal(afterResetFlow.stepTxt, beforeResizeFlow.stepTxt);
      return `Preserved entry=${afterResetFlow.entryVal} and "${afterResetFlow.stepTxt}" across resize & reset`;
    });

    // 12. Responsive behavior at narrower viewport width
    await runCase(results, 'P4-12', 'Responsive layout at narrow viewport keeps both panes accessible', async () => {
      await page.setViewport({ width: 640, height: 900 });
      await new Promise((r) => setTimeout(r, 300));
      const narrowRects = await page.evaluate(() => {
        const container = document.querySelector('[data-testid="architecture-split-container"]');
        const graph = document.querySelector('[data-testid="architecture-graph-pane"]')?.getBoundingClientRect();
        const inspector = document.querySelector('[data-testid="architecture-inspector-pane"]')?.getBoundingClientRect();
        const divider = document.querySelector('[data-testid="inspector-resize-divider"]');
        return {
          isCol: container?.className.includes('flex-col') || false,
          hasDivider: !!divider,
          graphH: graph ? Math.round(graph.height) : 0,
          inspectorW: inspector ? Math.round(inspector.width) : 0,
          inspectorH: inspector ? Math.round(inspector.height) : 0,
          containerW: container ? Math.round(container.getBoundingClientRect().width) : 0,
        };
      });
      assert.equal(narrowRects.isCol, true, 'Narrow viewport (<768px) must stack vertically');
      assert.equal(narrowRects.hasDivider, false, 'Horizontal drag divider hidden when vertically stacked');
      assert.ok(narrowRects.graphH >= 200, 'Graph pane remains usable vertically');
      assert.ok(narrowRects.inspectorH >= 200 && narrowRects.inspectorW <= narrowRects.containerW + 1, 'Inspector accessible full-width without overflow');

      await page.setViewport({ width: 1440, height: 900 });
      await new Promise((r) => setTimeout(r, 300));
      const restoredDivider = await page.$('[data-testid="inspector-resize-divider"]');
      assert.ok(restoredDivider, 'Horizontal drag divider must restore cleanly when returning to desktop width');
      return `Stacked cleanly at 640px (graphH=${narrowRects.graphH}px, inspectorH=${narrowRects.inspectorH}px) and restored at 1440px`;
    });

    assert.equal(runtimeErrors.length, 0, `Unexpected browser console/page errors: ${runtimeErrors.join(' | ')}`);
  } finally {
    await browser.close();
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log('\n===================================================================');
  console.log(`PHASE 4 RESIZABLE INSPECTOR SUMMARY: ${passed}/${results.length} PASSED, ${failed} FAILED`);
  console.log('===================================================================');

  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
