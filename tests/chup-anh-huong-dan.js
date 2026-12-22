// Chụp lại toàn bộ ảnh của trang hướng dẫn (guide/*.webp) từ app hiện tại, dùng DỮ LIỆU MẪU, rồi sửa width/height trong huong-dan.html.
// Chạy sau khi đổi giao diện:  cd tests && node chup-anh-huong-dan.js   (cần npm ci + playwright install chromium, Python 3)
const { chromium, devices } = require('@playwright/test');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

// tên ảnh: [chuẩn bị (chạy trong app), phần tử bắt đầu, phần tử kết thúc, chừa mép (px)]
const SHOTS = {
  mau: [() => switchTab('quick_add'), '#sampleBanner', '#sampleBanner', 6],
  'so-tien': [() => { hideSample(); switchTab('quick_add'); document.getElementById('qaAmountInput').value = '55,000'; fitQaAmount(); }, '#qaAmountCard', '#qaCategoryGrid', 6],
  'ban-phim': [() => {}, '#qaKeypadCard', '#qaKeypadCard', 6],
  thang: [() => switchTab('cashflow'), '#cfPeriodToggle@card', '.hero:has(#cfNetCashflow)', 6],
  'muc-dich': [() => setCfBreakdownTab('purpose'), '#cfBdTabCat@card', '#cfPurposeBreakdown [data-cf-purpose="1"]', 6],
  'tao-loc': [() => {}, '#cfPurposeBreakdown [data-cf-purpose="3"]', '#cfCreateFilterBtn', 8],
  'dang-loc': [() => { const i = cfRenderedPurposes.findIndex((p) => p.label === 'Cà phê'); document.querySelector(`#cfPurposeBreakdown [data-cf-purpose="${i}"]`).click(); }, '#cfSortBtn', '#cfFilterSummary', 8],
  'dinh-ky': [() => { resetCfFilters(); openPlanModal(); }, '#recType', '#recSaveBtn', 12],
  'ngan-sach': [() => {}, '#catBudgetList > :nth-child(1)', '#catBudgetList > :nth-child(4)', 8],
  them: [() => { closeModal('planModal'); switchTab('portfolio'); }, '.hero:has(#pfNetWorth)', '.hero:has(#pfNetWorth)', 6],
  'tien-mat': [() => {}, '#pfAllocationBox@card', '#pfAllocationBox@card', 6],
  an: [() => { if (!hideAmounts) toggleHideAmounts(); document.getElementById('toastSlot').innerHTML = ''; }, '.hero:has(#pfNetWorth)', '.hero:has(#pfNetWorth)', 6],
  the: [() => { if (hideAmounts) toggleHideAmounts(); document.getElementById('toastSlot').innerHTML = ''; selectPfChannel('co_phieu'); store.assets.filter((a) => a.channel === 'co_phieu').forEach((a) => expandedAssetIds.add(a.id)); renderPortfolioTab(); }, '#pfAssetList > :nth-child(1)', '#pfAssetList button[onclick*="openSell"]', 12],
  'hieu-qua': [() => setPortfolioSubView('performance'), '#invWealthChartBox', '#invWealthChartBox', 6],
  'nhieu-ma': [() => { setPortfolioSubView('assets'); openBulkImportModal(); document.getElementById('biChannel').value = 'co_phieu'; biOnChannelChange(); }, '#biText', '#biText', 8],
  'doi-chieu': [() => { closeModal('bulkImportModal'); openReconcileModal(); document.getElementById('rcChannel').value = 'co_phieu'; rcOnChannelChange(); document.getElementById('rcText').value = 'FPT 1100 90909\nMWG 100 55500'; rcRender(); }, '#rcPreview', '#rcPreview', 8],
  'hoan-tac': [() => { closeModal('reconcileModal'); switchTab('cashflow'); window.scrollTo(0, 0); showToast('Đã xóa giao dịch', false, { label: 'Hoàn tác', fn() {} }); }, '#toastSlot > div', '#toastSlot > div', 10],
  'ghi-nhanh': [() => { document.getElementById('toastSlot').innerHTML = ''; [['an_uong', 'Cà phê', 35000, 6], ['di_chuyen', 'Gửi xe', 5000, 5], ['an_uong', 'Ăn trưa', 45000, 4]].forEach(([category, note, amount, n]) => { for (let i = 0; i < n; i++) store.transactions.push({ id: `mau_${note}_${i}`, date: getRealTodayISO(), hour: '08h', type: 'expense', category, amount, note }); }); switchTab('quick_add'); useQaQuick(0); }, '#qaQuickRow', '#qaAmountCard', 8]
};

(async () => {
  const server = spawn('python3', ['-m', 'http.server', '8771', '--directory', root], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1000));
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 1400 }, deviceScaleFactor: 2, serviceWorkers: 'block' })).newPage();
    page.on('pageerror', (e) => { throw e; });
    await page.route('**/*', (r) => (r.request().url().startsWith('http://localhost:8771/') ? r.continue() : r.abort()));
    await page.goto('http://localhost:8771/index.html');
    await page.waitForTimeout(3000);
    await page.evaluate(() => { document.documentElement.className = 'light'; window.hideSample = () => document.getElementById('sampleBanner').style.setProperty('display', 'none', 'important'); });
    let html = fs.readFileSync(path.join(root, 'huong-dan.html'), 'utf8');
    for (const [name, [prep, from, to, pad]] of Object.entries(SHOTS)) {
      await page.evaluate(prep);
      await page.waitForTimeout(400);
      const clip = await page.evaluate(([from, to, pad]) => {
        const get = (q) => { const [sel, up] = q.split('@'); const e = document.querySelector(sel); if (!e) throw new Error('Không thấy ' + sel); return up ? e.closest('.surface-card') : e; };
        const a = get(from); const b = get(to);
        const box = (a.closest('[id$="Modal"] .surface-card') || document.querySelector('main')).getBoundingClientRect();
        a.scrollIntoView({ block: 'center' });
        const inModal = a.closest('[id$="Modal"]'); const r1 = a.getBoundingClientRect(); const r2 = b.getBoundingClientRect();
        const x = inModal ? box.left + 6 : 10; const w = inModal ? box.width - 12 : 370;
        return { x, y: Math.max(0, r1.top - pad), width: w, height: r2.bottom - r1.top + pad * 2 };
      }, [from, to, pad]);
      const png = await page.screenshot({ clip });
      const out = await page.evaluate(async (b64) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
        return { data: c.toDataURL('image/webp', 0.84).split(',')[1], w: img.width, h: img.height };
      }, png.toString('base64'));
      fs.writeFileSync(path.join(root, 'guide', name + '.webp'), Buffer.from(out.data, 'base64'));
      html = html.replace(new RegExp(`(guide/${name}\\.webp" )width="\\d+" height="\\d+"`), `$1width="${out.w}" height="${out.h}"`);
      console.log(name, out.w, out.h);
    }
    fs.writeFileSync(path.join(root, 'huong-dan.html'), html);
  } finally { await browser.close(); server.kill(); }
})().catch((e) => { console.error(e); process.exit(1); });
