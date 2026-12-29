// Kiểm thử tự động MyFin — mỗi nhóm test ứng với một phần đã từng hỏng hoặc dễ hỏng.
// Khi CỐ Ý đổi cách tính, hãy cập nhật đáp án ở đây và ghi lại lý do.
const { test, expect } = require('@playwright/test');
const zlib = require('zlib');

// Tạo file .zip (nén deflate) chứa 1 file CSV — giống file Binance xuất ra
function makeZip(name, text) {
  const data = Buffer.from(text, 'utf8');
  const comp = zlib.deflateRawSync(data);
  const crc = zlib.crc32(data);
  const nameBuf = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26); local.writeUInt16LE(0, 28);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(comp.length, 20); central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(0, 42);
  const localPart = Buffer.concat([local, nameBuf, comp]);
  const centralPart = Buffer.concat([central, nameBuf]);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralPart.length, 12); eocd.writeUInt32LE(localPart.length, 16);
  return Buffer.concat([localPart, centralPart, eocd]);
}

// Mở app với mạng ngoài bị chặn (Firebase, API giá...) để test ổn định, không phụ thuộc Internet.
// prices: nếu truyền vào, giả lập Apps Script trả JSON giá này.
async function openApp(page, { prices = null, onPriceRequest = null } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('http://localhost:8765/')) return route.continue();
    if (prices && url.startsWith('https://script.google.com/')) {
      if (onPriceRequest) onPriceRequest(route.request());
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ ok: true, prices })
      });
    }
    return route.abort();
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof evaluateAsset === 'function' && typeof store === 'object');
  // Dữ liệu sạch cho mỗi test
  await page.evaluate(() => {
    autoPriceBusy = true;          // tắt lấy giá ngầm khi mở app trong lúc test (test nào cần sẽ bật lại)
    try { localStorage.removeItem(LIVE_PRICE_CACHE_KEY); localStorage.removeItem(AUTO_BACKUP_KEY); } catch (_) {}
    store.assets = [];
    store.transactions = [];
    store.salesHistory = [];
    store.customPriceApiUrl = '';
  });
  return errors;
}

// Hàm tạo ngày "n ngày trước hôm nay" (chạy trong trình duyệt)
const DATE_HELPER = `
  window.__d = (n) => { const x = new Date(DEFAULT_TODAY + 'T00:00:00'); x.setDate(x.getDate() - n);
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  window.__stock = (id, lots, dividends = [], price = 10000) => ({ id, name: id, ticker: id, channel: 'co_phieu', unit: 'CP', marketPrice: price, lots, dividends });
`;

test.describe('Khởi động', () => {
  test('mở app không có lỗi JavaScript', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => { renderAll(); renderPortfolioTab(); });
    await expect(page).toHaveTitle(/MyFin/);
    expect(errors).toEqual([]);
  });
});

test.describe('Giá vốn', () => {
  test('giá vốn gồm phí mua; thuế cổ tức không cộng vào giá vốn', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate((h) => {
      eval(h);
      const a = __stock('AAA', [{ id: 'l1', date: __d(100), quantity: 100, unitPrice: 20000, fee: 600 }],
        [{ id: 'v1', type: 'cash', date: __d(50), net: 9500, tax: 500 }]);
      store.assets = [a];
      const e = evaluateAsset(a);
      return { totalCost: e.totalCost, avgCost: e.avgCost };
    }, DATE_HELPER);
    expect(r.totalCost).toBe(2000600);
    expect(r.avgCost).toBeCloseTo(20006, 6);
  });
});

test.describe('Bán: giá vốn bình quân như TCBS', () => {
  const lots3 = `[
    { id: 'l1', date: __d(300), quantity: 100, unitPrice: 10000, fee: 0 },
    { id: 'l2', date: __d(200), quantity: 100, unitPrice: 12000, fee: 0 },
    { id: 'l3', date: __d(10), quantity: 100, unitPrice: 15000, fee: 0 }
  ]`;

  test('giá vốn bán = giá vốn TB × số lượng; số lượng trừ từ lần mua cũ nhất, vẫn tròn; không đụng lần mua sau ngày bán', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([h, l]) => {
      eval(h);
      const a = __stock('FPT', eval(l));
      store.assets = [a];
      const res = applySellCore(a, __d(50), 150, 'avg');
      const e = evaluateAsset(a);
      return { res, lots: a.lots.map((x) => ({ id: x.id, q: x.quantity, b: x.boughtQty })), adj: a.costAdjust, totalCost: e.totalCost, qty: e.totalQty };
    }, [DATE_HELPER, lots3]);
    expect(r.res.err).toBeFalsy();
    expect(r.res.costBasis).toBe(150 * 11000);                 // TB của 2 lần mua trước ngày bán = 11.000
    expect(r.lots).toEqual([{ id: 'l2', q: 50, b: 100 }, { id: 'l3', q: 100, b: undefined }]);
    expect(r.adj).toBe(-50000);
    expect(r.totalCost).toBe(50 * 11000 + 100 * 15000);        // phần còn giữ vẫn ở giá TB 11.000 + lần mua sau
    expect(r.qty).toBe(150);
  });

  test('bán nhiều lần: giá vốn TB của phần còn giữ không đổi sau mỗi lần bán', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([h, l]) => {
      eval(h);
      const a = __stock('FPT', eval(l).slice(0, 2));
      store.assets = [a];
      const c1 = applySellCore(a, __d(50), 30, 'avg').costBasis;
      const c2 = applySellCore(a, __d(40), 70, 'avg').costBasis;
      const e = evaluateAsset(a);
      const c3 = applySellCore(a, __d(30), 100, 'avg').costBasis;
      return { c1, c2, avgAfter: e.avgCost, c3, lotsLeft: a.lots.length, adj: a.costAdjust };
    }, [DATE_HELPER, lots3]);
    expect(r.c1).toBe(30 * 11000);
    expect(r.c2).toBe(70 * 11000);
    expect(r.avgAfter).toBeCloseTo(11000, 6);
    expect(r.c3).toBe(100 * 11000);
    expect(r.lotsLeft).toBe(0);
    expect(r.adj).toBe(0);
  });

  test('không cho bán nhiều hơn số đang giữ tại ngày bán', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate((h) => {
      eval(h);
      const a = __stock('FPT', [
        { id: 'l1', date: __d(300), quantity: 100, unitPrice: 10000, fee: 0 },
        { id: 'l2', date: __d(10), quantity: 100, unitPrice: 15000, fee: 0 }
      ]);
      store.assets = [a];
      const res = applySellCore(a, __d(50), 150, 'avg');
      return { err: res.err, total: a.lots.reduce((s, l) => s + l.quantity, 0) };
    }, DATE_HELPER);
    expect(r.err).toBeTruthy();
    expect(r.total).toBe(200);
  });

  test('dữ liệu cũ (bán kiểu FIFO) được tính lại một lần theo giá vốn bình quân, cập nhật Thu chi', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      // Trạng thái sau khi bán 150 kiểu FIFO cũ: hết lần mua 1, lần mua 2 còn 50
      const raw = {
        assets: [{ id: 'A1', name: 'FPT', ticker: 'FPT', channel: 'co_phieu', unit: 'CP', marketPrice: 13000, lots: [
          { id: 'l2', date: '2026-02-01', quantity: 50, boughtQty: 100, unitPrice: 12000, fee: 0 },
          { id: 'l3', date: '2026-06-01', quantity: 100, unitPrice: 15000, fee: 0 }
        ] }],
        salesHistory: [{ id: 's1', assetId: 'A1', channel: 'co_phieu', date: '2026-05-01', quantity: 150, costBasis: 1600000, sellTotal: 1950000, realizedPnL: 350000, txId: 't1' }],
        transactions: [{ id: 't1', date: '2026-05-01', type: 'income', category: 'dau_tu', amount: 350000, note: 'Chốt lời 150 CP FPT' }],
        wealthHistory: []
      };
      const m = migrateStoreIfNeeded(JSON.parse(JSON.stringify(raw)));
      const again = migrateStoreIfNeeded(JSON.parse(JSON.stringify(m)));
      store.assets = m.assets; store.salesHistory = m.salesHistory; store.transactions = m.transactions;
      const e = evaluateAsset(m.assets[0]);
      return {
        cost: m.salesHistory[0].costBasis, pnl: m.salesHistory[0].realizedPnL,
        tx: m.transactions.find((t) => t.id === 't1').amount, adj: m.assets[0].costAdjust,
        remaining: e.totalCost, flag: m.costMethod, stable: again.salesHistory[0].costBasis === m.salesHistory[0].costBasis && again.assets[0].costAdjust === m.assets[0].costAdjust
      };
    });
    expect(r.cost).toBe(1650000);       // 150 × 11.000
    expect(r.pnl).toBe(300000);
    expect(r.tx).toBe(300000);
    expect(r.adj).toBe(-50000);
    expect(r.remaining).toBe(50 * 11000 + 100 * 15000);
    expect(r.flag).toBe('avg_v1');
    expect(r.stable).toBe(true);        // chạy lại không tính lại lần nữa
  });
});

test.describe('Thuế cổ phiếu thưởng (trừ khi bán, như TCBS)', () => {
  const setupBonus = `
    store.assets = [__stock('FPT', [
      { id: 'l1', date: __d(300), quantity: 100, unitPrice: 10000, fee: 0 },
      { id: 'lb', date: __d(200), quantity: 10, unitPrice: 0, note: 'Cổ tức cổ phiếu' }
    ], [{ id: 'dv1', type: 'stock', date: __d(200), qty: 10, lotId: 'lb' }])];
    store.salesHistory = []; store.transactions = [];
  `;
  async function sellViaForm(page, qty, price, daysAgo) {
    return page.evaluate(async ([q, p, n]) => {
      openSellAssetModal('FPT');
      document.getElementById('sellQtyInput').value = String(q);
      document.getElementById('sellPriceInput').value = String(p);
      document.getElementById('sellFeePctInput').value = '0';
      const iso = __d(n);
      document.getElementById('sellDateInput').value = iso;
      document.getElementById('sellDateDisplay').value = iso.split('-').reverse().join('/');
      updateSellPreview();
      const preview = document.getElementById('sellPreviewBox').textContent;
      document.getElementById('sellAssetForm').requestSubmit();
      await new Promise((r) => setTimeout(r, 200));
      const s = store.salesHistory[0];
      return { preview, tax: s.bonusTax, taxQty: s.bonusTaxQty, cost: s.costBasis, total: s.sellTotal, pnl: s.realizedPnL };
    }, [qty, price, daysAgo]);
  }

  test('lần bán đầu sau khi nhận CP thưởng trừ 5% mệnh giá cho số CP thưởng; lần sau không trừ nữa', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(([h, s]) => { eval(h); eval(s); }, [DATE_HELPER, setupBonus]);
    const s1 = await sellViaForm(page, 20, 12000, 100);
    expect(s1.preview).toContain('Thuế CP thưởng');
    expect(s1.taxQty).toBe(10);
    expect(s1.tax).toBe(5000);                                  // 10 cp × 10.000 × 5%
    expect(s1.cost).toBe(Math.round(20 * (1000000 / 110) * 100) / 100);
    expect(s1.total).toBe(20 * 12000 - 5000);
    expect(s1.pnl).toBeCloseTo(s1.total - s1.cost, 2);         // lãi/lỗ đã chốt đã trừ thuế
    const s2 = await sellViaForm(page, 20, 12000, 50);
    expect(s2.taxQty).toBe(0);
    expect(s2.tax).toBe(0);
    expect(errors).toEqual([]);
  });

  test('giá bán thấp hơn mệnh giá thì tính thuế theo giá bán', async ({ page }) => {
    await openApp(page);
    await page.evaluate(([h, s]) => { eval(h); eval(s); }, [DATE_HELPER, setupBonus]);
    const s1 = await sellViaForm(page, 5, 6000, 100);
    expect(s1.taxQty).toBe(5);
    expect(s1.tax).toBe(5 * 6000 * 0.05);
  });

  test('nhận CP thưởng không còn cộng 500 đ/cp vào giá vốn (tránh trừ thuế hai lần)', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([h, s]) => {
      eval(h); eval(s);
      return { checkbox: !!document.getElementById('divReserveStockTaxCheck'), cost: evaluateAsset(store.assets[0]).totalCost };
    }, [DATE_HELPER, setupBonus]);
    expect(r.checkbox).toBe(false);
    expect(r.cost).toBe(1000000);
  });

  test('dữ liệu cũ: bỏ dự phòng 500 đ/cp, trừ thuế vào lần bán cũ, cập nhật Thu chi, chạy đúng một lần', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const raw = {
        costMethod: 'avg_v1',
        assets: [{ id: 'A1', name: 'FPT', ticker: 'FPT', channel: 'co_phieu', unit: 'CP', marketPrice: 12000, lots: [
          { id: 'l1', date: '2026-01-01', quantity: 80, boughtQty: 100, unitPrice: 10000 },
          { id: 'lb', date: '2026-03-01', quantity: 10, unitPrice: 500, note: 'Cổ tức cổ phiếu (dự phòng thuế 5%)' }
        ], dividends: [{ id: 'dv1', type: 'stock', date: '2026-03-01', qty: 10, lotId: 'lb' }] }],
        salesHistory: [{ id: 's1', assetId: 'A1', channel: 'co_phieu', date: '2026-04-01', quantity: 20, costBasis: 200000, sellFee: 0, sellTotal: 240000, realizedPnL: 40000, txId: 't1' }],
        transactions: [{ id: 't1', date: '2026-04-01', type: 'income', category: 'dau_tu', amount: 40000, note: 'Chốt lời 20 CP FPT' }],
        wealthHistory: []
      };
      const m = migrateStoreIfNeeded(JSON.parse(JSON.stringify(raw)));
      const again = migrateStoreIfNeeded(JSON.parse(JSON.stringify(m)));
      return {
        lotPrice: m.assets[0].lots.find((l) => l.id === 'lb').unitPrice,
        tax: m.salesHistory[0].bonusTax, total: m.salesHistory[0].sellTotal, pnl: m.salesHistory[0].realizedPnL,
        tx: m.transactions.find((t) => t.id === 't1').amount, flag: m.bonusTaxMethod,
        stable: again.salesHistory[0].sellTotal === m.salesHistory[0].sellTotal
      };
    });
    expect(r.lotPrice).toBe(0);
    expect(r.tax).toBe(5000);
    expect(r.total).toBe(235000);
    expect(r.pnl).toBe(35000);
    expect(r.tx).toBe(35000);
    expect(r.flag).toBe('on_sell_v1');
    expect(r.stable).toBe(true);
  });
});

test.describe('Hoàn tác lần bán', () => {
  const setup = `
    store.assets = [__stock('FPT', [
      { id: 'l1', date: __d(300), quantity: 100, unitPrice: 10000, fee: 300 },
      { id: 'l2', date: __d(200), quantity: 100, unitPrice: 12000, fee: 360 }
    ])];
    store.salesHistory = []; store.transactions = []; store.cashBalance = 1000000;
  `;
  async function sell(page, qty, daysAgo, lot = 'avg') {
    return page.evaluate(async ([q, n, lotMode]) => {
      openSellAssetModal('FPT');
      document.getElementById('sellLotSelect').value = lotMode;
      document.getElementById('sellQtyInput').value = String(q);
      document.getElementById('sellPriceInput').value = '13000';
      const iso = __d(n);
      document.getElementById('sellDateInput').value = iso;
      document.getElementById('sellDateDisplay').value = iso.split('-').reverse().join('/');
      document.getElementById('sellAddProceedsToCashCheck').checked = true;
      document.getElementById('sellAssetForm').requestSubmit();
      await new Promise((r) => setTimeout(r, 150));
      return store.salesHistory[0].id;
    }, [qty, daysAgo, lot]);
  }
  const snap = `(() => JSON.stringify({
    lots: store.assets[0].lots.map((l) => ({ id: l.id, q: l.quantity, f: l.fee, p: l.unitPrice, d: l.date })).sort((a, b) => a.id.localeCompare(b.id)),
    adj: Number(store.assets[0].costAdjust) || 0, cash: store.cashBalance, tx: store.transactions.length, sales: store.salesHistory.length,
    cost: evaluateAsset(store.assets[0]).totalCost }))()`;

  test('hoàn tác trả lại đúng như trước khi bán (cổ phiếu, phí, giá vốn, Thu chi, Tiền mặt)', async ({ page }) => {
    const errors = await openApp(page);
    const before = await page.evaluate(([h, s, sn]) => { eval(h); eval(s); return eval(sn); }, [DATE_HELPER, setup, snap]);
    const saleId = await sell(page, 150, 50);
    const mid = await page.evaluate((sn) => eval(sn), snap);
    expect(mid).not.toBe(before);
    const after = await page.evaluate(([id, sn]) => { const r = undoSaleCore(id); return { r, s: eval(sn) }; }, [saleId, snap]);
    expect(after.r.ok).toBe(true);
    expect(JSON.parse(after.s)).toEqual(JSON.parse(before));
    expect(errors).toEqual([]);
  });

  test('chỉ hoàn tác được lần bán gần nhất; nút chỉ hiện ở lần đó', async ({ page }) => {
    await openApp(page);
    await page.evaluate(([h, s]) => { eval(h); eval(s); }, [DATE_HELPER, setup]);
    const first = await sell(page, 30, 50);
    const second = await sell(page, 40, 20);
    const r = await page.evaluate(([a, b]) => ({
      older: undoSaleCore(a).err || '',
      buttons: (renderSalesListHtml(store.assets[0]).match(/promptUndoSale\(/g) || []).length,
      latest: getLatestSaleIdOfAsset('FPT') === b
    }), [first, second]);
    expect(r.older).toMatch(/gần nhất/);
    expect(r.buttons).toBe(1);
    expect(r.latest).toBe(true);
  });

  test('hoàn tác bán theo một lần mua cụ thể', async ({ page }) => {
    await openApp(page);
    const before = await page.evaluate(([h, s, sn]) => { eval(h); eval(s); return eval(sn); }, [DATE_HELPER, setup, snap]);
    const id = await sell(page, 100, 50, 'l2');
    const after = await page.evaluate(([i, sn]) => { undoSaleCore(i); return eval(sn); }, [id, snap]);
    expect(JSON.parse(after)).toEqual(JSON.parse(before));
  });

  test('lần bán cũ chưa có thông tin chi tiết: trả lại cổ phiếu theo giá vốn lúc bán, không đụng Tiền mặt', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate((h) => {
      eval(h);
      store.assets = [__stock('FPT', [{ id: 'l2', date: __d(200), quantity: 50, boughtQty: 100, unitPrice: 12000 }])];
      store.salesHistory = [{ id: 's1', assetId: 'FPT', channel: 'co_phieu', date: __d(50), quantity: 150, costBasis: 1650000, sellTotal: 1950000, realizedPnL: 300000, txId: 't1' }];
      store.transactions = [{ id: 't1', date: __d(50), type: 'income', category: 'dau_tu', amount: 300000, note: 'Chốt lời' }];
      store.cashBalance = 777;
      const res = undoSaleCore('s1');
      const e = evaluateAsset(store.assets[0]);
      return { res, qty: e.totalQty, cost: e.totalCost, cash: store.cashBalance, tx: store.transactions.length };
    }, DATE_HELPER);
    expect(r.res.ok).toBe(true);
    expect(r.res.hadCashInfo).toBe(false);
    expect(r.qty).toBe(200);
    expect(r.cost).toBe(50 * 12000 + 1650000);
    expect(r.cash).toBe(777);
    expect(r.tx).toBe(0);
  });

  test('database nhẹ: chỉ lần bán gần nhất mỗi mã giữ thông tin hoàn tác khi lưu', async ({ page }) => {
    await openApp(page);
    await page.evaluate(([h, s]) => { eval(h); eval(s); }, [DATE_HELPER, setup]);
    await sell(page, 30, 50);
    await sell(page, 40, 20);
    const r = await page.evaluate(() => compactStoreForSave(store).salesHistory.map((x) => Boolean(x.undo)));
    expect(r).toEqual([true, false]);
  });
});

test.describe('Tự sao lưu trên máy', () => {
  test('lưu bản sao trước khi app tính lại dữ liệu; không lưu trùng; tối đa 3 bản', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(async () => {
      const raw = { assets: [{ id: 'A', name: 'FPT', channel: 'co_phieu', unit: 'CP', lots: [] }], salesHistory: [], transactions: [], wealthHistory: [] };
      migrateStoreIfNeeded(JSON.parse(JSON.stringify(raw)));
      migrateStoreIfNeeded(JSON.parse(JSON.stringify(raw)));
      await backupQueue;
      const one = readAutoBackups().slice();
      const oneJson = await readAutoBackupJson(0);
      const migrated = migrateStoreIfNeeded(JSON.parse(JSON.stringify(raw)));
      migrateStoreIfNeeded(JSON.parse(JSON.stringify(migrated)));     // đã cập nhật rồi → không sao lưu
      await backupQueue;
      const stillOne = readAutoBackups().length;
      for (let i = 0; i < 5; i++) saveAutoBackup({ ...raw, transactions: [{ id: 't' + i }] }, 'x' + i);
      await backupQueue;
      return { n1: one.length, reason: one[0].reason, data: JSON.parse(oneJson).assets[0].id, stillOne, max: readAutoBackups().length, newest: readAutoBackups()[0].reason };
    });
    expect(r.n1).toBe(1);
    expect(r.reason).toMatch(/cập nhật cách tính/);
    expect(r.data).toBe('A');
    expect(r.stillOne).toBe(1);
    expect(r.max).toBe(3);
    expect(r.newest).toBe('x4');
  });

  test('lưu bản sao trước khi "Thay toàn bộ nhóm" và xóa toàn bộ; hiện trong Cài đặt', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(async () => {
      store.assets = [{ id: 'A', name: 'Cổ phiếu HPG', ticker: 'HPG', channel: 'co_phieu', unit: 'CP', marketPrice: 1, lots: [{ id: 'l', date: '2026-01-01', quantity: 10, unitPrice: 20000 }] }];
      openBulkImportModal();
      document.getElementById('biChannel').value = 'co_phieu';
      biOnChannelChange && biOnChannelChange();
      document.querySelector('input[name="biMode"][value="replace"]').checked = true;
      document.getElementById('biText').value = 'TCB; Mua; 100; 20000; 01/03/2026';
      biRender();
      await biSubmit();
      await new Promise((res) => setTimeout(res, 100));
      document.getElementById('confirmOkBtn')?.onclick && !document.getElementById('confirmModal').classList.contains('hidden') && document.getElementById('confirmOkBtn').onclick();
      await backupQueue;
      const afterReplace = readAutoBackups().map((b) => b.reason);
      promptClearAllData();
      document.getElementById('confirmOkBtn').onclick();
      openSettingsModal();
      await backupQueue;
      return { afterReplace, all: readAutoBackups().map((b) => b.reason), listed: document.querySelectorAll('#autoBackupList button').length };
    });
    expect(r.afterReplace.join('|')).toMatch(/thay toàn bộ nhóm/);
    expect(r.all[0]).toMatch(/xóa toàn bộ/);
    expect(r.listed).toBe(r.all.length);
    expect(errors).toEqual([]);
  });
});

test.describe('Nhập crypto từ file Binance', () => {
  const TRADES = [
    '"Date(UTC+7)","Pair","Side","Price","Executed","Amount","Fee"',
    '"2026-12-05 08:29:03","BTCUSDT","BUY","50,000.00","0.0005BTC","25USDT","0.0000005BTC"',
    '"2026-12-05 08:28:52","BTCUSDT","BUY","50,000.00","0.001BTC","50USDT","0.000001BTC"',
    '"2026-11-20 10:00:00","ETHUSDT","BUY","3,000","0.1ETH","300USDT","0.225USDT"',
    '"2026-11-21 09:00:00","ETHBTC","BUY","0.034","0.01ETH","0.00034BTC","0.00000034BTC"',
    '"2026-11-22 09:00:00","SOLFDUSD","BUY","200","1SOL","200FDUSD","0.00025BNB"',
    '"2026-11-25 10:00:00","ETHUSDT","SELL","3,200","0.05ETH","160USDT","0.16USDT"'
  ].join('\n');
  const P2P = [
    'Order Number,Order Type,Asset Type,Fiat Type,Total Price,Price,Quantity,Counterparty,Status,Created Time',
    '1,Buy,USDT,VND,"2,630,000","26,300",100,a,Completed,2026-11-01 10:00:00',
    '2,Buy,USDT,VND,"1,327,500","26,550",50,b,Completed,2026-11-10 10:00:00',
    '3,Sell,USDT,VND,"500,000","26,700",18.7,c,Completed,2026-11-12 10:00:00',
    '4,Buy,USDT,VND,"999,999","27,000",37,d,Cancelled,2026-11-13 10:00:00',
    '5,Buy,BTC,VND,"3,000,000","1,500,000,000",0.002,e,Completed,2026-12-05 19:53:00'
  ].join('\n');

  async function setup(page) {
    const errors = await openApp(page);
    await page.evaluate(() => { openBulkImportModal(); document.getElementById('biChannel').value = 'crypto'; biOnChannelChange(); });
    return errors;
  }

  test('đọc file .zip Binance + P2P: gộp lệnh theo ngày, trừ phí bằng coin, quy đổi theo giá P2P, bỏ cặp chưa hỗ trợ', async ({ page }) => {
    const errors = await setup(page);
    await page.setInputFiles('#biBnP2pFile', { name: 'p2p.csv', mimeType: 'text/csv', buffer: Buffer.from(P2P) });
    await page.waitForFunction(() => document.getElementById('biBnRate').value !== '');
    await page.setInputFiles('#biBnFile', { name: 'Spot_Trade_History.zip', mimeType: 'application/zip', buffer: makeZip('Spot Trade History.csv', TRADES) });
    await page.waitForFunction(() => biBinance && biBinance.trades.length > 0);
    const r = await page.evaluate(() => ({
      rate: document.getElementById('biBnRate').value,
      rows: biRows.map((x) => ({ k: x.kind, t: x.ticker, q: x.qty, p: Math.round(x.price), f: Math.round(x.feeAbs), d: x.date, err: x.err })),
      unsupported: biBinance.unsupported,
      status: document.getElementById('biBnStatus').textContent,
      btn: document.getElementById('biSubmit').disabled
    }));
    expect(r.rate).toBe('26,383');                     // (2.630.000 + 1.327.500) / 150 USDT, bỏ lệnh bán và lệnh hủy
    expect(r.unsupported).toEqual({ 'ETH/BTC': 1 });
    const rate = 26383;
    expect(r.rows).toEqual([
      { k: 'buy', t: 'ETH', q: 0.1, p: Math.round(3000 * rate), f: Math.round(0.225 * rate), d: '2026-11-20', err: '' },
      { k: 'buy', t: 'SOL', q: 1, p: Math.round(200 * rate), f: Math.round(200 * 0.00075 * rate), d: '2026-11-22', err: '' },
      { k: 'sell', t: 'ETH', q: 0.05, p: Math.round(3200 * rate), f: Math.round(0.16 * rate), d: '2026-11-25', err: '' },
      // Cùng ngày 05/12: 2 lệnh Spot (USDT, quy đổi) + 1 lệnh mua BTC trực tiếp bằng VND qua P2P -> gộp 1 dòng
      { k: 'buy', t: 'BTC', q: 0.0034985, p: Math.round((3000000 + 75 * rate) / 0.0034985), f: 0, d: '2026-12-05', err: '' }
    ]);
    expect(r.status).toMatch(/5 lệnh khớp → 4 dòng/);
    expect(r.status).toMatch(/BNB/);
    expect(r.status).toMatch(/1 lệnh mua\/bán coin trực tiếp bằng VND/);
    expect(r.btn).toBe(false);
    expect(errors).toEqual([]);
  });

  test('nhập vào danh mục: số lượng 8 số lẻ, đơn vị là mã coin, giá vốn gồm phí; nhập lại file cũ thì tự bỏ qua', async ({ page }) => {
    await setup(page);
    await page.evaluate(() => { document.getElementById('biBnRate').value = '26,000'; biBnRateManual = true; });
    await page.setInputFiles('#biBnFile', { name: 'a.zip', mimeType: 'application/zip', buffer: makeZip('a.csv', TRADES) });
    await page.waitForFunction(() => biBinance && biBinance.trades.length > 0);
    const r = await page.evaluate(async () => {
      await biSubmit();
      const btc = store.assets.find((a) => a.ticker === 'BTC');
      const eth = store.assets.find((a) => a.ticker === 'ETH');
      const eb = evaluateAsset(btc), ee = evaluateAsset(eth);
      openBulkImportModal(); document.getElementById('biChannel').value = 'crypto'; biOnChannelChange();
      return { btcQty: eb.totalQty, btcUnit: btc.unit, btcCost: eb.totalCost, ethQty: ee.totalQty, sales: store.salesHistory.length, synced: btc.bnSyncedAt };
    });
    expect(r.btcQty).toBe(0.0014985);
    expect(r.btcUnit).toBe('BTC');
    expect(r.btcCost).toBeCloseTo(75 * 26000, 0);
    expect(r.ethQty).toBe(0.05);
    expect(r.sales).toBe(1);
    expect(r.synced).toBe('2026-12-05 08:29:03');
    await page.evaluate(() => { document.getElementById('biBnRate').value = '26,000'; biBnRateManual = true; });
    await page.setInputFiles('#biBnFile', { name: 'a.zip', mimeType: 'application/zip', buffer: makeZip('a.csv', TRADES) });
    await page.waitForFunction(() => biBinance && biBinance.trades.length > 0);
    const again = await page.evaluate(() => ({ rows: biRows.length, skipped: biBinance.skipped, btn: document.getElementById('biSubmit').disabled }));
    expect(again).toEqual({ rows: 0, skipped: 5, btn: true });
  });

  test('định dạng cột khác (giờ UTC, cột Fee Coin riêng) và file .csv thường cũng đọc được', async ({ page }) => {
    await setup(page);
    await page.evaluate(() => { document.getElementById('biBnRate').value = '25,000'; biBnRateManual = true; });
    const csv = 'Date(UTC),Pair,Base Asset,Quote Asset,Type,Price,Amount,Total,Fee,Fee Coin\n2026-12-04 20:00:00,BTCUSDT,BTC,USDT,BUY,50000,0.002,100,0.1,USDT\n';
    await page.setInputFiles('#biBnFile', { name: 'trade.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.waitForFunction(() => biBinance && biBinance.trades.length > 0);
    const r = await page.evaluate(() => biRows.map((x) => ({ t: x.ticker, q: x.qty, d: x.date, f: x.feeAbs, p: x.price })));
    expect(r).toEqual([{ t: 'BTC', q: 0.002, d: '2026-12-05', f: 2500, p: 50000 * 25000 }]);
  });

  test('chỉ có file P2P: lệnh mua coin bằng VND nhập thẳng, không cần tỷ giá; mốc P2P riêng với Spot', async ({ page }) => {
    await setup(page);
    await page.route('https://api.coingecko.com/**', (r) => r.abort());
    const p2pOnly = 'Order Number,Order Type,Asset Type,Fiat Type,Total Price,Price,Quantity,Status,Created Time\n9,Buy,BTC,VND,"3,000,000","1,500,000,000",0.002,Completed,2026-12-05 19:53:00\n';
    await page.setInputFiles('#biBnP2pFile', { name: 'c2c.csv', mimeType: 'text/csv', buffer: Buffer.from(p2pOnly) });
    await page.waitForFunction(() => biBinance && biBinanceAllTrades().length > 0);
    const r = await page.evaluate(async () => {
      const rows = biRows.map((x) => ({ t: x.ticker, q: x.qty, p: Math.round(x.price), err: x.err, note: x.note }));
      await biSubmit();
      const btc = store.assets.find((a) => a.ticker === 'BTC');
      return { rows, cost: evaluateAsset(btc).totalCost, p2pMark: btc.bnP2pSyncedAt, spotMark: btc.bnSyncedAt || '' };
    });
    expect(r.rows).toEqual([{ t: 'BTC', q: 0.002, p: 1500000000, err: '', note: 'P2P' }]);
    expect(r.cost).toBeCloseTo(3000000, 0);
    expect(r.p2pMark).toBe('2026-12-05 19:53:00');
    expect(r.spotMark).toBe('');
  });

  test('P2P: phí Taker (tính bằng coin) bị trừ vào số coin nhận; lệnh hủy bị bỏ qua', async ({ page }) => {
    await setup(page);
    const csv = 'Order Number,Order Type,Asset,Fiat Type,Total Price,Price,Quantity,Exchange rate,Maker Fee,Taker Fee,Counterparty,Status,Created Time\n'
      + '1,Buy,USDT,VND,5000000,27000,185.2,,,0.07,x,Completed,2026-11-01 10:00:00\n'
      + '2,Buy,BTC,VND,2000000,2000000000,0.001,0,,0,y,System cancelled,2026-11-02 10:00:00\n'
      + '3,Buy,ETH,VND,1000000,50000000,0.02,,,0,z,Completed,2026-11-03 10:00:00\n';
    await page.setInputFiles('#biBnP2pFile', { name: 'c2c.zip', mimeType: 'application/zip', buffer: makeZip('Binance-C2C-Order-History.csv', csv) });
    await page.waitForFunction(() => biBinance && biBinance.p2p);
    const r = await page.evaluate(() => ({ rate: biBinance.p2p.rate, usdt: biBinance.p2p.usdt, rows: biRows.map((x) => [x.ticker, x.qty, Math.round(x.price), x.date]) }));
    expect(r.usdt).toBeCloseTo(185.13, 6);
    expect(r.rate).toBeCloseTo(5000000 / 185.13, 1);
    expect(r.rows).toEqual([['ETH', 0.02, 50000000, '2026-11-03']]);
  });

  test('chưa có tỷ giá thì báo cần nhập, không cho bấm Nhập', async ({ page }) => {
    await setup(page);
    await page.route('https://api.coingecko.com/**', (r) => r.abort());
    await page.setInputFiles('#biBnFile', { name: 'a.zip', mimeType: 'application/zip', buffer: makeZip('a.csv', TRADES) });
    await page.waitForFunction(() => biBinance && biBinance.trades.length > 0);
    const r = await page.evaluate(() => ({ err: biRows[0].err, btn: document.getElementById('biSubmit').disabled }));
    expect(r.err).toMatch(/tỷ giá/);
    expect(r.btn).toBe(true);
  });
});

test.describe('Số lượng crypto nhỏ', () => {
  test('giữ đủ 8 chữ số thập phân khi bán và hiển thị', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const a = { id: 'B', name: 'BTC', ticker: 'BTC', channel: 'crypto', unit: 'BTC', marketPrice: 1e9, lots: [{ id: 'l', date: '2026-01-01', quantity: 0.0014985, unitPrice: 1.1e9 }] };
      store.assets = [a];
      const res = applySellCore(a, '2026-06-01', 0.0005, 'avg');
      return { left: a.lots[0].quantity, shown: formatQty(a.lots[0].quantity), err: res.err || '' };
    });
    expect(r).toEqual({ left: 0.0009985, shown: '0.0009985', err: '' });
  });
});

test.describe('Nhóm lọc Thu chi', () => {
  test('dữ liệu thật không bị bù nhóm mẫu "Ăn nhà hàng"; nhóm mẫu cũ bị gỡ 1 lần; nhóm tự tạo giữ nguyên', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const base = { assets: [], transactions: [{ id: 't', date: '2026-01-01', type: 'expense', category: 'an_uong', amount: 1, note: 'x' }], salesHistory: [], wealthHistory: [] };
      const noFilters = migrateStoreIfNeeded(JSON.parse(JSON.stringify(base)));
      const sample = { id: 'sf_nha_hang', name: 'Ăn nhà hàng', kw: 'nha hang, lau, nuong, buffet' };
      const mine = { id: 'sf_x', name: 'Cà phê', kw: 'ca phe' };
      const withSample = migrateStoreIfNeeded({ ...JSON.parse(JSON.stringify(base)), savedFilters: [sample, mine] });
      const readded = migrateStoreIfNeeded({ ...withSample, savedFilters: [...withSample.savedFilters, { ...sample, kw: 'nha hang' }] });
      return { a: noFilters.savedFilters, b: withSample.savedFilters.map((f) => f.id), c: readded.savedFilters.map((f) => f.id), flag: withSample.sampleFilterCleaned };
    });
    expect(r.a).toEqual([]);
    expect(r.b).toEqual(['sf_x']);
    expect(r.c).toEqual(['sf_x', 'sf_nha_hang']);   // người dùng tự sửa / tạo lại thì không gỡ nữa
    expect(r.flag).toBe(true);
  });

  test('nhóm lọc tự tạo có nút ✎ để sửa / xóa ngay', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      store.savedFilters = [{ id: 'sf_x', name: 'Cà phê', kw: 'ca phe' }];
      store.transactions = [{ id: 't', date: DEFAULT_TODAY, type: 'expense', category: 'an_uong', amount: 30000, note: 'Cà phê sáng' }];
      switchTab('cashflow');
      setCfBreakdownTab('purpose');
      const btn = document.querySelector('#cfPurposeBreakdown button[title="Sửa / xóa nhóm lọc"]');
      if (btn) btn.click();
      // bấm ✎ chỉ mở form sửa, không bật lọc theo nhóm đó
      return { hasBtn: !!btn, formOpen: !document.getElementById('cfSavedFilterForm').classList.contains('hidden'), delVisible: !document.getElementById('cfSfDeleteBtn').classList.contains('hidden'), purpose: cfPurpose };
    });
    expect(r).toEqual({ hasBtn: true, formOpen: true, delVisible: true, purpose: '' });
  });
});

test.describe('Số cổ phiếu đang giữ vào một ngày', () => {
  test('tính cả phần đã bán sau ngày đó và bỏ phần mua sau ngày đó (dùng khi nhập cổ tức theo tiền/cổ phiếu)', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate((h) => {
      eval(h);
      const a = __stock('FPT', [
        { id: 'l1', date: __d(200), quantity: 280, boughtQty: 300, unitPrice: 60000, fee: 0 },
        { id: 'l2', date: __d(100), quantity: 30, unitPrice: 0, fee: 0 },
        { id: 'l3', date: __d(5), quantity: 10, unitPrice: 50000, fee: 0 }
      ]);
      store.assets = [a];
      store.salesHistory = [{ id: 's1', assetId: 'FPT', date: __d(30), quantity: 20 }];
      return { before: getQtyHeldOnDate(a, __d(50)), afterSale: getQtyHeldOnDate(a, __d(20)), today: getQtyHeldOnDate(a, __d(0)) };
    }, DATE_HELPER);
    expect(r.before).toBe(330);      // 300 + 30, chưa bán, chưa mua lần 3
    expect(r.afterSale).toBe(310);
    expect(r.today).toBe(320);
  });
});

test.describe('Cổ tức trong lãi/lỗ và lãi kép', () => {
  const setup = `
    const A = __stock('AAA', [{ id: 'a1', date: __d(365), quantity: 100, unitPrice: 10000, fee: 0 }],
      [{ id: 'v1', type: 'cash', date: __d(182), net: 5000 }]);
    const B = __stock('BBB', [{ id: 'b1', date: __d(400), quantity: 50, boughtQty: 100, unitPrice: 10000, fee: 0 }],
      [{ id: 'v2', type: 'cash', date: __d(100), net: 5000 }]);
    const C = __stock('CCC', [{ id: 'c1', date: __d(400), quantity: 50, boughtQty: 100, unitPrice: 10000, fee: 0 }],
      [{ id: 'v3', type: 'cash', date: __d(200), net: 10000 }]);
    const D = __stock('DDD', [], [{ id: 'v4', type: 'cash', date: __d(100), net: 3000 }]);
    store.assets = [A, B, C, D];
    store.salesHistory = [
      { id: 's1', assetId: 'BBB', channel: 'co_phieu', date: __d(300), quantity: 50, realizedPnL: 0 },
      { id: 's2', assetId: 'CCC', channel: 'co_phieu', date: __d(100), quantity: 50, realizedPnL: 0 },
      { id: 's3', assetId: 'DDD', channel: 'co_phieu', date: __d(50), quantity: 100, realizedPnL: 1000 }
    ];
  `;

  test('phần còn giữ + phần đã bán = đúng tổng cổ tức (không mất, không đếm hai lần)', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([h, s]) => {
      eval(h); eval(s);
      const out = {};
      store.assets.forEach((a) => {
        const e = evaluateAsset(a);
        out[a.id] = { held: e.divCash, sold: getSoldDividendParts(a).reduce((t, x) => t + x.amount, 0) };
      });
      return out;
    }, [DATE_HELPER, setup]);
    expect(r).toEqual({
      AAA: { held: 5000, sold: 0 },      // chưa bán
      BBB: { held: 5000, sold: 0 },      // bán TRƯỚC ngày nhận cổ tức
      CCC: { held: 5000, sold: 5000 },   // bán một nửa SAU ngày nhận cổ tức
      DDD: { held: 0, sold: 3000 }       // đã bán hết
    });
  });

  test('lãi/lỗ gồm cổ tức; giá trị tài sản không cộng cổ tức', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([h, s]) => {
      eval(h); eval(s);
      const e = evaluateAsset(store.assets[0]);
      return { pnl: e.pnl, pnlTotal: e.pnlTotal, roiTotal: e.roiTotal, totalVal: e.totalVal, cagr: e.cagr };
    }, [DATE_HELPER, setup]);
    expect(r.pnl).toBe(0);
    expect(r.pnlTotal).toBe(5000);
    expect(r.roiTotal).toBeCloseTo(0.5, 6);
    expect(r.totalVal).toBe(1000000);
    expect(r.cagr).toBeCloseTo(0.5, 1);
  });

  test('màn hình tổng: lãi/lỗ tạm tính và đã chốt đều gồm cổ tức', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(([h, s]) => {
      eval(h); eval(s);
      renderPortfolioTab();
      const g = (id) => document.getElementById(id).textContent;
      return { pnlLbl: g('pfTotalPnLLabel'), pnl: g('pfTotalPnL'), realLbl: g('pfRealizedLabel'), real: g('pfTotalRealizedPnL') };
    }, [DATE_HELPER, setup]);
    expect(r.pnlLbl).toBe('Lãi/lỗ (gồm cổ tức)');
    expect(r.pnl).toContain('15,000');
    expect(r.realLbl).toBe('Lãi/lỗ đã chốt (gồm cổ tức)');
    expect(r.real).toContain('9,000');   // 1.000 chốt lời + 8.000 cổ tức của phần đã bán
    expect(errors).toEqual([]);
  });

  test('lãi kép không có cổ tức giữ nguyên như cũ', async ({ page }) => {
    await openApp(page);
    const v = await page.evaluate(() => computeAnnualizedCagr([{ cost: 1000000, days: 365 }], 1100000));
    expect(v).toBeCloseTo(10, 3);
  });
});

test.describe('Nhập nhanh', () => {
  async function parse(page, text, ch = 'co_phieu') {
    return page.evaluate(([t, c]) => {
      openBulkImportModal();
      document.getElementById('biChannel').value = c;
      biOnChannelChange && biOnChannelChange();
      document.getElementById('biText').value = t;
      return biParse();
    }, [text, ch]);
  }

  test('đọc đúng Mua / Bán / Cổ tức / CP thưởng, giá < 1000 tự nhân 1000', async ({ page }) => {
    await openApp(page);
    const rows = await parse(page, [
      'FPT; Mua; 100; 62.7; 01/03/2026',
      'FPT; CP thưởng; 10; 22/09/2026',
      'FPT; Bán; 20; 53100; 04/11/2026',
      'FPT; Cổ tức; 294500; 30/11/2026'
    ].join('\n'));
    expect(rows.map((r) => [r.kind, r.ticker, r.qty, r.price, r.amount, r.date, r.err])).toEqual([
      ['buy', 'FPT', 100, 62700, NaN, '2026-03-01', ''],
      ['stock', 'FPT', 10, NaN, NaN, '2026-09-22', ''],
      ['sell', 'FPT', 20, 53100, NaN, '2026-11-04', ''],
      ['cash', 'FPT', NaN, NaN, 294500, '2026-11-30', '']
    ]);
  });

  test('báo lỗi khi bán nhiều hơn số đang giữ', async ({ page }) => {
    await openApp(page);
    const rows = await parse(page, 'HPG; Mua; 100; 20000; 01/03/2026\nHPG; Bán; 150; 25000; 01/04/2026');
    expect(rows[1].err).toMatch(/chỉ giữ/);
  });

  test('nhập xong: lần mua có phí mua theo %', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(async () => {
      openBulkImportModal();
      document.getElementById('biChannel').value = 'co_phieu';
      biOnChannelChange && biOnChannelChange();
      document.getElementById('biBuyFee').value = '0.03';
      document.getElementById('biText').value = 'TCB; Mua; 1000; 20000; 01/03/2026';
      biRender();
      await biSubmit();
      const a = store.assets.find((x) => x.ticker === 'TCB');
      return a ? { qty: a.lots[0].quantity, fee: a.lots[0].fee, note: a.lots[0].note || '' } : null;
    });
    expect(r).not.toBeNull();
    expect(r.qty).toBe(1000);
    expect(r.fee).toBeCloseTo(6000, 2);
    expect(r.note).not.toMatch(/Nhập nhanh/);
  });
});

test.describe('Lấy giá (Apps Script)', () => {
  test('dùng link mặc định, đọc data.prices, không gửi header (tránh CORS)', async ({ page }) => {
    let seen = null;
    await openApp(page, {
      prices: { FPT: 45100, SJC_MIENG: 130000000, PNJ_NHAN: 12480000 },
      onPriceRequest: (req) => { seen = req; }
    });
    const r = await page.evaluate(async () => {
      const assets = [
        { id: '1', channel: 'co_phieu', ticker: 'fpt' },
        { id: '2', channel: 'vang', ticker: 'SJC' },
        { id: '3', channel: 'vang', ticker: 'PNJ' },
        { id: '4', channel: 'co_phieu', ticker: 'ZZZ' }
      ];
      return { map: await fetchLiveQuotesForAssets(assets, (a) => a.ticker), builtin: BUILTIN_LIVE_PRICE_API };
    });
    expect(r.builtin).toMatch(/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/);
    expect(r.map).toEqual({ 1: 45100, 2: 130000000, 3: 12480000 });
    expect(seen).not.toBeNull();
    expect(seen.method()).toBe('GET');
    expect(seen.url()).toContain('stocks=');
    expect(Object.keys(seen.headers()).map((k) => k.toLowerCase())).not.toContain('content-type');
  });

  test('ô nhập tay ghi đè link mặc định', async ({ page }) => {
    let url = '';
    await openApp(page, { prices: { FPT: 1 }, onPriceRequest: (req) => { url = req.url(); } });
    await page.evaluate(async () => {
      store.customPriceApiUrl = 'https://script.google.com/macros/s/KHAC/exec';
      await fetchLiveQuotesForAssets([{ id: '1', channel: 'co_phieu', ticker: 'FPT' }], (a) => a.ticker);
    });
    expect(url).toContain('/macros/s/KHAC/exec?');
  });
});

test.describe('Tự lấy giá khi mở app (database nhẹ)', () => {
  test('quy tắc lấy lại: trong giờ giao dịch 30 phút/lần, ngoài giờ tối đa 1 lần/ngày + sau giờ đóng cửa', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const check = (nowStr, lastStr) => {
        if (lastStr) localStorage.setItem(LIVE_PRICE_CACHE_KEY, JSON.stringify({ at: new Date(lastStr).toISOString(), prices: {} }));
        else localStorage.removeItem(LIVE_PRICE_CACHE_KEY);
        return shouldAutoRefreshPrices(new Date(nowStr));
      };
      return [
        check('2026-12-02T10:00:00+07:00', null),                          // chưa lấy lần nào
        check('2026-12-02T10:00:00+07:00', '2026-12-02T09:45:00+07:00'),   // T4 trong giờ, mới 15 phút
        check('2026-12-02T10:00:00+07:00', '2026-12-02T09:20:00+07:00'),   // T4 trong giờ, đã 40 phút
        check('2026-12-02T20:00:00+07:00', '2026-12-02T15:10:00+07:00'),   // tối T4, đã lấy sau đóng cửa
        check('2026-12-02T20:00:00+07:00', '2026-12-02T14:00:00+07:00'),   // tối T4, chưa có giá đóng cửa
        check('2026-12-05T10:00:00+07:00', '2026-12-04T16:00:00+07:00'),   // T7, hôm qua đã lấy → lấy 1 lần hôm nay
        check('2026-12-05T18:00:00+07:00', '2026-12-05T10:00:00+07:00')    // T7, hôm nay đã lấy
      ];
    });
    expect(r).toEqual([true, false, true, false, true, true, false]);
  });

  test('giá tự động chỉ lưu trên máy, KHÔNG ghi lên database; không lấy lại khi còn mới', async ({ page }) => {
    let calls = 0;
    await page.clock.setFixedTime(new Date('2026-12-02T10:00:00+07:00'));
    await openApp(page, { prices: { FPT: 45100 }, onPriceRequest: () => { calls++; } });
    const r = await page.evaluate(async () => {
      let persisted = 0;
      const origPersist = window.persistStore;
      window.persistStore = (...a) => { persisted++; return origPersist(...a); };
      store.assets = [{ id: 'A', name: 'FPT', ticker: 'FPT', channel: 'co_phieu', unit: 'CP', marketPrice: 40000, lots: [{ id: 'l', date: '2026-01-01', quantity: 10, unitPrice: 40000 }] }];
      autoPriceBusy = false;
      await autoRefreshPrices();
      const first = { price: store.assets[0].marketPrice, cache: JSON.parse(localStorage.getItem(LIVE_PRICE_CACHE_KEY)).prices.A, local: JSON.parse(localStorage.getItem(LOCAL_VAULT_KEY)).assets[0].marketPrice };
      await autoRefreshPrices();
      window.persistStore = origPersist;
      return { first, persisted, pushTimer: cloudPushTimer };
    });
    expect(r.first).toEqual({ price: 45100, cache: 45100, local: 45100 });
    expect(r.persisted).toBe(0);
    expect(r.pushTimer).toBeNull();
    expect(calls).toBe(1);
  });

  test('dữ liệu đám mây mang giá cũ về thì vẫn giữ giá mới trên máy; tự sửa giá thì giá tay được ưu tiên', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      localStorage.setItem(LIVE_PRICE_CACHE_KEY, JSON.stringify({ at: new Date().toISOString(), prices: { A: 45100 } }));
      const remote = { assets: [{ id: 'A', name: 'FPT', ticker: 'FPT', channel: 'co_phieu', unit: 'CP', marketPrice: 40000, lots: [{ id: 'l', date: '2026-01-01', quantity: 10, unitPrice: 40000 }] }], transactions: [], salesHistory: [], wealthHistory: [] };
      window.onMyFinCloudUpdate(remote);
      const afterCloud = store.assets[0].marketPrice;
      openMarketPriceModal('A');
      document.getElementById('mpPriceInput').value = '50000';
      document.getElementById('marketPriceForm').requestSubmit();
      const cached = JSON.parse(localStorage.getItem(LIVE_PRICE_CACHE_KEY)).prices.A;
      window.onMyFinCloudUpdate({ ...remote, assets: [{ ...remote.assets[0], marketPrice: 50000 }] });
      return { afterCloud, cached: cached === undefined, manual: store.assets[0].marketPrice };
    });
    expect(r.afterCloud).toBe(45100);
    expect(r.cached).toBe(true);
    expect(r.manual).toBe(50000);
  });
});

test.describe('Tiết kiệm', () => {
  test('chỉ hiện "Quy ra lãi kép" khi khác lãi thực nhận', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const box = document.createElement('div');
      box.id = '__testBox';
      document.body.appendChild(box);
      renderSavingsYieldPreviewBox('__testBox', { rate: 6, termMonths: 12, payoutType: 'maturity', startDate: '2026-01-01' });
      const maturity = box.textContent;
      renderSavingsYieldPreviewBox('__testBox', { rate: 6, termMonths: 12, payoutType: 'monthly_anniv', startDate: '2026-01-01' });
      return { maturity, monthly: box.textContent };
    });
    expect(r.maturity).not.toContain('Quy ra lãi kép');
    expect(r.monthly).toContain('Quy ra lãi kép');
    expect(r.monthly).toContain('6.17');
  });
});

test.describe('Trang trí theo mùa (lịch âm tự tính)', () => {
  const cases = [
    ['2026-07-15', 'bday'],
    ['2027-04-01', 'bday'],
    ['2027-05-01', null],
    ['2026-12-24', 'xmas'],
    ['2026-12-26', 'xmas'],       // hết Noel
    ['2026-12-27', null],         // 27–28/12 để bình thường
    ['2026-12-28', null],
    ['2026-12-29', 'newyear'],    // Tết dương lịch 29/12 → 06/01
    ['2027-01-06', 'newyear'],
    ['2027-01-07', null],
    ['2026-11-19', 'mensday'],
    ['2026-11-20', null],
    ['2027-01-10', 'tet'],        // bắt đầu trang trí Tết
    ['2027-02-06', 'tet'],        // mùng 1 Tết Đinh Mùi
    ['2027-02-13', 'valentine'],  // Valentine sau mùng 3
    ['2028-02-04', 'tet'],        // mùng 10 Tết Mậu Thân (Tết 26/01/2028)
    ['2028-02-05', null],         // hết Tết
    ['2030-02-02', 'tet'],        // Tết 2030 theo lịch Việt Nam
    ['2026-09-25', 'trungthu'],   // Rằm tháng 8 năm 2026
    ['2026-10-31', 'halloween'],
    ['2026-03-15', null]
  ];
  for (const [day, season] of cases) {
    test(`${day} → ${season || 'không trang trí'}`, async ({ page }) => {
      await page.clock.setFixedTime(new Date(`${day}T09:00:00+07:00`));
      await openApp(page);
      const cls = await page.evaluate(() => ['bday', 'xmas', 'newyear', 'mensday', 'valentine', 'tet', 'halloween', 'trungthu']
        .filter((c) => document.documentElement.classList.contains(c)));
      expect(cls).toEqual(season ? [season] : []);
    });
  }

  test('ngày thường: cảnh nền theo giờ (sáng / trưa chiều / tối); dịp lễ thì không hiện cảnh theo giờ', async ({ page }) => {
    await openApp(page);
    expect(await page.evaluate(() => Array.from({ length: 24 }, (_, g) => window.__pickGio(g).slice(4)).join(' '))).toBe([...Array(5).fill('toi'), ...Array(6).fill('sang'), ...Array(7).fill('trua'), ...Array(6).fill('toi')].join(' '));
    const cls = async (iso) => { await page.clock.setFixedTime(new Date(iso)); await page.reload(); return page.evaluate(() => [...document.documentElement.classList].filter((c) => /^(gio|mua)/.test(c))); };
    expect(await cls('2026-06-10T07:00:00+07:00')).toEqual(['gio', 'gio-sang']);
    expect(await cls('2026-06-10T14:00:00+07:00')).toEqual(['gio', 'gio-trua']);
    expect(await cls('2026-06-10T23:00:00+07:00')).toEqual(['gio', 'gio-toi']);
    expect(await cls('2026-12-24T23:00:00+07:00')).toEqual(['mua']);
  });

  test('lời chúc Tết có đúng tên năm Can Chi', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-02-06T09:00:00+07:00'));
    await openApp(page);
    const g = await page.evaluate(() => window.__season);
    expect(g[0]).toBe('Chào xuân Đinh Mùi 2027');
  });

  test('100 năm tới (2026–2126): mỗi ngày đúng mùa, năm mới dương lịch đúng số năm, mỗi năm đủ các dịp', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const bad = []; const perYear = {};
      for (let d = new Date(2026, 0, 1); d.getFullYear() <= 2126; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
        const y = d.getFullYear(); const m = d.getMonth() + 1; const day = d.getDate();
        const [s, g] = window.__pickSeason(d);
        (perYear[y] = perYear[y] || {})[s] = ((perYear[y] || {})[s] || 0) + 1;
        const isNY = (m === 12 && day >= 29) || (m === 1 && day <= 6);
        if ((s === 'newyear') !== isNY) bad.push([y, m, day, s]);
        if (isNY && g[0] !== 'Happy New Year ' + (m === 12 ? y + 1 : y)) bad.push([y, m, day, g[0]]);
        const [,, who] = window.__pickSeason(d);
        if ((who === 'bday-nu') !== (m === 4) || (who === 'bday-nam') !== (m === 7) || (s === 'bday') !== (m === 4 || m === 7)) bad.push([y, m, day, s, who]);
        if ((s === 'mensday') !== (m === 11 && day === 19)) bad.push([y, m, day, s]);
        if ((s === 'xmas') !== (m === 12 && day <= 26)) bad.push([y, m, day, s]);
        if (s && (g.length !== 2 || !g[0])) bad.push([y, m, day, 'lời chúc']);
      }
      const years = Object.entries(perYear);
      return { bad: bad.slice(0, 5), years: years.length,
        ny: years.every(([, c]) => c.newyear === 9), men: years.every(([, c]) => c.mensday === 1),
        all: years.filter(([, c]) => !(c.tet >= 15 && c.trungthu >= 9 && c.halloween === 8 && c.bday === 61)).map(([y]) => y) };
    });
    expect(r).toEqual({ bad: [], years: 101, ny: true, men: true, all: [] });
  });
});

// ==================== ĐỒNG BỘ CLOUD (Firebase giả lập trong trình duyệt) ====================
// Thay 3 module Firebase bằng bản giả: các document "trên server" giữ trong window.__cloud.docs (theo id).
const FAKE_FB = {
  'firebase-app.js': 'export function initializeApp(){ return {}; }',
  'firebase-app-check.js': 'export function initializeAppCheck(){ return {}; } export class ReCaptchaEnterpriseProvider { constructor(){} }',
  'firebase-auth.js': `
    export function getAuth(){ return { currentUser: null }; }
    export function onAuthStateChanged(auth, cb){ window.__authCb = cb; setTimeout(() => cb(window.__fakeUser || null), 0); }
    export async function signOut(){ window.__signedOut = true; }
    export async function signInAnonymously(){} export async function signInWithCustomToken(){}
    export async function signInWithEmailAndPassword(){ return { user: window.__fakeUser }; }
    export async function createUserWithEmailAndPassword(){ return { user: window.__fakeUser }; }
    export async function sendPasswordResetEmail(){} export async function updatePassword(){}
    export async function reauthenticateWithCredential(){} export const EmailAuthProvider = { credential(){ return {}; } };
    export async function sendEmailVerification(){ window.__verifySent = true; }`,
  'firebase-firestore.js': `
    // Kho giả: vaults[uid][id] = document trong myfin_vault (docs = vault của u1), paths[đường dẫn] = document khác
    const srv = window.__cloud = window.__cloud || { docs: {}, writes: 0 };
    srv.vaults = srv.vaults || {}; srv.vaults.u1 = srv.docs; srv.paths = srv.paths || {};
    srv.listeners = [];
    const me = () => window.__fakeUser || {};
    const VAULT_RE = new RegExp('users/([^/]+)/myfin_vault(?:/([^/]+))?$');
    const parseVault = (path) => { const m = path.match(VAULT_RE); return m ? { uid: m[1], id: m[2] } : null; };
    const getRaw = (path) => { const v = parseVault(path); if (v && v.id) return (srv.vaults[v.uid] || {})[v.id]; return srv.paths[path]; };
    const setRaw = (path, d) => { const v = parseVault(path); if (v && v.id) { (srv.vaults[v.uid] = srv.vaults[v.uid] || {})[v.id] = d; return; } if (d === undefined) delete srv.paths[path]; else srv.paths[path] = d; };
    const delRaw = (path) => { const v = parseVault(path); if (v && v.id) { delete (srv.vaults[v.uid] || {})[v.id]; return; } delete srv.paths[path]; };
    // Giả lập Rules: vault của người khác chỉ được đọc/ghi khi có shares/{email} còn hạn (ghi cần role edit) và email đã xác minh
    const canVault = (uid, write) => {
      if (uid === me().uid) return true;
      const em = String(me().email || '').toLowerCase();
      const sh = srv.paths['artifacts/myfin-cloud-app/users/' + uid + '/shares/' + em];
      return Boolean(me().emailVerified && sh && sh.expiresAt.toMillis() > Date.now() && (!write || sh.role === 'edit'));
    };
    const deny = (path, write) => { if (srv.denyAll) return true; const v = parseVault(path); if (v) return !canVault(v.uid, write) || (srv.mainOnly && v.id && v.id !== 'main_state'); return false; };
    const permErr = () => Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
    const docSnap = (path) => { const d = getRaw(path); return { id: path.split('/').pop(), exists: () => !!d, data: () => d && { ...d }, metadata: { hasPendingWrites: false } }; };
    const colSnap = (path, w) => {
      const v = parseVault(path);
      const ids = v ? Object.keys(srv.vaults[v.uid] || {}) : Object.keys(srv.paths).filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/')).map((k) => k.slice(path.length + 1));
      let docs = ids.map((id) => docSnap(path + '/' + id));
      if (w) docs = docs.filter((d) => typeof d.data()[w[0]] === 'string' && d.data()[w[0]] > w[2]);
      if (v) (srv.sent = srv.sent || []).push(docs.map((d) => d.id).sort());   // các phần đã gửi về máy ở mỗi lần nghe
      return { metadata: { hasPendingWrites: false, fromCache: false }, docs };
    };
    const fire = (l) => { if (deny(l.path, false)) { l.err && l.err(permErr()); return; } l.cb(l.col ? colSnap(l.path, l.where) : docSnap(l.path)); };
    const notify = () => srv.listeners.slice().forEach(fire);
    window.__cloudNotify = notify;
    export class Timestamp { constructor(ms){ this.ms = ms; } toMillis(){ return this.ms; } toDate(){ return new Date(this.ms); } static fromDate(d){ return new Timestamp(d.getTime()); } static now(){ return new Timestamp(Date.now()); } }
    export function getFirestore(){ return {}; }
    export function doc(db, ...p){ return { path: p.join('/'), id: p[p.length - 1] }; }
    export function collection(db, ...p){ return { col: true, path: p.join('/') }; }
    export async function getDoc(r){ if (deny(r.path, false)) throw permErr(); return docSnap(r.path); }
    export async function getDocs(r){ if (deny(r.path, false)) throw permErr(); return colSnap(r.path); }
    export async function setDoc(r, d){ if (deny(r.path, true)) throw permErr(); setRaw(r.path, { ...d }); srv.writes++; setTimeout(notify, 0); }
    export function writeBatch(){
      const ops = [];
      return { set(r, d){ ops.push(['set', r, d]); }, delete(r){ ops.push(['del', r]); },
        async commit(){ if (ops.some((o) => deny(o[1].path, true))) throw permErr(); ops.forEach((o) => (o[0] === 'set' ? setRaw(o[1].path, { ...o[2] }) : delRaw(o[1].path))); srv.writes++; setTimeout(notify, 0); } };
    }
    export function where(f, op, v){ return [f, op, v]; }
    export function query(c, w){ return { ...c, where: w }; }
    export function onSnapshot(r, a1, a2, a3){
      const [cb, errCb] = typeof a1 === 'function' ? [a1, a2] : [a2, a3];
      if (srv.tempEmpty && r.col) setTimeout(() => cb({ metadata: { hasPendingWrites: false, fromCache: true }, docs: [] }), 0);
      if (parseVault(r.path) && ((r.col && srv.mainOnly) || srv.denyAll || (r.col && srv.denyColOnce))) { srv.denyColOnce = false; srv.denied = (srv.denied || 0) + 1; setTimeout(() => errCb && errCb(permErr()), 0); return () => {}; }
      const l = { col: !!r.col, path: r.path, where: r.where, cb, err: errCb };
      srv.listeners.push(l); setTimeout(() => fire(l), srv.tempEmpty ? 1500 : 0);
      return () => { srv.listeners = srv.listeners.filter((x) => x !== l); };
    }
    export async function runTransaction(db, fn){
      if (srv.offline) throw new Error('offline');
      const w = [];
      const res = await fn({ get: async (r) => { if (deny(r.path, false)) throw permErr(); return docSnap(r.path); }, set: (r, d) => { w.push([r, d]); } });
      if (w.some(([r]) => deny(r.path, true))) throw permErr();
      w.forEach(([r, d]) => { setRaw(r.path, { ...d }); srv.writes++; });
      if (w.length) setTimeout(notify, 0);
      return res;
    }`
};

async function openAppWithCloud(page, { cloudDocs = {}, cloudData = null, localData = null, base = null, dirty = false, mainOnly = false } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(({ cloudDocs, cloudData, localData, base, dirty, mainOnly }) => {
    if (sessionStorage.getItem('__inited')) return;
    sessionStorage.setItem('__inited', '1');
    window.__fakeUser = { uid: 'u1', email: 'a@b.c', isAnonymous: false };
    const docs = { ...cloudDocs };
    // cloudData = dữ liệu kiểu CŨ: cả kho (kèm Thu chi) nằm trong 1 document main_state
    if (cloudData) docs.main_state = { serialized: JSON.stringify(cloudData), updatedAt: '2026-01-01T00:00:00.000Z' };
    window.__cloud = { docs, writes: 0, mainOnly };
    localStorage.clear();
    if (localData) localStorage.setItem('myfin_local_vault_v2', JSON.stringify(localData));
    if (base) localStorage.setItem('myfin_sync_base_v1', JSON.stringify(base));
    if (dirty) localStorage.setItem('myfin_sync_dirty_v1', '1');
  }, { cloudDocs, cloudData, localData, base, dirty, mainOnly });
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('http://localhost:8765/')) return route.continue();
    const m = url.match(/firebasejs\/[^/]+\/(firebase-[a-z-]+\.js)$/);
    if (m && FAKE_FB[m[1]]) return route.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_FB[m[1]] });
    return route.abort();
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof store === 'object' && typeof window.pushMyFinCloudVault === 'function');
  await page.evaluate(() => { autoPriceBusy = true; });
  return errors;
}

const FLAGS = { costMethod: 'avg_v1', bonusTaxMethod: 'on_sell_v1', sampleFilterCleaned: true };
const TX_ID = 'tx_1796000000000_ab';
const mkTx = (note, date = '2026-11-01', id = TX_ID) => ({ id, date, type: 'expense', category: 'khac', amount: 1000, note });
const mkData = (note) => ({ ...FLAGS, assets: [], salesHistory: [], transactions: [mkTx(note)] });
// Đọc Thu chi trên "Cloud" theo cách app ghép lại: các document tx_YYYY + phần còn trong main_state
const cloudTxs = (page) => page.evaluate(() => {
  const d = window.__cloud.docs; const out = [];
  Object.keys(d).filter((k) => /^tx_/.test(k)).forEach((k) => JSON.parse(d[k].serialized).forEach((t) => out.push(t)));
  if (d.main_state) (JSON.parse(d.main_state.serialized).transactions || []).forEach((t) => { if (!out.some((x) => x.id === t.id)) out.push(t); });
  return out;
});
const cloudNote = async (page) => ((await cloudTxs(page)).find((t) => t.id === 'tx_1796000000000_ab') || {}).note;
const waitCloudNote = (page, note) => page.waitForFunction((note) => {
  const d = window.__cloud.docs;
  return Object.keys(d).some((k) => /^tx_/.test(k) && JSON.parse(d[k].serialized).some((t) => t.id === 'tx_1796000000000_ab' && t.note === note));
}, note);

test.describe('Đồng bộ Cloud nhiều thiết bị', () => {
  test('dữ liệu kiểu cũ (1 document) được tải về rồi tách Thu chi theo năm; sửa trên máy thì lưu lên', async ({ page }) => {
    const errors = await openAppWithCloud(page, { cloudData: { ...mkData('cloud'), transactions: [mkTx('cloud'), mkTx('năm ngoái', '2025-03-02', 'tx_1796000000001_cd')] } });
    await page.waitForFunction(() => store.transactions.length === 2);
    await page.waitForFunction(() => window.__cloud.docs.tx_2026 && window.__cloud.docs.tx_2025);
    const main = await page.evaluate(() => JSON.parse(window.__cloud.docs.main_state.serialized));
    expect(main.transactions).toEqual([]);
    expect(await page.evaluate(() => JSON.parse(window.__cloud.docs.tx_2025.serialized).map((t) => t.note))).toEqual(['năm ngoái']);
    await page.evaluate(() => { store.transactions.find((t) => t.note === 'cloud').note = 'sửa trên máy'; persistStore(); });
    await waitCloudNote(page, 'sửa trên máy');
    // chỉ document năm 2026 bị ghi lại, năm 2025 giữ nguyên
    const w = await page.evaluate(() => [window.__cloud.docs.tx_2025.updatedAt, window.__cloud.docs.tx_2026.updatedAt]);
    expect(w[0] < w[1]).toBe(true);
    expect(errors).toEqual([]);
  });

  test('thiết bị khác vừa lưu bản mới hơn: KHÔNG ghi đè Cloud, sao lưu bản trên máy', async ({ page }) => {
    await openAppWithCloud(page, { cloudData: mkData('cloud') });
    await waitCloudNote(page, 'cloud');
    // Thiết bị khác ghi lên Cloud nhưng máy này chưa nhận được (vd. vừa mở lại từ chế độ ngủ)
    await page.evaluate(() => { window.__cloud.docs.tx_2026 = { serialized: JSON.stringify([{ id: 'tx_1796000000000_ab', date: '2026-11-01', type: 'expense', category: 'khac', amount: 1000, note: 'máy khác' }]), updatedAt: '2030-01-01T00:00:00.000Z' }; });
    await page.evaluate(() => { store.transactions[0].note = 'máy cũ'; persistStore(); flushCloudPush(); });
    await page.waitForFunction(() => store.transactions[0].note === 'máy khác');
    expect(await cloudNote(page)).toBe('máy khác');
    const backups = await page.evaluate(() => (async () => { await backupQueue; return Promise.all(readAutoBackups().map(async (b, i) => [b.reason, JSON.parse(await readAutoBackupJson(i)).transactions[0].note])); })());
    expect(backups[0]).toEqual(['Thay đổi trên máy này (bị thiết bị khác lưu đè)', 'máy cũ']);
  });

  test('hai thiết bị sửa hai phần khác nhau (tài sản / thu chi) thì giữ được cả hai', async ({ page }) => {
    await openAppWithCloud(page, { cloudData: mkData('cloud') });
    await waitCloudNote(page, 'cloud');
    // Thiết bị khác thêm 1 khoản thu chi -> máy này nhận được
    await page.evaluate(() => {
      const d = window.__cloud.docs.tx_2026; const arr = JSON.parse(d.serialized);
      arr.push({ id: 'tx_1796000000009_zz', date: '2026-11-02', type: 'expense', category: 'khac', amount: 2000, note: 'máy khác thêm' });
      window.__cloud.docs.tx_2026 = { serialized: JSON.stringify(arr), updatedAt: '2030-01-01T00:00:00.000Z' };
      window.__cloudNotify();
    });
    await page.waitForFunction(() => store.transactions.length === 2);
    await page.evaluate(() => { store.monthlyBudget = 1234567; persistStore(); flushCloudPush(); });
    await page.waitForFunction(() => JSON.parse(window.__cloud.docs.main_state.serialized).monthlyBudget === 1234567);
    expect((await cloudTxs(page)).length).toBe(2);
  });

  test('đóng app lúc mất mạng: lần mở sau đẩy thay đổi lên nếu Cloud chưa đổi', async ({ page }) => {
    await openAppWithCloud(page, { cloudData: mkData('cloud'), localData: mkData('sửa lúc mất mạng'), base: { uid: 'u1', at: '2026-01-01T00:00:00.000Z' }, dirty: true });
    await waitCloudNote(page, 'sửa lúc mất mạng');
    expect(await page.evaluate(() => store.transactions[0].note)).toBe('sửa lúc mất mạng');
  });

  test('đóng app lúc mất mạng nhưng Cloud đã đổi: giữ Cloud, sao lưu bản trên máy', async ({ page }) => {
    await openAppWithCloud(page, { cloudData: mkData('cloud mới'), localData: mkData('sửa lúc mất mạng'), base: { uid: 'u1', at: '2025-12-01T00:00:00.000Z' }, dirty: true });
    await page.waitForFunction(() => store.transactions[0] && store.transactions[0].note === 'cloud mới');
    expect(await cloudNote(page)).toBe('cloud mới');
    const r = await page.evaluate(async () => { await backupQueue; return JSON.parse(await readAutoBackupJson(readAutoBackups().findIndex((b) => /thiết bị khác/.test(b.reason)))).transactions[0].note; });
    expect(r).toBe('sửa lúc mất mạng');
  });

  test('không bao giờ để dữ liệu mẫu đè lên dữ liệu thật trên Cloud; "Xóa hết" chủ động thì được', async ({ page }) => {
    await openAppWithCloud(page, { cloudData: mkData('thật') });
    await waitCloudNote(page, 'thật');
    await page.evaluate(() => { store = migrateStoreIfNeeded(createSampleStore()); persistStore(); flushCloudPush(); });
    await page.waitForFunction(() => store.transactions[0] && store.transactions[0].note === 'thật');
    expect(await cloudNote(page)).toBe('thật');
    await page.evaluate(() => { promptClearAllData(); document.getElementById('confirmOkBtn').onclick(); flushCloudPush(); });
    await page.waitForFunction(() => window.__cloud.docs.tx_2026 && JSON.parse(window.__cloud.docs.tx_2026.serialized).length === 0);
  });

  test('Firestore Rules chỉ cho phép 1 document: tự quay về lưu kiểu cũ, không mất dữ liệu', async ({ page }) => {
    const errors = await openAppWithCloud(page, { cloudData: mkData('cloud'), mainOnly: true });
    await page.waitForFunction(() => store.transactions[0] && store.transactions[0].note === 'cloud');
    await page.evaluate(() => { store.transactions[0].note = 'sửa'; persistStore(); flushCloudPush(); });
    await page.waitForFunction(() => JSON.parse(window.__cloud.docs.main_state.serialized).transactions[0].note === 'sửa');
    expect(await page.evaluate(() => Object.keys(window.__cloud.docs))).toEqual(['main_state']);
    expect(errors).toEqual([]);
  });

  test('đăng xuất: xóa dữ liệu trên máy; còn thay đổi chưa lưu thì không cho đăng xuất', async ({ page }) => {
    await openAppWithCloud(page, { cloudData: mkData('cloud') });
    await waitCloudNote(page, 'cloud');
    await page.evaluate(() => { window.__cloud.offline = true; store.transactions[0].note = 'chưa lưu'; persistStore(); });
    await page.evaluate(() => handleEmailSignOut());
    expect(await page.evaluate(() => Boolean(window.__signedOut))).toBe(false);
    await page.evaluate(async () => { window.__cloud.offline = false; await handleEmailSignOut(); });
    expect(await page.evaluate(() => Boolean(window.__signedOut))).toBe(true);
    expect(await cloudNote(page)).toBe('chưa lưu');
    const left = await page.evaluate(() => ['myfin_auto_backups_v1', 'myfin_sync_base_v1', 'myfin_sync_dirty_v1'].filter((k) => localStorage.getItem(k)));
    expect(left).toEqual([]);
    expect(await page.evaluate(() => storeHasUserEntries(store))).toBe(false);
  });
});

test.describe('Mở app khi không có mạng', () => {
  test('nạp đúng dữ liệu đã lưu trên máy (không rơi về dữ liệu mẫu)', async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('__inited')) return;
      sessionStorage.setItem('__inited', '1');
      localStorage.clear();
      localStorage.setItem('myfin_local_vault_v2', JSON.stringify({ assets: [], salesHistory: [], transactions: [{ id: 'tx_1796000000000_zz', date: '2026-11-01', type: 'expense', category: 'khac', amount: 5000, note: 'dữ liệu của tôi' }] }));
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (r) => (r.request().url().startsWith('http://localhost:8765/') ? r.continue() : r.abort()));
    await page.goto('/index.html');
    await page.waitForFunction(() => typeof store === 'object');
    const notes = await page.evaluate(() => store.transactions.map((t) => t.note));
    expect(notes).toEqual(['dữ liệu của tôi']);
    expect(errors).toEqual([]);
  });
});

test.describe('Giao diện dễ hiểu', () => {
  test('giữ chưa đủ 1 năm thì hiện lãi thực tế, không quy ra %/năm; đủ 1 năm thì hiện lãi kép/năm', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate((h) => {
      eval(h);
      store.assets = [
        __stock('NGAN', [{ id: 'l1', date: __d(60), quantity: 100, unitPrice: 10000 }], [], 11000),
        __stock('DAI', [{ id: 'l2', date: __d(800), quantity: 100, unitPrice: 10000 }], [], 15000)
      ];
      const read = () => {
        renderPortfolioTab();
        const cards = [...document.querySelectorAll('#pfAssetList h3, h3')].map((h) => h.closest('.surface-card'));
        const txt = (n) => (cards.find((c) => c && c.querySelector('h3').textContent.trim() === n) || {}).innerText || '';
        return { ngan: txt('NGAN'), dai: txt('DAI') };
      };
      const gon = read();                                  // thẻ thu gọn (mặc định)
      expandedAssetIds.add('NGAN'); expandedAssetIds.add('DAI');
      const mo = read();                                   // thẻ mở đủ chi tiết
      return { gonNgan: gon.ngan, gonDai: gon.dai, ngan: mo.ngan, dai: mo.dai, label: formatCagrLabel(0.5, [{ cost: 1, days: 60 }]) };
    }, DATE_HELPER);
    expect(r.gonNgan).toMatch(/Chưa đủ 1 năm/);
    expect(r.gonNgan).toMatch(/\+10\.00%/);
    expect(r.gonNgan).not.toMatch(/%\/năm/);
    expect(r.gonDai).toMatch(/%\/năm/);
    expect(r.ngan).toMatch(/Chưa đủ 1 năm\s*mới giữ ~2 tháng/);
    expect(r.ngan).toMatch(/\+10\.00%/);
    expect(r.ngan).not.toMatch(/%\/năm/);
    expect(r.dai).toMatch(/%\/năm/);
    expect(r.label).toBe('chưa đủ 1 năm');
  });

  test('Thu chi ẩn nhóm 0 đ; nút Cài đặt là bánh răng', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      store.transactions = [{ id: 'tx_1796000000000_q', date: getRealTodayISO(), type: 'expense', category: 'nha', amount: 5000, note: 'x' }];
      switchTab('cashflow');
      return { rows: document.querySelectorAll('#cfExpenseBreakdown button').length, gear: document.getElementById('settingsIconSlot').innerHTML.includes('M12.22 2h') };
    });
    expect(r.rows).toBe(1);
    expect(r.gear).toBe(true);
  });
});

test.describe('Crypto thưởng / Earn, tiền mặt âm, dải cuộn', () => {
  test('Nhập nhanh crypto: dòng "Earn"/"Thưởng" thành lần mua giá vốn 0, không phải cổ tức', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(async () => {
      openBulkImportModal();
      document.getElementById('biChannel').value = 'crypto'; biOnChannelChange();
      document.getElementById('biText').value = 'BTC 0.01 1500000000 01/12/2026\nBTC 0.0002 05/12/2026 Earn\nETH 0.003 05/12/2026 Thưởng';
      biRender();
      const kinds = biParse().map((x) => [x.ticker, x.kind, x.err]);
      await biSubmit();
      const btc = store.assets.find((a) => a.ticker === 'BTC');
      const eth = store.assets.find((a) => a.ticker === 'ETH');
      return { kinds, btcLots: btc.lots.map((l) => [l.quantity, l.unitPrice]), btcDiv: (btc.dividends || []).length, ethLots: eth.lots.map((l) => [l.quantity, l.unitPrice]), cost: evaluateAsset(btc).totalCost };
    });
    expect(r.kinds).toEqual([['BTC', 'buy', ''], ['BTC', 'reward', ''], ['ETH', 'reward', '']]);
    expect(r.btcLots).toEqual([[0.01, 1500000000], [0.0002, 0]]);
    expect(r.btcDiv).toBe(0);
    expect(r.ethLots).toEqual([[0.003, 0]]);
    expect(r.cost).toBe(15000000);
  });

  test('Tiền mặt âm thì hiện giải thích + nút Đặt lại số dư', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      store.cashBalance = -500000; switchTab('portfolio'); renderPortfolioTab();
      const shownNeg = !document.getElementById('pfCashNegHint').classList.contains('hidden');
      store.cashBalance = 100; renderPortfolioTab();
      return { shownNeg, shownPos: !document.getElementById('pfCashNegHint').classList.contains('hidden') };
    });
    expect(r).toEqual({ shownNeg: true, shownPos: false });
  });

  test('dải cuộn ngang chỉ mờ khi còn mục bị khuất', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(async () => {
      const el = document.getElementById('qaDenomGrid');
      updateScrollFades();
      const many = el.classList.contains('has-more');
      el.scrollLeft = el.scrollWidth; el.dispatchEvent(new Event('scroll'));
      await new Promise((res) => setTimeout(res, 100));
      updateScrollFades();
      return { many, atEnd: el.classList.contains('has-more') };
    });
    expect(r).toEqual({ many: true, atEnd: false });
  });
});

test.describe('Khoản định kỳ & ngân sách nhóm', () => {
  test('tự thêm đúng ngày, không thêm trùng, xóa rồi không thêm lại, bù tháng còn thiếu', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-10T09:00:00+07:00'));
    await openApp(page);
    const r = await page.evaluate(() => {
      store.autoSyncCash = true; store.cashBalance = 0; store.cashAnchorAt = '';
      store.recurring = [
        { id: 'rA', type: 'expense', category: 'nha', amount: 5000000, note: 'Tiền nhà', day: 5, startYm: '2026-10', lastYm: '' },
        { id: 'rB', type: 'income', category: 'luong_chinh', amount: 20000000, note: 'Lương', day: 25, startYm: '2026-12', lastYm: '' },
        { id: 'rC', type: 'expense', category: 'nha', amount: 300000, note: 'Internet', day: 31, startYm: '2026-11', lastYm: '', paused: true }
      ];
      const n1 = applyRecurring();
      const ids = store.transactions.map((t) => t.id + '@' + t.date).sort();
      const cash = store.cashBalance;
      const n2 = applyRecurring();
      store.transactions = store.transactions.filter((t) => t.id !== 'tx_rec_rA_2026-12');
      const n3 = applyRecurring();
      return { n1, ids, cash, n2, n3, lastA: store.recurring[0].lastYm, lastB: store.recurring[1].lastYm };
    });
    expect(r.n1).toBe(3);   // tháng 10, 11, 12 của tiền nhà; lương ngày 25 chưa tới
    expect(r.ids).toEqual(['tx_rec_rA_2026-10@2026-10-05', 'tx_rec_rA_2026-11@2026-11-05', 'tx_rec_rA_2026-12@2026-12-05']);
    expect(r.cash).toBe(-15000000);
    expect(r.n2).toBe(0);
    expect(r.n3).toBe(0);
    expect(r.lastA).toBe('2026-12');
    expect(r.lastB).toBe('');
  });

  test('ngày 31 ở tháng ngắn rơi vào ngày cuối tháng; khoản trước mốc tiền mặt không đụng tiền mặt', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-03-31T09:00:00+07:00'));
    await openApp(page);
    const r = await page.evaluate(() => {
      store.autoSyncCash = true; store.cashBalance = 0; store.cashAnchorAt = '15/03/2026';
      store.recurring = [{ id: 'rX', type: 'expense', category: 'nha', amount: 100, note: 'X', day: 31, startYm: '2026-02', lastYm: '' }];
      applyRecurring();
      return { dates: store.transactions.map((t) => [t.date, t.beforeCashAnchor]).sort(), cash: store.cashBalance };
    });
    expect(r.dates).toEqual([['2026-02-28', true], ['2026-03-31', false]]);
    expect(r.cash).toBe(-100);
  });

  test('ngân sách nhóm: hiện mức đã dùng trong Thu chi và nhắc khi lưu khoản chi', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const today = getRealTodayISO();
      store.categoryBudgets = { an_uong: 1000000 };
      store.transactions = [{ id: 'tx_1796000000000_b', date: today, type: 'expense', category: 'an_uong', amount: 850000, note: 'ăn' }];
      switchTab('cashflow');
      const txt = document.getElementById('cfExpenseBreakdown').innerText;
      store.transactions.push({ id: 'tx_1796000000001_b', date: today, type: 'expense', category: 'an_uong', amount: 100000, note: 'ăn' });
      const w95 = getCategoryBudgetWarning('an_uong', today);
      store.transactions.push({ id: 'tx_1796000000002_b', date: today, type: 'expense', category: 'an_uong', amount: 200000, note: 'ăn' });
      const wOver = getCategoryBudgetWarning('an_uong', today);
      return { txt, w95, wOver, none: getCategoryBudgetWarning('nha', today) };
    });
    expect(r.txt).toMatch(/Đã dùng 85%/);
    expect(r.w95).toMatch(/đã dùng 95%/);
    expect(r.wOver).toMatch(/đã vượt ngân sách tháng 150,000/);
    expect(r.none).toBe('');
  });

  test('dữ liệu thật thiếu recurring/categoryBudgets thì để trống (không lấy từ dữ liệu mẫu)', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => { const m = migrateStoreIfNeeded({ assets: [], transactions: [], salesHistory: [] }); return [m.recurring, m.categoryBudgets]; });
    expect(r).toEqual([[], {}]);
  });
});

test.describe('Chia sẻ dữ liệu có thời hạn', () => {
  // u1 (người dùng đang mở app) là người được mời; u2 là chủ dữ liệu
  const setupShare = (page, { role = 'view', days = 7, verified = true } = {}) => page.addInitScript(({ role, days, verified }) => {
    if (sessionStorage.getItem('__shareInit')) return;
    sessionStorage.setItem('__shareInit', '1');
    window.__shareSetup = { role, days, verified };
  }, { role, days, verified });
  const ownerData = { costMethod: 'avg_v1', bonusTaxMethod: 'on_sell_v1', sampleFilterCleaned: true, assets: [], salesHistory: [], transactions: [], portfolioLockEnabled: true, portfolioPinHash: 'v1_x', monthlyBudget: 9000000 };
  const ownerTx = [{ id: 'tx_1796000000005_o', date: '2026-11-03', type: 'expense', category: 'khac', amount: 777000, note: 'của chủ' }];

  async function prepare(page, opts = {}) {
    await setupShare(page, opts);
    await openAppWithCloud(page, { cloudData: mkData('của tôi') });
    await waitCloudNote(page, 'của tôi');
    await page.evaluate(({ ownerData, ownerTx }) => {
      const s = window.__shareSetup;
      window.__fakeUser.emailVerified = s.verified;
      const now = Date.now();
      const Ts = { toMillis() { return this.ms; } };
      const exp = Object.assign(Object.create(Ts), { ms: now + s.days * 86400000 });
      window.__cloud.vaults.u2 = {
        main_state: { serialized: JSON.stringify({ ...ownerData, transactions: [], txSplit: 1 }), updatedAt: '2026-11-01T00:00:00.000Z' },
        tx_2026: { serialized: JSON.stringify(ownerTx), updatedAt: '2026-11-01T00:00:00.000Z' }
      };
      window.__cloud.paths['artifacts/myfin-cloud-app/users/u2/shares/a@b.c'] = { email: 'a@b.c', role: s.role, expiresAt: exp };
      window.__cloud.paths['artifacts/myfin-cloud-app/shareIndex/a@b.c/from/u2'] = { ownerUid: 'u2', ownerEmail: 'chu@x.vn', role: s.role, expiresAt: exp };
    }, { ownerData, ownerTx });
  }

  test('chủ dữ liệu tạo / thu hồi chia sẻ: ghi cả bản cấp quyền và bản tra cứu', async ({ page }) => {
    await openAppWithCloud(page, { cloudData: mkData('của tôi') });
    await waitCloudNote(page, 'của tôi');
    const r = await page.evaluate(async () => {
      await window.myfinCreateShare('  Ban@Gmail.com ', 'edit', Date.now() + 86400000);
      const a = window.__cloud.paths['artifacts/myfin-cloud-app/users/u1/shares/ban@gmail.com'];
      const idx = window.__cloud.paths['artifacts/myfin-cloud-app/shareIndex/ban@gmail.com/from/u1'];
      const list = await window.myfinListMyShares();
      let selfErr = ''; try { await window.myfinCreateShare('a@b.c', 'view', Date.now() + 1000); } catch (e) { selfErr = e.message; }
      let pastErr = ''; try { await window.myfinCreateShare('x@y.z', 'view', Date.now() - 1000); } catch (e) { pastErr = e.message; }
      await window.myfinRevokeShare('ban@gmail.com');
      return { role: a.role, idxOwner: idx.ownerUid, idxEmail: idx.ownerEmail, list: list.map((x) => x.email), selfErr, pastErr,
        after: [window.__cloud.paths['artifacts/myfin-cloud-app/users/u1/shares/ban@gmail.com'], window.__cloud.paths['artifacts/myfin-cloud-app/shareIndex/ban@gmail.com/from/u1']] };
    });
    expect(r.role).toBe('edit');
    expect(r.idxOwner).toBe('u1');
    expect(r.idxEmail).toBe('a@b.c');
    expect(r.list).toEqual(['ban@gmail.com']);
    expect(r.selfErr).toMatch(/chính bạn/);
    expect(r.pastErr).toMatch(/tương lai/);
    expect(r.after).toEqual([undefined, undefined]);
  });

  test('người được mời (chỉ xem): mở được, không ghi đè dữ liệu của mình, sửa không được lưu, quay về đúng dữ liệu của mình', async ({ page }) => {
    await prepare(page, { role: 'view' });
    const r = await page.evaluate(async () => {
      const list = await window.myfinListSharedWithMe();
      await window.myfinOpenShared(list[0]);
      await new Promise((res) => { const t = setInterval(() => { if (store.transactions[0] && store.transactions[0].note === 'của chủ') { clearInterval(t); res(); } }, 50); });
      const banner = !document.getElementById('sharedBanner').classList.contains('hidden');
      const locked = isPortfolioCurrentlyLocked();
      const localNote = JSON.parse(localStorage.getItem('myfin_local_vault_v2')).transactions[0].note;
      const writesBefore = window.__cloud.writes;
      store.transactions[0].note = 'người xem sửa'; persistStore();
      await new Promise((res) => setTimeout(res, 1200));
      const ownerNote = JSON.parse(window.__cloud.vaults.u2.tx_2026.serialized)[0].note;
      const noteAfterReload = store.transactions[0].note;
      const recurring = runRecurringAndSave();
      window.myfinLeaveShared();
      await new Promise((res) => { const t = setInterval(() => { if (store.transactions[0] && store.transactions[0].note === 'của tôi') { clearInterval(t); res(); } }, 50); });
      return { owner: list[0].ownerEmail, banner, locked, localNote, wrote: window.__cloud.writes - writesBefore, ownerNote, noteAfterReload, recurring,
        bannerAfter: !document.getElementById('sharedBanner').classList.contains('hidden'), myNote: store.transactions[0].note };
    });
    expect(r.owner).toBe('chu@x.vn');
    expect(r.banner).toBe(true);
    expect(r.locked).toBe(false);          // không hỏi mã PIN của chủ dữ liệu
    expect(r.localNote).toBe('của tôi');   // dữ liệu của mình trên máy không bị đè
    expect(r.wrote).toBe(0);
    expect(r.ownerNote).toBe('của chủ');
    expect(r.noteAfterReload).toBe('của chủ');
    expect(r.recurring).toBe(0);
    expect(r.bannerAfter).toBe(false);
    expect(r.myNote).toBe('của tôi');
  });

  test('người được mời (được sửa): sửa thì lưu lên dữ liệu của chủ', async ({ page }) => {
    await prepare(page, { role: 'edit' });
    const r = await page.evaluate(async () => {
      const list = await window.myfinListSharedWithMe();
      await window.myfinOpenShared(list[0]);
      await new Promise((res) => { const t = setInterval(() => { if (store.transactions[0] && store.transactions[0].note === 'của chủ') { clearInterval(t); res(); } }, 50); });
      store.transactions[0].note = 'được sửa'; persistStore(); flushCloudPush();
      await new Promise((res) => setTimeout(res, 800));
      return { ownerNote: JSON.parse(window.__cloud.vaults.u2.tx_2026.serialized)[0].note, mine: await (async () => { const d = window.__cloud.docs.tx_2026; return JSON.parse(d.serialized)[0].note; })() };
    });
    expect(r.ownerNote).toBe('được sửa');
    expect(r.mine).toBe('của tôi');
  });

  test('chưa xác minh email thì không thấy lời mời; thu hồi khi đang xem thì tự quay về dữ liệu của mình', async ({ page }) => {
    await prepare(page, { role: 'view', verified: false });
    const r = await page.evaluate(async () => {
      const before = await window.myfinListSharedWithMe();
      window.__fakeUser.emailVerified = true;
      const list = await window.myfinListSharedWithMe();
      await window.myfinOpenShared(list[0]);
      await new Promise((res) => { const t = setInterval(() => { if (store.transactions[0] && store.transactions[0].note === 'của chủ') { clearInterval(t); res(); } }, 50); });
      delete window.__cloud.paths['artifacts/myfin-cloud-app/users/u2/shares/a@b.c'];   // chủ thu hồi
      window.__cloudNotify();
      await new Promise((res) => { const t = setInterval(() => { if (!window.myfinShareInfo() && store.transactions[0] && store.transactions[0].note === 'của tôi') { clearInterval(t); res(); } }, 50); });
      return { before: before.length, shared: window.myfinShareInfo(), note: store.transactions[0].note };
    });
    expect(r.before).toBe(0);
    expect(r.shared).toBe(null);
    expect(r.note).toBe('của tôi');
  });
});

test.describe('Tiết kiệm (nhập nhanh / AI), Bất động sản', () => {
  test('Nhập nhanh Tiết kiệm: mỗi dòng 1 sổ (lãi suất, kỳ hạn, cách trả lãi, thuế 5%), cùng nơi gửi gộp chung', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(async () => {
      store.autoSyncCash = false;
      openBulkImportModal();
      const optName = [...document.getElementById('biChannel').options].find((o) => o.value === 'tiet_kiem').textContent;
      document.getElementById('biChannel').value = 'tiet_kiem'; biOnChannelChange();
      const prompt = document.getElementById('biAiPrompt').textContent;
      document.getElementById('biText').value = [
        'VCB; 100000000; 5.6; 12; 15/03/2026; Cuối kỳ',
        'TIMA; 50.000.000; 9.5%; 12 tháng; 01/06/2026; Ngày 1; Thuế 5%',
        'tima; 30000000; 9.2; 6; 01/09/2026; Hàng tháng; Thuế 5%',
        'BUFF; 20000000; 8.2; KKH; 10/09/2026',
        'Lỗi; 5.6; 12; 01/01/2026'
      ].join('\n');
      biRender();
      const parsed = biParse().map((x) => [x.name, x.amount, x.rate, x.term, x.date, x.payoutType, x.payoutDay, x.tax5Pct, x.err]);
      const btnDisabled = document.getElementById('biSubmit').disabled;
      document.getElementById('biText').value = document.getElementById('biText').value.split('\n').slice(0, 4).join('\n');
      biRender();
      await biSubmit();
      const sv = store.assets.filter((a) => a.channel === 'tiet_kiem').map((a) => [a.name, a.lots.length, a.lots.map((l) => [l.unitPrice, l.interestRate, l.termMonths, l.payoutType, l.tax5Pct]), Math.round(evaluateAsset(a).totalCost)]);
      return { optName, prompt: prompt.slice(0, 60), parsed, btnDisabled, sv, cash: store.cashBalance };
    });
    expect(r.optName).toMatch(/Tiết kiệm/);
    expect(r.prompt).toMatch(/tiết kiệm/);
    expect(r.parsed[0]).toEqual(['VCB', 100000000, 5.6, 12, '2026-03-15', 'maturity', 1, false, '']);
    expect(r.parsed[1]).toEqual(['TIMA', 50000000, 9.5, 12, '2026-06-01', 'monthly_fixed', 1, true, '']);
    expect(r.parsed[2].slice(5, 8)).toEqual(['monthly_anniv', 1, true]);
    expect(r.parsed[3].slice(1, 4)).toEqual([20000000, 8.2, 0]);
    expect(r.parsed[4][8]).toMatch(/Số tiền gửi quá nhỏ/);
    expect(r.btnDisabled).toBe(true);
    expect(r.sv).toEqual([
      ['VCB', 1, [[100000000, 5.6, 12, 'maturity', false]], 100000000],
      ['TIMA', 2, [[50000000, 9.5, 12, 'monthly_fixed', true], [30000000, 9.2, 6, 'monthly_anniv', true]], 80000000],
      ['BUFF', 1, [[20000000, 8.2, 0, 'maturity', false]], 20000000]
    ]);
  });

  test('Bất động sản: chỉ cần tên, ngày, giá mua tổng và giá trị hiện tại', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      openNewAssetModal();
      document.getElementById('naChannel').value = 'bat_dong_san'; onNewAssetChannelChange();
      const hidden = ['naFirstQtyBox', 'naFirstFeeBox', 'naUnitBox'].map((id) => document.getElementById(id).classList.contains('hidden'));
      const valueShown = !document.getElementById('naReValueBox').classList.contains('hidden');
      document.getElementById('naName').value = 'Căn hộ Q7';
      document.getElementById('naFirstPrice').value = '2,500,000,000';
      document.getElementById('naReValue').value = '3,100,000,000';
      document.getElementById('newAssetForm').requestSubmit();
      const a = store.assets.find((x) => x.name === 'Căn hộ Q7');
      const e = evaluateAsset(a);
      document.getElementById('naChannel').value = 'co_phieu'; onNewAssetChannelChange();
      const back = ['naFirstQtyBox', 'naUnitBox', 'naReValueBox'].map((id) => document.getElementById(id).classList.contains('hidden'));
      return { hidden, valueShown, qty: a.lots[0].quantity, unit: a.unit, cost: e.totalCost, val: e.totalVal, back };
    });
    expect(r.hidden).toEqual([true, true, true]);
    expect(r.valueShown).toBe(true);
    expect(r.qty).toBe(1);
    expect(r.unit).toBe('BĐS');
    expect(r.cost).toBe(2500000000);
    expect(r.val).toBe(3100000000);
    expect(r.back).toEqual([false, false, true]);
  });

  test('dấu vết nhóm "Sinh lời" thử nghiệm (v32) được dọn: khoản sót đưa về Tiết kiệm, nhóm không còn trong danh sách', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const m = migrateStoreIfNeeded({ channelOrder: ['vang', 'sinh_loi', 'tiet_kiem'], assets: [{ id: 'asset_1796000000003_x', name: 'Tima', channel: 'sinh_loi', balanceMode: true, balanceAt: '2026-12-01', unit: 'đ', marketPrice: 1, lots: [] }], transactions: [], salesHistory: [] });
      return [ASSET_CHANNELS.some((c) => c.id === 'sinh_loi'), m.channelOrder.includes('sinh_loi'), m.assets[0].channel, 'balanceMode' in m.assets[0], 'balanceAt' in m.assets[0], noMarketPrice('tiet_kiem')];
    });
    expect(r).toEqual([false, false, 'tiet_kiem', false, false, true]);
  });
});

test.describe('Tiền mặt tự động', () => {
  test('tắt "Tự động" thì mua / thêm tài sản / bán mặc định KHÔNG đụng Tiền mặt; bật thì mặc định có', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate((h) => {
      eval(h);
      store.assets = [__stock('AAA', [{ id: 'l1', date: __d(30), quantity: 100, unitPrice: 10000 }])];
      const read = () => {
        openLotModal('AAA'); const lot = document.getElementById('lotDeductCashCheck').checked; closeModal('lotModal');
        openNewAssetModal(); const na = document.getElementById('naDeductCashCheck').checked; closeModal('newAssetModal');
        openSellAssetModal('AAA'); const sell = document.getElementById('sellAddProceedsToCashCheck').checked; closeModal('sellAssetModal');
        return [lot, na, sell];
      };
      store.autoSyncCash = false; const off = read();
      store.autoSyncCash = true; const on = read();
      return { off, on };
    }, DATE_HELPER);
    expect(r.off).toEqual([false, false, false]);
    expect(r.on).toEqual([true, true, true]);
  });
});

test.describe('Thân thiện hơn (v35)', () => {
  test('dữ liệu mẫu: có dải báo; "Bắt đầu với dữ liệu của tôi" xóa mẫu, mở lại vẫn trống, không đẩy bản trống lên Cloud', async ({ page }) => {
    await page.route('**/*', (route) => (route.request().url().startsWith('http://localhost:8765/') ? route.continue() : route.abort()));
    await page.goto('/index.html');
    await page.waitForFunction(() => typeof isSampleStore === 'function' && typeof store === 'object');
    await page.waitForTimeout(300);
    await expect(page.locator('#sampleBanner')).toBeVisible();
    await expect(page.locator('#sampleLoginBtn')).toBeVisible();
    const r = await page.evaluate(() => {
      const cloudWipe = [];
      window.pushMyFinCloudVault = () => cloudWipe.push(allowCloudWipe);
      startWithOwnData();
      return {
        sample: isSampleStore(store), tx: store.transactions.length, assets: store.assets.length, cash: store.cashBalance,
        filters: store.savedFilters.length, budget: store.monthlyBudget, allowWipe: allowCloudWipe
      };
    });
    expect(r).toEqual({ sample: false, tx: 0, assets: 0, cash: 0, filters: 0, budget: 0, allowWipe: false });
    await expect(page.locator('#sampleBanner')).toBeHidden();
    await page.reload();
    await page.waitForFunction(() => typeof isSampleStore === 'function');
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => ({ tx: store.transactions.length, assets: store.assets.length }));
    expect(after).toEqual({ tx: 0, assets: 0 });
    await expect(page.locator('#sampleBanner')).toBeHidden();
  });

  test('dữ liệu thật thì không hiện dải dữ liệu mẫu; đã đăng nhập thì ẩn nút Đăng nhập trong dải', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      store = createSampleStore(); window.__myfinSignedIn = true; renderAll();
      const loginHidden = document.getElementById('sampleLoginBtn').classList.contains('hidden');
      const sampleShown = !document.getElementById('sampleBanner').classList.contains('hidden');
      store.transactions.push({ id: 'tx_that_1', date: getRealTodayISO(), type: 'expense', category: 'nha', amount: 1000, note: 'x' });
      renderAll();
      return { loginHidden, sampleShown, realShown: !document.getElementById('sampleBanner').classList.contains('hidden') };
    });
    expect(r).toEqual({ loginHidden: true, sampleShown: true, realShown: false });
  });

  test('xóa giao dịch / tài sản có nút Hoàn tác: trả lại đúng như trước, kể cả Tiền mặt', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate((h) => {
      eval(h);
      store.cashBalance = 1000000;
      store.transactions = [{ id: 'tA', date: getRealTodayISO(), type: 'expense', category: 'nha', amount: 200000, note: 'Tiền điện', cashSyncedEffect: -200000 }];
      store.assets = [__stock('AAA', [{ id: 'l1', date: __d(30), quantity: 100, unitPrice: 10000 }])];
      const before = JSON.stringify({ t: store.transactions, a: store.assets, c: store.cashBalance });
      // xóa giao dịch
      document.getElementById('editTxId').value = 'tA';
      const oc = openConfirm; openConfirm = (o) => o.onOk();
      deleteEditingTx();
      const afterDel = { n: store.transactions.length, cash: store.cashBalance, btn: !!document.getElementById('toastActionBtn') };
      document.getElementById('toastActionBtn').click();
      const afterUndo = JSON.stringify({ t: store.transactions, a: store.assets, c: store.cashBalance });
      // xóa tài sản rồi hoàn tác
      promptDeleteAsset('AAA');
      const assetsAfterDel = store.assets.length;
      runToastAction();
      openConfirm = oc;
      return { afterDel, restored: afterUndo === before, assetsAfterDel, assetsBack: store.assets.length, toast: document.getElementById('toastSlot').innerText };
    }, DATE_HELPER);
    expect(r.afterDel).toEqual({ n: 0, cash: 1200000, btn: true });
    expect(r.restored).toBe(true);
    expect(r.assetsAfterDel).toBe(0);
    expect(r.assetsBack).toBe(1);
    expect(r.toast).toContain('Đã hoàn tác');
  });

  test('Hoàn tác không làm mất thay đổi mới hơn: có thay đổi khác sau khi xóa thì từ chối', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      store.transactions = [
        { id: 'tA', date: getRealTodayISO(), type: 'expense', category: 'nha', amount: 1000, note: 'a' },
        { id: 'tB', date: getRealTodayISO(), type: 'expense', category: 'nha', amount: 2000, note: 'b' }
      ];
      const oc = openConfirm; openConfirm = (o) => o.onOk();
      document.getElementById('editTxId').value = 'tA';
      deleteEditingTx();
      const undoFn = toastAction.fn;
      store.transactions.push({ id: 'tC', date: getRealTodayISO(), type: 'income', category: 'khac', amount: 5, note: 'mới' });
      persistStore();                                   // một thay đổi khác đã được lưu
      undoFn();
      openConfirm = oc;
      return { ids: store.transactions.map((t) => t.id).sort(), toast: document.getElementById('toastSlot').innerText };
    });
    expect(r.ids).toEqual(['tB', 'tC']);
    expect(r.toast).toContain('Không hoàn tác được');
  });

  test('Thu chi: chọn kỳ gọn một dòng; mũi tên đi theo tháng hoặc theo quý; bảng chọn mặc định đóng', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      switchTab('cashflow');
      cfYear = 2026; cfSelectedMonths = new Set([1]); renderCashflowTab();
      const out = { hidden: document.getElementById('cfPeriodPicker').classList.contains('hidden'), m1: document.getElementById('cfPeriodShort').textContent };
      shiftCfPeriod(-1); out.prev = document.getElementById('cfPeriodShort').textContent;
      toggleCfPeriodPicker(); out.open = !document.getElementById('cfPeriodPicker').classList.contains('hidden');
      selectCfQuarter(4); out.q = document.getElementById('cfPeriodShort').textContent;
      out.closedAfterQuarter = document.getElementById('cfPeriodPicker').classList.contains('hidden');
      shiftCfPeriod(1); out.nextQ = document.getElementById('cfPeriodShort').textContent;
      selectAllYearMonths(); out.year = document.getElementById('cfPeriodShort').textContent;
      cfSelectedMonths = new Set([2, 5]); renderCashflowTab(); out.multi = document.getElementById('cfPeriodShort').textContent;
      return out;
    });
    expect(r).toEqual({ hidden: true, m1: 'Tháng 1/2026', prev: 'Tháng 12/2025', open: true, q: 'Quý 4/2025', closedAfterQuarter: true, nextQ: 'Quý 1/2026', year: 'Cả năm 2026', multi: '2 tháng · 2026' });
  });

  test('ẩn số tiền: chỉ đổi cách hiển thị, lưu trên máy, không vào dữ liệu đồng bộ; mở lại app vẫn ẩn', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      store.cashBalance = 1234567;
      const shown = formatVND(1234567);
      toggleHideAmounts();
      return {
        shown, hidden: formatVND(1234567), compact: formatCompactVND(5e9), key: localStorage.getItem('myfin_hide_amounts_v1'),
        inStore: JSON.stringify(compactStoreForSave(store)).includes('hideAmounts'), cash: store.cashBalance,
        pressed: document.getElementById('hideAmountsBtn').getAttribute('aria-pressed')
      };
    });
    expect(r).toEqual({ shown: '1,234,567 ₫', hidden: '•••••• ₫', compact: '••••••', key: '1', inStore: false, cash: 1234567, pressed: 'true' });
    await page.reload();
    await page.waitForFunction(() => typeof formatVND === 'function');
    expect(await page.evaluate(() => formatVND(5))).toBe('•••••• ₫');
    await page.evaluate(() => toggleHideAmounts());
    expect(await page.evaluate(() => formatVND(5))).toBe('5 ₫');
  });

  test('thẻ tài sản mặc định thu gọn (tên, giá trị, lãi/lỗ, lãi kép); chạm để mở đủ nút Mua/Bán và lịch sử', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate((h) => {
      eval(h);
      store.assets = [__stock('AAA', [{ id: 'l1', date: __d(800), quantity: 100, unitPrice: 10000 }], [], 15000)];
      switchTab('portfolio'); renderPortfolioTab();
      const card = () => document.querySelector('[data-asset-card="AAA"]');
      const gon = { collapsed: card().dataset.collapsed === '1', text: card().innerText, hasBuy: card().innerText.includes('Mua thêm') };
      card().querySelector('button').click();
      const mo = { collapsed: card().dataset.collapsed === '1', hasBuy: card().innerText.includes('Mua thêm'), hasLots: /lần mua/.test(card().innerText) };
      return { gon, mo };
    }, DATE_HELPER);
    expect(r.gon.collapsed).toBe(true);
    expect(r.gon.hasBuy).toBe(false);
    expect(r.gon.text).toContain('1,500,000 ₫');
    expect(r.gon.text).toMatch(/\+500,000 ₫ \(\+50\.00%\)/);
    expect(r.gon.text).toMatch(/%\/năm/);
    expect(r.mo).toEqual({ collapsed: false, hasBuy: true, hasLots: true });
  });

  test('xuất Thu chi kỳ đang xem ra Excel: đúng khoản, đúng tổng, file .xlsx hợp lệ, không ghi gì vào dữ liệu', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => {
      store.transactions = [
        { id: 'e1', date: '2026-03-02', hour: '08h', type: 'expense', category: 'an_uong', amount: 50000, note: 'Phở <ngon> & "rẻ"' },
        { id: 'e2', date: '2026-03-15', type: 'income', category: 'luong_chinh', amount: 20000000, note: 'Lương' },
        { id: 'e3', date: '2026-03-20', type: 'expense', category: 'an_uong', amount: 150000.5, note: 'Lẩu' },
        { id: 'e4', date: '2026-04-01', type: 'expense', category: 'nha', amount: 999, note: 'tháng khác' }
      ];
      switchTab('cashflow');
      cfYear = 2026; cfSelectedMonths = new Set([3]); renderCashflowTab();
      window.__seq = persistSeq;
    });
    const dl = page.waitForEvent('download');
    await page.evaluate(() => exportCashflowXlsx());
    const file = await dl;
    expect(file.suggestedFilename()).toBe('MyFin_ThuChi_2026-03.xlsx');
    const fs = require('fs');
    const buf = fs.readFileSync(await file.path());
    expect(buf.slice(0, 2).toString()).toBe('PK');
    // Đọc lại các file XML trong .zip (lưu kiểu "stored", không nén)
    const parts = {};
    let off = 0;
    while (buf.readUInt32LE(off) === 0x04034b50) {
      const crc = buf.readUInt32LE(off + 14), size = buf.readUInt32LE(off + 18), nlen = buf.readUInt16LE(off + 26), xlen = buf.readUInt16LE(off + 28);
      const name = buf.slice(off + 30, off + 30 + nlen).toString();
      const data = buf.slice(off + 30 + nlen + xlen, off + 30 + nlen + xlen + size);
      expect(zlib.crc32(data)).toBe(crc);
      parts[name] = data.toString('utf8');
      off += 30 + nlen + xlen + size;
    }
    expect(Object.keys(parts)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/styles.xml']));
    const s1 = parts['xl/worksheets/sheet1.xml'];
    expect(s1).toContain('Phở &lt;ngon&gt; &amp; &quot;rẻ&quot;');
    expect(s1).not.toContain('tháng khác');
    expect(s1).toContain('<f>SUM(F2:F4)</f><v>20000000</v>');
    expect(s1).toContain('<f>SUM(G2:G4)</f><v>200000.5</v>');
    expect(s1).toContain('<f>F5-G5</f><v>19799999.5</v>');   // còn lại = thu - chi
    expect(parts['xl/worksheets/sheet2.xml']).toContain('<v>200000.5</v>');   // tổng nhóm Ăn uống
    expect(await page.evaluate(() => persistSeq === window.__seq)).toBe(true);
    // Kỳ trống: báo, không tải file
    const empty = await page.evaluate(() => { cfSelectedMonths = new Set([7]); exportCashflowXlsx(); return document.getElementById('toastSlot').innerText; });
    expect(empty).toContain('chưa có khoản');
  });
});

test.describe('Đối chiếu danh mục & lời nhắc (v36)', () => {
  const SETUP = `
    store.cashBalance = 5000000;
    store.assets = [
      { id: 'a1', name: 'Cổ phiếu FPT', ticker: 'FPT', channel: 'co_phieu', unit: 'cổ phiếu', marketPrice: 120000, lots: [{ id: 'l1', date: __d(400), quantity: 1000, unitPrice: 100000, fee: 0 }] },
      { id: 'a2', name: 'Cổ phiếu HPG', ticker: 'HPG', channel: 'co_phieu', unit: 'cổ phiếu', marketPrice: 27000, lots: [{ id: 'l2', date: __d(400), quantity: 2000, unitPrice: 25000, fee: 0 }] },
      { id: 'a3', name: 'Cổ phiếu VNM', ticker: 'VNM', channel: 'co_phieu', unit: 'cổ phiếu', marketPrice: 60000, lots: [{ id: 'l3', date: __d(400), quantity: 300, unitPrice: 70000, fee: 0 }] },
      { id: 'c1', name: 'BTC', ticker: 'BTC', channel: 'crypto', unit: 'BTC', marketPrice: 2000000000, lots: [{ id: 'l4', date: __d(400), quantity: 0.001, unitPrice: 1500000000, fee: 0 }] }
    ];`;

  test('tính đúng lần mua / bán còn thiếu: giá vốn TB khớp app chứng khoán, mã mới, đã bán hết, giá < 1000 ×1000', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([h, setup]) => {
      eval(h); eval(setup);
      const lines = rcParseLines('co_phieu', 'FPT 1,500 104\nHPG; 1500; 25000\nMWG 100 55.5\nVNM 300');
      const p1 = rcBuildPlan('co_phieu', lines, getRealTodayISO(), false).map((x) => [x.ticker, x.action, x.delta, x.price]);
      const p2 = rcBuildPlan('co_phieu', rcParseLines('co_phieu', 'FPT 1000'), getRealTodayISO(), true).map((x) => [x.ticker, x.action, x.delta]);
      const p3 = rcBuildPlan('crypto', rcParseLines('crypto', 'BTC 0.00156 1600000000'), getRealTodayISO(), false).map((x) => [x.ticker, x.action, x.delta, Math.round(x.price)]);
      return { p1, p2, p3 };
    }, [DATE_HELPER, SETUP]);
    // FPT: 1000 cp giá 100,000 -> thực tế 1500 cp giá vốn 104,000 => lần mua thiếu 500 cp giá 112,000
    expect(r.p1).toEqual([['FPT', 'buy', 500, 112000], ['HPG', 'sell', 500, 27000], ['MWG', 'buy', 100, 55500], ['VNM', 'ok', 0, NaN]]);
    expect(r.p2).toEqual([['FPT', 'ok', 0], ['HPG', 'sell', 2000], ['VNM', 'sell', 300]]);
    expect(r.p3).toEqual([['BTC', 'buy', 0.00056, 1778571429]]);
  });

  test('ghi thay đổi: giá vốn TB khớp, lãi/lỗ đã chốt trừ phí bán, không đụng Tiền mặt, có Hoàn tác, ghi nhận ngày đối chiếu', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([h, setup]) => {
      eval(h); eval(setup);
      const before = JSON.stringify(store.assets);
      openReconcileModal('co_phieu');
      document.getElementById('rcText').value = 'FPT 1500 104000\nHPG 1500\nVNM 300';
      rcRender();
      const btn = document.getElementById('rcSubmit').textContent;
      rcSubmit();
      const fpt = evaluateAsset(store.assets.find((a) => a.ticker === 'FPT'));
      const sale = store.salesHistory[0];
      const out = { btn, fptQty: fpt.totalQty, fptAvg: Math.round(fpt.avgCost), sale: [sale.assetName, sale.quantity, sale.realizedPnL], cash: store.cashBalance, last: store.lastReconcileAt, today: getRealTodayISO() };
      runToastAction();
      out.undone = JSON.stringify(store.assets) === before && store.salesHistory.length === 0;
      return out;
    }, [DATE_HELPER, SETUP]);
    expect(r.btn).toBe('Ghi 1 lần mua, 1 lần bán');
    expect([r.fptQty, r.fptAvg]).toEqual([1500, 104000]);
    // bán 500 HPG giá 27,000, phí + thuế 0.13%: 13,500,000 - 17,550 - giá vốn 12,500,000
    expect(r.sale).toEqual(['Cổ phiếu HPG', 500, 982450]);
    expect(r.cash).toBe(5000000);
    expect(r.last).toBe(r.today);
    expect(r.undone).toBe(true);
  });

  test('đã khớp hết thì chỉ ghi nhận đã đối chiếu; ngày ghi sớm hơn lần mua thì báo lỗi, không cho ghi; thiếu giá thì không cho ghi', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([h, setup]) => {
      eval(h); eval(setup);
      openReconcileModal('co_phieu');
      document.getElementById('rcText').value = 'FPT 1000\nHPG 2000\nVNM 300';
      rcRender();
      const okBtn = document.getElementById('rcSubmit').textContent;
      document.getElementById('rcText').value = 'HPG 1000';
      document.getElementById('rcDate').value = __d(500);   // trước lần mua HPG
      rcRender();
      const earlyDisabled = document.getElementById('rcSubmit').disabled;
      const earlyText = document.getElementById('rcPreview').innerText;
      store.assets.find((a) => a.ticker === 'HPG').marketPrice = 0;
      store.assets.find((a) => a.ticker === 'HPG').lots[0].unitPrice = 0;
      document.getElementById('rcDate').value = getRealTodayISO();
      document.getElementById('rcText').value = 'NEW 100';
      rcRender();
      const noPriceDisabled = document.getElementById('rcSubmit').disabled;
      const input = document.querySelector('[data-rc-price]');
      input.value = '15000'; rcOnPriceInput(Number(input.dataset.rcPrice), input);
      const afterPrice = document.getElementById('rcSubmit').disabled;
      document.getElementById('rcText').value = 'FPT 1000\nHPG 2000\nVNM 300'; rcRender();
      rcSubmit();
      return { okBtn, earlyDisabled, earlyText, noPriceDisabled, afterPrice, last: store.lastReconcileAt, n: store.assets.length };
    }, [DATE_HELPER, SETUP]);
    expect(r.okBtn).toContain('Đã khớp hết');
    expect(r.earlyDisabled).toBe(true);
    expect(r.earlyText).toContain('Ngày ghi sớm hơn');
    expect(r.noPriceDisabled).toBe(true);
    expect(r.afterPrice).toBe(false);
    expect(r.last).toBeTruthy();
    expect(r.n).toBe(4);
  });

  test('số lượng tăng mà giá vốn TB giảm theo (cổ tức bằng cổ phiếu) thì đề xuất CP thưởng giá 0; đổi được sang Mua', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([h, setup]) => {
      eval(h); eval(setup);
      openReconcileModal('co_phieu');
      // 1000 cp giá vốn 100,000 -> nhận thêm 10% bằng cổ phiếu: 1100 cp, giá vốn TB 90,909
      document.getElementById('rcText').value = 'FPT 1100 90909';
      rcRender();
      const first = { kind: rcPlan[0].kind, price: rcPlan[0].price, btn: document.getElementById('rcSubmit').textContent, disabled: document.getElementById('rcSubmit').disabled };
      rcSetKind('FPT', 'buy');
      const asBuy = { kind: rcPlan[0].kind, price: rcPlan[0].price };
      rcSetKind('FPT', 'stock');
      rcSubmit();
      const a = store.assets.find((x) => x.ticker === 'FPT');
      const ev = evaluateAsset(a);
      return { first, asBuy, qty: ev.totalQty, avg: Math.round(ev.avgCost), divs: (a.dividends || []).map((d) => [d.type, d.qty]) };
    }, [DATE_HELPER, SETUP]);
    expect(r.first).toEqual({ kind: 'stock', price: 0, btn: 'Ghi 1 lần CP thưởng', disabled: false });
    expect(r.asBuy).toEqual({ kind: 'buy', price: 120000 });
    expect(r.qty).toBe(1100);
    expect(r.avg).toBe(90909);
    expect(r.divs).toEqual([['stock', 100]]);
  });

  test('lời nhắc: hiện khi ≥30 ngày không cập nhật; ẩn sau khi đối chiếu; "Để sau" ẩn 7 ngày (chỉ lưu trên máy); không nhắc với dữ liệu mẫu hay khi chỉ có vàng / tiết kiệm', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([h, setup]) => {
      eval(h); eval(setup);
      try { localStorage.removeItem(RC_SNOOZE_KEY); } catch (_) {}
      switchTab('portfolio');
      const shown = () => { renderPortfolioTab(); return !document.getElementById('pfReconcileHint').classList.contains('hidden'); };
      const out = {};
      out.old = shown();
      out.text = document.getElementById('pfReconcileHintText').innerText;
      store.assets[0].lots.push({ id: 'lx', date: __d(10), quantity: 1, unitPrice: 100000 });
      out.recentLot = shown();
      store.assets[0].lots.pop();
      store.lastReconcileAt = __d(5);
      out.afterReconcile = shown();
      store.lastReconcileAt = __d(40);
      out.again = shown();
      snoozeReconcileHint();
      out.snoozed = shown();
      out.snoozeKey = localStorage.getItem(RC_SNOOZE_KEY);
      out.inStore = JSON.stringify(compactStoreForSave(store)).includes(RC_SNOOZE_KEY);
      localStorage.removeItem(RC_SNOOZE_KEY);
      const keep = store.assets;
      store.assets = keep.map((a) => ({ ...a, channel: 'vang' }));
      out.goldOnly = shown();
      store = createSampleStore();
      out.sample = shown();
      return out;
    }, [DATE_HELPER, SETUP]);
    expect(r.old).toBe(true);
    expect(r.text).toContain('Đã 400 ngày');
    expect(r.recentLot).toBe(false);
    expect(r.afterReconcile).toBe(false);
    expect(r.again).toBe(true);
    expect(r.snoozed).toBe(false);
    expect(r.snoozeKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(r.inStore).toBe(false);
    expect(r.goldOnly).toBe(false);
    expect(r.sample).toBe(false);
  });
});

test.describe('Lọc Thu chi gọn hơn (v37)', () => {
  const TXS = `
    store.transactions = [
      { id: 'i1', date: '2026-03-05', hour: '09h', type: 'income', category: 'luong_chinh', amount: 30000000, note: 'Lương' },
      { id: 'i2', date: '2026-03-10', type: 'income', category: 'khac', amount: 500000, note: 'Thu khác' },
      { id: 'e1', date: '2026-03-05', type: 'expense', category: 'an_uong', amount: 55000, note: 'Cà phê' },
      { id: 'e2', date: '2026-03-06', type: 'expense', category: 'an_uong', amount: 1200000, note: 'Lẩu' },
      { id: 'e3', date: '2026-03-07', type: 'expense', category: 'nha', amount: 3000000, note: 'Tiền nhà' },
      { id: 'e4', date: '2026-03-08', type: 'expense', category: 'khac', amount: 20000, note: 'Gửi xe' }
    ];
    switchTab('cashflow'); cfYear = 2026; cfSelectedMonths = new Set([3]); resetCfFilters();`;
  const ids = `() => [...document.querySelectorAll('#cfDailyList [data-cf-tx]')].map((e) => e.dataset.cfTx)`;

  test('khoản thu không lặp: "Tất cả" chỉ ở khung Các khoản thu (dòng ngày vẫn có tổng thu); "Thu" ẩn khung, hiện trong danh sách', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([setup, idsSrc]) => {
      eval(setup); const list = eval(idsSrc);
      const card = () => !document.getElementById('cfIncomeTimelineCard').classList.contains('hidden');
      const all = { ids: list(), card: card(), dayHead: document.getElementById('cfDailyList').innerText.includes('+30,000,000') };
      setCfTypeFilter('income');
      const inc = { ids: list(), card: card() };
      return { all, inc };
    }, [TXS, ids]);
    expect(r.all.card).toBe(true);
    expect(r.all.ids.filter((x) => x.startsWith('i'))).toEqual([]);
    expect(r.all.ids.sort()).toEqual(['e1', 'e2', 'e3', 'e4']);
    expect(r.all.dayHead).toBe(true);
    expect(r.inc.card).toBe(false);
    expect(r.inc.ids.sort()).toEqual(['i1', 'i2']);
  });

  test('chọn nhóm chi khi đang ở "Thu" thì tự sang "Chi"; chọn "Thu" thì bỏ lọc nhóm; nhóm thu trùng id không lọt vào', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([setup, idsSrc]) => {
      eval(setup); const list = eval(idsSrc);
      setCfTypeFilter('income');
      toggleCfCategoryFilter('an_uong');
      const a = { type: cfTypeFilter, ids: list().sort() };
      setCfTypeFilter('all'); toggleCfCategoryFilter('an_uong'); toggleCfCategoryFilter('khac');
      const b = list().sort();
      setCfTypeFilter('income');
      return { a, b, catAfterIncome: cfCategoryFilter };
    }, [TXS, ids]);
    expect(r.a).toEqual({ type: 'expense', ids: ['e1', 'e2'] });
    expect(r.b).toEqual(['e4']);
    expect(r.catAfterIncome).toBe('all');
  });

  test('dòng "Đang lọc" hiện từng bộ lọc, ✕ chỉ bỏ đúng bộ lọc đó', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([setup, idsSrc]) => {
      eval(setup); const list = eval(idsSrc);
      setCfTypeFilter('expense');
      toggleCfCategoryFilter('an_uong');
      document.getElementById('cfSearchInput').value = 'lau'; renderCashflowTab();
      toggleCfAllTime();
      const chips = () => [...document.querySelectorAll('#cfActiveFilters [data-cf-active]')].map((e) => e.innerText.replace(/\s*×\s*$/, '').trim());
      const before = chips();
      document.querySelector('#cfActiveFilters [data-cf-active="q"]').click();
      const afterQ = { chips: chips(), ids: list().sort(), type: cfTypeFilter, all: cfAllTime };
      document.querySelector('#cfActiveFilters [data-cf-active="cat"]').click();
      const afterCat = { chips: chips(), ids: list().sort() };
      return { before, afterQ, afterCat };
    }, [TXS, ids]);
    expect(r.before).toEqual(['Chi', 'Nhóm: Ăn uống', '"lau"', 'Mọi lúc']);
    expect(r.afterQ).toEqual({ chips: ['Chi', 'Nhóm: Ăn uống', 'Mọi lúc'], ids: ['e1', 'e2'], type: 'expense', all: true });
    expect(r.afterCat.chips).toEqual(['Chi', 'Mọi lúc']);
    expect(r.afterCat.ids).toEqual(['e1', 'e2', 'e3', 'e4']);
  });

  test('xếp "Lớn nhất": danh sách phẳng theo số tiền giảm dần, có ngày; bấm lại về "Mới nhất"', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(([setup, idsSrc]) => {
      eval(setup); const list = eval(idsSrc);
      toggleCfSort();
      const amt = { ids: list(), label: document.getElementById('cfSortLabel').textContent, card: !document.getElementById('cfIncomeTimelineCard').classList.contains('hidden'), hasDate: document.getElementById('cfDailyList').innerText.includes('07/03/2026') };
      setCfTypeFilter('expense');
      const exp = list();
      toggleCfSort();
      return { amt, exp, back: document.getElementById('cfSortLabel').textContent };
    }, [TXS, ids]);
    expect(r.amt).toEqual({ ids: ['i1', 'e3', 'e2', 'i2', 'e1', 'e4'], label: 'Lớn nhất', card: false, hasDate: true });
    expect(r.exp).toEqual(['e3', 'e2', 'e1', 'e4']);
    expect(r.back).toBe('Mới nhất');
  });

  test('nút "Chỉ kỳ này / Mọi lúc" nằm cạnh ô tìm kiếm', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate((setup) => {
      eval(setup);
      const btn = document.getElementById('cfScopeBtn');
      const sameRow = btn.parentElement.contains(document.getElementById('cfSearchInput'));
      const l1 = btn.textContent.trim();
      toggleCfAllTime();
      return { sameRow, l1, l2: btn.textContent.trim(), noChipStrip: !document.getElementById('cfPurposeChips') };
    }, TXS);
    expect(r).toEqual({ sameRow: true, l1: 'Chỉ kỳ này', l2: 'Mọi lúc', noChipStrip: true });
  });
});

test.describe('Chi tiêu theo nhóm / mục đích (v38)', () => {
  const SETUP = `
    store.savedFilters = [{ id: 'sf_an', name: 'Ăn ngoài', kw: 'lau, nha hang' }];
    store.transactions = [
      { id: 'a1', date: '2026-03-02', type: 'expense', category: 'an_uong', amount: 50000, note: 'Cà phê' },
      { id: 'a2', date: '2026-03-03', type: 'expense', category: 'an_uong', amount: 40000, note: 'Cà phê' },
      { id: 'a3', date: '2026-03-04', type: 'expense', category: 'an_uong', amount: 900000, note: 'Lẩu nướng' },
      { id: 'a4', date: '2026-03-05', type: 'expense', category: 'khac', amount: 10000, note: 'Gửi xe' },
      { id: 'a5', date: '2026-03-06', type: 'expense', category: 'nha', amount: 3000000, note: 'Tiền nhà' },
      { id: 'a6', date: '2026-03-07', type: 'expense', category: 'khac', amount: 20000, note: 'Ăn sáng' },
      { id: 'a7', date: '2026-03-08', type: 'expense', category: 'khac', amount: 30000, note: 'Ăn trưa' },
      { id: 'i1', date: '2026-03-09', type: 'income', category: 'luong_chinh', amount: 20000000, note: 'Lương' }
    ];
    switchTab('cashflow'); cfYear = 2026; cfSelectedMonths = new Set([3]); resetCfFilters();`;

  test('tab Mục đích: cùng kiểu danh sách có thanh %, nhóm ★ đứng đầu, 5 dòng + Xem thêm, nút Tạo nhóm lọc luôn hiện', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate((setup) => {
      eval(setup);
      const vis = (id) => !document.getElementById(id).classList.contains('hidden');
      const before = { cat: vis('cfExpenseBreakdown'), purpose: vis('cfPurposeBreakdown') };
      setCfBreakdownTab('purpose');
      const rows = () => [...document.querySelectorAll('#cfPurposeBreakdown [data-cf-purpose]')].map((e) => e.querySelector('.truncate').textContent.trim());
      const first = rows();
      const firstText = document.querySelector('#cfPurposeBreakdown [data-cf-purpose]').innerText;
      const moreBtn = [...document.querySelectorAll('#cfPurposeBreakdown button')].find((b) => /Xem thêm/.test(b.textContent));
      toggleCfPurposeShowAll();
      return { before, after: { cat: vis('cfExpenseBreakdown'), purpose: vis('cfPurposeBreakdown') }, first, firstText, more: moreBtn ? moreBtn.textContent.trim() : '', all: rows().length, create: !!document.getElementById('cfCreateFilterBtn') };
    }, SETUP);
    expect(r.before).toEqual({ cat: true, purpose: false });
    expect(r.after).toEqual({ cat: false, purpose: true });
    expect(r.first.length).toBe(5);
    expect(r.first[0]).toBe('Ăn ngoài');
    expect(r.firstText).toContain('900,000');
    expect(r.firstText).toMatch(/22\.\d%/);   // 900,000 / 4,050,000
    expect(r.more).toMatch(/^Xem thêm \d+ mục$/);
    expect(r.all).toBeGreaterThan(5);
    expect(r.create).toBe(true);
  });

  test('chạm một dòng mục đích: lọc danh sách, đang ở "Thu" thì sang "Chi", chạm lại thì bỏ lọc; "Lưu thành nhóm lọc" mở form ở tab Mục đích', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate((setup) => {
      eval(setup);
      const list = () => [...document.querySelectorAll('#cfDailyList [data-cf-tx]')].map((e) => e.dataset.cfTx).sort();
      setCfTypeFilter('income');
      setCfBreakdownTab('purpose');
      const idx = cfRenderedPurposes.findIndex((p) => p.label === 'Cà phê');
      document.querySelector(`#cfPurposeBreakdown [data-cf-purpose="${idx}"]`).click();
      const picked = { type: cfTypeFilter, ids: list(), chip: document.querySelector('#cfActiveFilters [data-cf-active="purpose"]').innerText.replace(/\s*×\s*$/, '').trim() };
      document.querySelector(`#cfPurposeBreakdown [data-cf-purpose="${idx}"]`).click();
      const cleared = cfPurpose;
      resetCfFilters(); setCfBreakdownTab('cat');
      document.getElementById('cfSearchInput').value = 'an sang'; renderCashflowTab();
      openCfSavedFilterForm('', true);
      return { picked, cleared, tab: cfBreakdownTab, formOpen: !document.getElementById('cfSavedFilterForm').classList.contains('hidden'), kw: document.getElementById('cfSfKeywords').value };
    }, SETUP);
    expect(r.picked).toEqual({ type: 'expense', ids: ['a1', 'a2'], chip: 'Cà phê' });
    expect(r.cleared).toBe('');
    expect(r).toMatchObject({ tab: 'purpose', formOpen: true, kw: 'an sang' });
  });

  test('chạm một dòng (nhóm hoặc mục đích) thì cuộn xuống hộp "Đang lọc"', async ({ page }) => {
    await openApp(page);
    await page.evaluate((setup) => { eval(setup); window.scrollTo(0, 0); toggleCfCategoryFilter('an_uong'); }, SETUP);
    await page.waitForTimeout(900);
    const top = await page.evaluate(() => document.getElementById('cfFilterSummary').getBoundingClientRect().top);
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThan(260);
  });
});

test.describe('Hướng dẫn sử dụng trong app (v39)', () => {
  const openFromSettings = async (page) => {
    await page.evaluate(() => openSettingsModal());
    await page.click('#openGuideBtn');
    const g = page.frameLocator('#guideFrame');
    await expect(g.locator('h1')).toBeVisible();
    return g;
  };

  test('Cài đặt › Hướng dẫn sử dụng: mở trong app, đủ mục, đủ ảnh, theo màu app; nút Đóng quay về Cài đặt', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => { window.__still = 1; applyTheme('dark'); });
    const g = await openFromSettings(page);
    await expect(g.locator('html')).toHaveClass(/trong-app/);
    await expect(g.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(g.locator('footer a')).toBeHidden();
    const info = await g.locator('body').evaluate(async (b) => {
      const imgs = [...b.querySelectorAll('img')];
      await Promise.all(imgs.map((i) => i.decode().catch(() => {})));
      return {
        broken: imgs.filter((i) => !i.naturalWidth).length, imgs: imgs.length,
        deadLinks: [...b.querySelectorAll('a[href^="#"]')].filter((a) => !document.querySelector(a.getAttribute('href'))).length,
        toc: b.querySelectorAll('#muc-luc a').length, sections: b.querySelectorAll('main section').length,
        overflow: document.documentElement.scrollWidth - innerWidth
      };
    });
    expect(info).toEqual({ broken: 0, imgs: 18, deadLinks: 0, toc: 8, sections: 8, overflow: 0 });
    await page.click('#closeGuideBtn');
    await expect(page.locator('#guideModal')).toBeHidden();
    await expect(page.locator('#settingsModal')).toBeVisible();
    expect(await page.evaluate(() => window.__still)).toBe(1);   // app không bị tải lại
    expect(await page.locator('#guideFrame').count()).toBe(0);
    expect(errors).toEqual([]);
  });

  test('nút Quay lại của điện thoại đóng hướng dẫn, kể cả sau khi đã bấm mục lục; mở lại vẫn chạy', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => { window.__still = 1; });
    for (let i = 0; i < 2; i++) {
      const g = await openFromSettings(page);
      await g.locator('#muc-luc a[href="#rieng-tu-sao-luu"]').click();
      await expect(g.locator('#rieng-tu-sao-luu h2')).toBeInViewport();
      await page.evaluate(() => history.back());
      await expect(page.locator('#guideModal')).toBeHidden();
      expect(await page.evaluate(() => window.__still)).toBe(1);
    }
  });

  test('ô tìm: không dấu, nhảy tới đúng đoạn; không có kết quả thì báo', async ({ page }) => {
    await openApp(page);
    const g = await openFromSettings(page);
    await g.locator('#tim').fill('co tuc');
    await expect(g.locator('#kq button').first()).toContainText('Ghi cổ tức');
    await g.locator('#tim').fill('zzzz');
    await expect(g.locator('#kq')).toContainText('Không thấy mục nào');
    await g.locator('#tim').fill('đối chiếu');
    await g.locator('#kq button').first().click();
    await expect(g.locator('.body li.hit h3')).toContainText('Đối chiếu danh mục');
    await expect(g.locator('.body li.hit h3')).toBeInViewport();
  });

  test('mở riêng bằng link vẫn chạy và có link về app; service worker lưu sẵn để xem khi mất mạng', async ({ page }) => {
    const ext = [];
    page.on('request', (r) => { if (!r.url().startsWith('http://localhost:8765/')) ext.push(r.url()); });
    await page.goto('/huong-dan.html');
    await expect(page.locator('html')).not.toHaveClass(/trong-app/);
    await expect(page.locator('footer a')).toBeVisible();
    await page.click('#muc-luc a[href="#cau-hoi"]');
    await expect(page.locator('#cau-hoi h2')).toBeInViewport();
    expect(ext).toEqual([]);
    const sw = await (await page.request.get('/sw.js')).text();
    expect(sw).toContain("'./huong-dan.html'");
  });
});

// ==================== v40: dữ liệu lớn, chỉ tải phần thay đổi, mạng yếu ====================
test.describe('Dùng lâu dài (v40)', () => {
  const uid = 'u1';
  const T0 = '2026-01-01T00:00:00.000Z';
  const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
  // Mở lại app nhưng giữ nguyên "Cloud" giả
  const reopen = async (page) => {
    await page.evaluate(() => sessionStorage.setItem('__c', JSON.stringify({ docs: window.__cloud.docs, writes: 0 })));
    await page.reload();
    await page.waitForFunction(() => typeof store === 'object' && typeof window.pushMyFinCloudVault === 'function');
    await page.evaluate(() => { autoPriceBusy = true; });
  };
  const keepCloud = (page) => page.addInitScript(() => {
    const c = sessionStorage.getItem('__c');
    if (c) { window.__fakeUser = { uid: 'u1', email: 'a@b.c', isAnonymous: false }; window.__cloud = JSON.parse(c); }
  });
  const fillLocalStorage = () => {
    const pad = (n) => { let i = 0; try { for (;;) localStorage.setItem(`zz_${n}_${i++}`, 'x'.repeat(n)); } catch (_) {} };
    pad(200000); pad(2000); pad(20); pad(1);
  };
  const notes = (page) => page.evaluate(() => store.transactions.map((t) => t.note).sort());
  const add = (page, note, id) => page.evaluate(([note, id]) => {
    store.transactions.push({ id, date: '2026-12-20', type: 'expense', category: 'khac', amount: 5000, note });
    persistStore();
  }, [note, id]);

  test('bộ nhớ localStorage đầy: dữ liệu tự chuyển sang vùng nhớ lớn, mở lại (kể cả mất mạng) vẫn đủ', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(fillLocalStorage);
    await add(page, 'khoản A', 'tx_1796000000001_aa');
    await page.waitForFunction(async () => { const v = await LocalBig.get('vault'); return v && v.json.includes('khoản A'); });
    expect(await page.evaluate(() => [localStorage.getItem('myfin_vault_idb_v1'), localStorage.getItem('myfin_local_vault_v2')])).toEqual(['1', null]);
    await add(page, 'khoản B', 'tx_1796000000002_aa');
    await page.waitForFunction(async () => (await LocalBig.get('vault')).json.includes('khoản B'));
    await page.reload();
    await page.waitForFunction(() => store.transactions.some((t) => t.note === 'khoản B'));
    expect(await notes(page)).toEqual(['khoản A', 'khoản B']);
    expect(await page.evaluate(() => JSON.stringify(store).includes('_seq'))).toBe(false);
    expect(errors).toEqual([]);
  });

  test('10 năm, 10 khoản mỗi ngày (36,500 khoản): lưu, mở lại đủ khoản', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => {
      const out = []; const d0 = new Date(2026, 11, 22); let n = 0;
      for (let d = 0; d < 3650; d++) {
        const x = new Date(d0); x.setDate(x.getDate() - d);
        const ds = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
        for (let k = 0; k < 10; k++) out.push({ id: `tx_${1796000000000 + n++}_ab`, date: ds, hour: '08h', type: 'expense', category: 'khac', amount: 35000 + k, note: 'Cà phê sáng ' + (n % 97) });
      }
      store.transactions = out; persistStore();
    });
    await page.waitForFunction(async () => { const v = await LocalBig.get('vault'); return v && v.json.length > 3e6 && !localStorage.getItem('myfin_local_vault_v2'); });
    await page.reload();
    await page.waitForFunction(() => store.transactions.length === 36500);
  });

  test('bản trên máy cũ hơn lần đồng bộ gần nhất (lần lưu trước bị lỗi): không bao giờ đè lên Cloud', async ({ page }) => {
    await keepCloud(page);
    await openAppWithCloud(page, { cloudData: mkData('gốc') });
    await waitCloudNote(page, 'gốc');
    // Mọi cách lưu trên máy đều hỏng: localStorage đầy và IndexedDB không ghi được
    await page.evaluate(() => { LocalBig.write = async () => { throw new Error('đầy'); }; const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'myfin_local_vault_v2') throw new Error('đầy'); return o.call(this, k, v); }; });
    await add(page, 'khoản A', 'tx_1796000000001_aa');
    await page.waitForFunction(() => Object.values(window.__cloud.docs).some((d) => d.serialized.includes('khoản A')));
    await expect(page.locator('#toastSlot')).toContainText('Không lưu được trên máy này');
    await page.waitForTimeout(300);
    // Ghi thêm rồi đóng app trước khi kịp đẩy lên Cloud
    await page.evaluate(() => { window.pushMyFinCloudVault = () => {}; });
    await add(page, 'khoản B', 'tx_1796000000002_aa');
    expect(await page.evaluate(() => localStorage.getItem('myfin_sync_dirty_v1'))).toBe('1');
    await reopen(page);
    await page.waitForFunction(() => store.transactions.some((t) => t.note === 'khoản A'));
    await page.waitForTimeout(1500);
    expect((await cloudTxs(page)).map((t) => t.note).sort()).toEqual(['gốc', 'khoản A']);
  });

  test('sửa lúc mất mạng vẫn được đẩy lên khi mở lại (bản trên máy mới hơn mốc đồng bộ), kể cả khi dữ liệu ở vùng nhớ lớn', async ({ page }) => {
    await keepCloud(page);
    await openAppWithCloud(page, { cloudData: mkData('gốc') });
    await waitCloudNote(page, 'gốc');
    await page.waitForTimeout(300);
    await page.evaluate(() => { vaultLocalMax = 0; window.pushMyFinCloudVault = () => {}; });
    await add(page, 'ghi lúc mất mạng', 'tx_1796000000003_aa');
    await page.waitForFunction(async () => { const v = await LocalBig.get('vault'); return v && v.json.includes('ghi lúc mất mạng'); });
    await reopen(page);
    await page.waitForFunction(() => Object.values(window.__cloud.docs).some((d) => d.serialized.includes('ghi lúc mất mạng')));
    expect(await notes(page)).toEqual(['ghi lúc mất mạng', 'gốc']);
  });

  const yearDocs = () => {
    const docs = { main_state: { serialized: JSON.stringify({ ...FLAGS, assets: [], salesHistory: [], transactions: [], txSplit: 1 }), updatedAt: ago(1) } };
    for (let y = 2017; y <= 2026; y++) docs['tx_' + y] = { serialized: JSON.stringify([mkTx('năm ' + y, `${y}-05-01`, `tx_17${y}0000000_ab`)]), updatedAt: y === 2026 ? ago(1) : ago(40 + 2026 - y) };
    return docs;
  };

  test('mở lại app chỉ tải phần có thay đổi; vẫn đủ mọi năm; thiết bị khác sửa năm cũ thì vẫn nhận được', async ({ page }) => {
    await keepCloud(page);
    await openAppWithCloud(page, { cloudDocs: yearDocs() });
    await page.waitForFunction(() => store.transactions.length === 10);
    expect((await page.evaluate(() => window.__cloud.sent[0])).length).toBe(11);          // lần đầu: tải hết
    await page.waitForFunction(async () => Boolean(await LocalBig.get('cloudMeta')));
    await reopen(page);
    await page.waitForFunction(() => window.__cloud.sent && window.__cloud.sent.length > 0);
    expect(await page.evaluate(() => window.__cloud.sent[0])).toEqual(['main_state', 'tx_2026']);
    await page.waitForTimeout(300);
    expect((await notes(page)).length).toBe(10);
    // Thiết bị khác sửa khoản năm 2018 trong lúc app đóng
    await page.evaluate(() => { window.__cloud.docs.tx_2018 = { serialized: JSON.stringify([{ id: 'tx_1720180000000_ab', date: '2018-05-01', type: 'expense', category: 'khac', amount: 1000, note: 'sửa 2018' }]), updatedAt: new Date().toISOString() }; });
    await reopen(page);
    await page.waitForFunction(() => store.transactions.some((t) => t.note === 'sửa 2018'));
    expect(await page.evaluate(() => window.__cloud.sent[0])).toEqual(['main_state', 'tx_2018', 'tx_2026']);
    expect((await notes(page)).length).toBe(10);
    // Máy này sửa một khoản năm 2019: chỉ ghi đúng phần đó, không đụng các năm khác
    const edit = async (from, to) => {
      await page.evaluate(([from, to]) => { store.transactions.find((t) => t.note === from).note = to; persistStore(); flushCloudPush(); }, [from, to]);
      await page.waitForFunction((to) => window.__cloud.docs.tx_2019.serialized.includes(to), to);
    };
    await edit('năm 2019', 'lần đầu');   // lần lưu đầu: app bổ sung trường cho dữ liệu kiểu cũ ở mọi năm
    const before = await page.evaluate(() => JSON.stringify(window.__cloud.docs.tx_2020));
    await edit('lần đầu', 'sửa 2019');
    expect(await page.evaluate(() => JSON.stringify(window.__cloud.docs.tx_2020))).toBe(before);
  });

  test('bản sao trên máy quá 30 ngày hoặc thiếu một phần: tải lại toàn bộ; của tài khoản khác thì không dùng', async ({ page }) => {
    await keepCloud(page);
    await openAppWithCloud(page, { cloudDocs: yearDocs() });
    await page.waitForFunction(async () => Boolean(await LocalBig.get('cloudMeta')));
    const firstSent = async (change) => {
      await page.evaluate(change);
      await reopen(page);
      await page.waitForFunction(() => window.__cloud.sent && store.transactions.length === 10);
      const n = await page.evaluate(() => window.__cloud.sent[0].length);
      await page.waitForTimeout(300);
      return n;
    };
    expect(await firstSent(async () => { const m = await LocalBig.get('cloudMeta'); m.fullAt = Date.now() - 31 * 86400000; await LocalBig.write({ cloudMeta: m }); })).toBe(11);
    expect(await firstSent(async () => { await LocalBig.write({}, ['cloud:tx_2020']); })).toBe(11);
    expect(await firstSent(async () => { const m = await LocalBig.get('cloudMeta'); m.uid = 'nguoi_khac'; await LocalBig.write({ cloudMeta: m }); })).toBe(11);
    expect(await firstSent(async () => {})).toBe(2);
  });

  test('chưa nối được máy chủ (Firebase báo tạm là trống): không coi là Cloud trống, không báo xung đột oan', async ({ page }) => {
    await page.addInitScript(() => { const t = setInterval(() => { if (window.__cloud) { window.__cloud.tempEmpty = true; clearInterval(t); } }, 0); });
    await openAppWithCloud(page, { cloudData: mkData('cloud'), localData: mkData('sửa lúc mất mạng'), base: { uid, at: T0 }, dirty: true });
    await page.evaluate(() => { window.__cloud.tempEmpty = true; });
    await waitCloudNote(page, 'sửa lúc mất mạng');
    expect(await page.evaluate(async () => { await backupQueue; return readAutoBackups().filter((b) => /thiết bị khác/.test(b.reason)).length; })).toBe(0);
  });

  test('bản tự sao lưu kiểu cũ trong localStorage được chuyển sang vùng nhớ lớn, tải về vẫn được', async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('__inited')) return;
      sessionStorage.setItem('__inited', '1');
      localStorage.setItem('myfin_auto_backups_v1', JSON.stringify([{ at: '2026-12-01T01:00:00.000Z', reason: 'bản cũ', json: '{"transactions":[{"id":"t1","note":"cũ"}]}' }]));
    });
    await page.route('**/*', (r) => (r.request().url().startsWith('http://localhost:8765/') ? r.continue() : r.abort()));
    await page.goto('/index.html');
    const r = await page.evaluate(async () => { await backupQueue; return { ls: localStorage.getItem('myfin_auto_backups_v1'), list: readAutoBackups().map((b) => b.reason), json: await readAutoBackupJson(0) }; });
    expect(r).toEqual({ ls: null, list: ['bản cũ'], json: '{"transactions":[{"id":"t1","note":"cũ"}]}' });
    await page.evaluate(() => openSettingsModal());
    const dl = page.waitForEvent('download');
    await page.click('#autoBackupList button');
    expect((await dl).suggestedFilename()).toBe('MyFin_TuSaoLuu_2026-12-01.json');
  });

  test('đăng xuất xóa sạch cả vùng nhớ lớn (dữ liệu, bản sao Cloud, bản tự sao lưu)', async ({ page }) => {
    await openAppWithCloud(page, { cloudDocs: yearDocs() });
    await page.waitForFunction(async () => Boolean(await LocalBig.get('cloudMeta')));
    await page.evaluate(() => { vaultLocalMax = 0; saveAutoBackup(store, 'thử'); });
    await add(page, 'bí mật', 'tx_1796000000004_aa');
    await page.waitForFunction(async () => { const v = await LocalBig.get('vault'); return v && v.json.includes('bí mật'); });
    await page.evaluate(() => handleEmailSignOut());
    const left = await page.evaluate(async () => {
      await backupQueue; await new Promise((r) => setTimeout(r, 300));
      const db = await new Promise((r) => { const q = indexedDB.open('myfin', 1); q.onsuccess = () => r(q.result); });
      const keys = await new Promise((r) => { const q = db.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => r(q.result); });
      return { keys, ls: ['myfin_local_vault_v2', 'myfin_vault_idb_v1', 'myfin_auto_backups_v1'].filter((k) => (localStorage.getItem(k) || '0') !== '0') };
    });
    expect(left).toEqual({ keys: [], ls: [] });
  });

  test('service worker: mạng nhanh dùng bản mới; mạng treo quá 3 giây dùng bản đã lưu và vẫn cập nhật ở phía sau; mất mạng dùng bản đã lưu', async () => {
    const vm = require('vm');
    const code = require('fs').readFileSync(require('path').join(__dirname, '..', 'sw.js'), 'utf8');
    const run = async (net, { cached = 'cũ', url = 'https://x.test/index.html' } = {}) => {
      const saved = new Map(cached ? [[url, cached]] : []);
      const h = {}; const waits = []; const timers = [];
      const caches = { open: async () => ({ put: async (r, res) => { saved.set(r.url, res.body); }, addAll: async () => {} }), match: async (r) => (saved.has(r.url) ? { body: saved.get(r.url) } : undefined), keys: async () => [] };
      const self = { location: { origin: 'https://x.test' }, addEventListener: (n, f) => { h[n] = f; }, skipWaiting() {}, clients: { claim() {} } };
      vm.runInNewContext(code, { self, caches, URL, Promise, setTimeout: (f, ms, v) => { timers.push([f, ms, v]); }, Response: { error: () => ({ body: 'lỗi' }) },
        fetch: () => net().then((b) => ({ ok: true, body: b, clone() { return { body: b }; } })) });
      let out;
      h.fetch({ request: { method: 'GET', url, mode: 'navigate', destination: 'document' }, respondWith: (p) => { out = p; }, waitUntil: (p) => waits.push(p) });
      return { out, waits, saved, url, fireTimer: () => timers.forEach(([f, ms, v]) => { expect(ms).toBe(3000); f(v); }) };
    };
    let r = await run(async () => 'mới');
    expect((await r.out).body).toBe('mới');
    await Promise.all(r.waits); expect(r.saved.get(r.url)).toBe('mới');
    let release; r = await run(() => new Promise((res) => { release = res; }));
    r.fireTimer();
    expect((await r.out).body).toBe('cũ');
    release('mới'); await Promise.all(r.waits); expect(r.saved.get(r.url)).toBe('mới');
    r = await run(() => new Promise((res) => { release = res; }), { cached: null });
    r.fireTimer(); release('mới'); expect((await r.out).body).toBe('mới');       // chưa có bản lưu thì vẫn chờ mạng
    r = await run(() => Promise.reject(new Error('mất mạng')));
    expect((await r.out).body).toBe('cũ');
  });
});

test.describe('Ghi lại khoản cũ, nhắc sao lưu (v41)', () => {
  test('"Ghi lại cho hôm nay": thêm khoản mới theo form, khoản cũ giữ nguyên, trừ Tiền mặt, Hoàn tác được', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => {
      store.autoSyncCash = true; store.cashBalance = 1000000; store.categoryBudgets = {};
      store.transactions = [{ id: 'cu', date: '2026-01-05', hour: '08h', type: 'expense', category: 'an_uong', amount: 35000, note: 'Cà phê', cashSyncedEffect: 0 }];
      openEditTxModal('cu');
      document.getElementById('editTxAmount').value = '40,000';
    });
    await page.click('#editTxRepeatBtn');
    const r = await page.evaluate(() => ({ n: store.transactions.length, moi: store.transactions[0], cu: store.transactions.find((t) => t.id === 'cu'), cash: store.cashBalance, today: getRealTodayISO(), hidden: document.getElementById('editTxModal').classList.contains('hidden') }));
    expect(r.n).toBe(2);
    expect(r.moi).toMatchObject({ date: r.today, type: 'expense', category: 'an_uong', amount: 40000, note: 'Cà phê', cashSyncedEffect: -40000 });
    expect(r.cu).toMatchObject({ date: '2026-01-05', amount: 35000 });
    expect(r.cash).toBe(960000);
    expect(r.hidden).toBe(true);
    await page.getByRole('button', { name: 'Hoàn tác' }).click();
    expect(await page.evaluate(() => [store.transactions.map((t) => t.id), store.cashBalance])).toEqual([['cu'], 1000000]);
    expect(errors).toEqual([]);
  });

  test('ghi lại: tắt "Tự động" thì không đụng Tiền mặt; khoản Đầu tư không có nút; vượt ngân sách thì nhắc', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      store.autoSyncCash = false; store.cashBalance = 500; store.categoryBudgets = { an_uong: 50000 };
      store.transactions = [
        { id: 'a', date: getRealTodayISO(), type: 'expense', category: 'an_uong', amount: 35000, note: 'Ăn trưa' },
        { id: 'b', date: '2026-01-05', type: 'income', category: 'dau_tu', amount: 9000, note: 'Cổ tức' }];
      openEditTxModal('b');
      const hiddenDauTu = document.getElementById('editTxRepeatBtn').classList.contains('hidden');
      openEditTxModal('a');
      const hiddenThuong = document.getElementById('editTxRepeatBtn').classList.contains('hidden');
      repeatEditingTx();
      return { hiddenDauTu, hiddenThuong, cash: store.cashBalance, n: store.transactions.length, toast: document.getElementById('toastSlot').textContent };
    });
    expect(r).toMatchObject({ hiddenDauTu: true, hiddenThuong: false, cash: 500, n: 3 });
    expect(r.toast).toContain('vượt ngân sách');
  });

  test('nhắc sao lưu: đủ 6 tháng và đủ dữ liệu mới nhắc; tính từ lúc nhập, không theo ngày mua; Để sau 1 tháng; xuất file thì hết nhắc', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const D = 86400000; const shown = () => { renderBackupHint(); return !document.getElementById('backupHint').classList.contains('hidden'); };
      const iso = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
      const fill = (n, daysAgo, date) => { store.transactions = Array.from({ length: n }, (_, i) => ({ id: `tx_${Date.now() - daysAgo * D + i}_ab`, date: date || iso(Date.now() - daysAgo * D), type: 'expense', category: 'khac', amount: 1000, note: 'x' })); };
      const out = {};
      fill(20, 300); out.itDuLieu = shown();
      fill(80, 10, '2020-01-01'); out.moiDungNhapNgayCu = shown();
      fill(80, 300); out.chuaLanNao = shown();
      snoozeBackupHint(); out.sauDeSau = shown();
      localStorage.setItem('myfin_backup_snooze_v1', iso(Date.now() - D)); out.hetHanDeSau = shown();
      store.lastBackupAt = iso(Date.now() - 100 * D); out.moi100Ngay = shown();
      store.lastBackupAt = iso(Date.now() - 200 * D); out.qua200Ngay = shown();
      store.transactions = []; store.assets = createSampleStore().assets; store.lastBackupAt = ''; out.mau = shown();
      fill(80, 300); shown();
      return out;
    });
    expect(r).toEqual({ itDuLieu: false, moiDungNhapNgayCu: false, chuaLanNao: true, sauDeSau: false, hetHanDeSau: true, moi100Ngay: false, qua200Ngay: true, mau: false });
    const dl = page.waitForEvent('download');
    await page.click('#backupHintBtn');
    const saved = JSON.parse(require('fs').readFileSync(await (await dl).path(), 'utf8'));
    expect(saved.data.transactions.length).toBe(80);
    expect(await page.evaluate(() => [store.lastBackupAt === getRealTodayISO(), document.getElementById('backupHint').classList.contains('hidden'), migrateStoreIfNeeded(JSON.parse(JSON.stringify(store))).lastBackupAt === store.lastBackupAt])).toEqual([true, true, true]);
  });
});

test.describe('Giao diện mới (v42)', () => {
  test('đầu tab Đầu tư: nút Khác mở / đóng, đủ 3 việc và mở đúng màn; "Gồm tiền mặt" thêm phần tiền mặt vào biểu đồ và tổng; chạm biểu đồ mở nhóm', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(DATE_HELPER);
    await page.evaluate(() => {
      store.autoSyncCash = true; store.cashBalance = 1000000; store.includeCashInAllocation = false;
      store.assets = [
        __stock('AAA', [{ id: 'l1', date: __d(30), quantity: 100, unitPrice: 10000 }]),
        { ...__stock('VG', [{ id: 'l2', date: __d(30), quantity: 1, unitPrice: 3000000 }], [], 3000000), channel: 'vang' }];
      switchTab('portfolio');
    });
    await expect(page.locator('#pfMoreMenu')).toBeHidden();
    await page.click('#pfMoreBtn');
    expect(await page.locator('#pfMoreMenu button').allInnerTexts()).toEqual(['Cập nhật giá', 'Nhập nhanh nhiều mã', 'Đối chiếu danh mục']);
    await page.click('#pfReconcileBtn');
    await expect(page.locator('#reconcileModal')).toBeVisible();
    await expect(page.locator('#pfMoreMenu')).toBeHidden();
    await page.evaluate(() => closeModal('reconcileModal'));
    const read = () => page.evaluate(() => ({ total: document.getElementById('pfNetWorth').textContent, arcs: document.querySelectorAll('#pfAllocationDonut circle').length, legend: document.getElementById('pfAllocationLegend').innerText.replace(/\s+/g, ' ').trim() }));
    expect(await read()).toEqual({ total: '4,000,000 ₫', arcs: 2, legend: 'Vàng 75.0% Cổ phiếu 25.0%' });
    await page.check('#pfIncludeCashCheck');
    expect(await read()).toEqual({ total: '5,000,000 ₫', arcs: 3, legend: 'Vàng 60.0% Cổ phiếu 20.0% Tiền mặt 20.0%' });
    await page.locator('#pfAllocationLegend button', { hasText: 'Cổ phiếu' }).click();
    expect(await page.evaluate(() => pfChannelFilter)).toBe('co_phieu');
    await page.click('#pfAutoSyncCashBtn');
    expect(await page.evaluate(() => [store.autoSyncCash, store.cashBalance])).toEqual([false, 1000000]);
    expect(errors).toEqual([]);
  });

  test('màn hẹp 320px, số hàng tỷ: không tràn ngang ở cả ba tab, sáng và tối', async ({ page }) => {
    await openApp(page);
    await page.setViewportSize({ width: 320, height: 640 });
    const r = await page.evaluate(() => {
      const s = createSampleStore(); store.assets = s.assets; store.transactions = s.transactions; store.salesHistory = s.salesHistory;
      store.assets[0].marketPrice *= 40;
      const out = [];
      for (const th of ['light', 'dark']) { applyTheme(th); for (const t of ['quick_add', 'cashflow', 'portfolio']) { switchTab(t); out.push(document.documentElement.scrollWidth - innerWidth); } }
      const n = document.getElementById('pfNetWorth'); out.push(n.scrollWidth - n.clientWidth);
      return out;
    });
    expect(r).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  test('bộ màu dịu (v43): đổi khi hiển thị, không sửa dữ liệu; màu lạ giữ nguyên; các nhóm không trùng màu', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const before = JSON.stringify(store.expenseCategories);
      store.transactions = createSampleStore().transactions; switchTab('cashflow');
      const cols = store.expenseCategories.map(catColor); const ch = ASSET_CHANNELS.map((c) => c.color);
      return { moving: catColor(store.expenseCategories.find((c) => c.id === 'di_chuyen')), custom: catColor({ id: 'x', color: '#123456' }), none: catColor(null),
        uniq: [new Set(cols).size === cols.length, new Set(ch).size === ch.length], same: JSON.stringify(store.expenseCategories) === before };
    });
    expect(r).toEqual({ moving: '#4C82C3', custom: '#123456', none: '#71717A', uniq: [true, true], same: true });
  });
});

test.describe('v46: câu lệnh AI cho Crypto, thẻ tổng Thu chi', () => {
  test('Câu lệnh AI nhóm Crypto có loại Earn; dòng ví dụ của nó nhập vào đúng (Earn giá vốn 0)', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      openBulkImportModal();
      const ch = document.getElementById('biChannel');
      const promptOf = (v) => { ch.value = v; biOnChannelChange(); return document.getElementById('biAiPrompt').textContent; };
      const stock = promptOf('co_phieu'), saving = promptOf('tiet_kiem'), crypto = promptOf('crypto');
      document.getElementById('biText').value = crypto.split('Ví dụ:')[1].trim();
      biRender();
      const rows = biParse().map((x) => [x.ticker || x.code, x.kind, x.qty, x.date]);
      return { crypto, rows, stockBack: promptOf('co_phieu') === stock, saving, stock };
    });
    expect(r.crypto).toMatch(/Mã; Earn; Số lượng; Ngày/);
    expect(r.stock).not.toMatch(/Earn/);
    expect(r.stock).toMatch(/CP thưởng/);
    expect(r.saving).toMatch(/tiết kiệm/);
    expect(r.stockBack).toBe(true);
    expect(r.rows.map((x) => x.slice(1))).toEqual([
      ['buy', 0.00056, '2026-12-05'], ['sell', 0.05, '2026-12-06'], ['reward', 0.0021, '2026-12-15']
    ]);
  });

  test('Thẻ tổng Thu chi: dòng phụ đúng khi còn dư, chi vượt thu, chưa có thu, chưa có khoản nào; nút Ghi thu chi mở Nhập nhanh', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const n = new Date();
      const d = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
      const read = (txs) => {
        store.transactions = txs.map((t, i) => ({ id: 'v46_' + i, date: d, category: t[0] === 'income' ? 'luong' : 'an_uong', note: 'x', type: t[0], amount: t[1] }));
        switchTab('cashflow'); renderCashflowTab();
        return (document.getElementById('cfSavingsPct').textContent + ' ' + document.getElementById('cfSavingsLabel').textContent).trim();
      };
      const out = [read([['income', 1000], ['expense', 250]]), read([['income', 1000], ['expense', 1500]]), read([['expense', 1500]]), read([])];
      document.getElementById('cfAddBtn').click();
      return { out, qa: !document.getElementById('tab-quick_add')?.classList.contains('hidden') };
    });
    expect(r.out).toEqual(['75.0% thu nhập còn giữ lại', 'Chi nhiều hơn thu', 'Chưa có khoản thu trong kỳ này', 'Chưa có khoản nào trong kỳ này']);
    expect(r.qa).toBe(true);
  });
});

test.describe('v47: trang Nhập nhanh', () => {
  test('Số tiền dài tự nhỏ chữ, không bị cắt; máy thấp thì phím số không che ô ghi chú; lưu xong ô số trống', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await openApp(page);
    const r = await page.evaluate(async () => {
      document.getElementById('sampleBanner').style.setProperty('display', 'none', 'important');
      switchTab('quick_add'); window.scrollTo(0, 0);
      await document.fonts.ready;
      const inp = document.getElementById('qaAmountInput');
      const row = document.getElementById('qaAmountRow');
      const state = () => ({ v: inp.value, cut: inp.scrollWidth > inp.clientWidth + 1, fits: row.scrollWidth <= row.clientWidth, size: parseFloat(getComputedStyle(inp).fontSize), w: inp.clientWidth });
      qaKeypad('5'); const one = state();
      qaKeypad('CLEAR'); for (const d of '999999999999') qaKeypad(d);
      const long = state();
      qaKeypad('CLEAR'); tapDenom(50000); const denom = state();
      const box = (id) => document.getElementById(id).getBoundingClientRect();
      const covered = box('qaNoteInput').bottom > box('qaKeypadCard').top;
      const n = store.transactions.length;
      selectQaCategory('an_uong');
      const on = [...document.querySelectorAll('.qa-cat')].map((b) => b.getAttribute('aria-pressed'));
      document.getElementById('qaNoteInput').value = 'Ăn trưa'; saveQuickAdd();
      return { one, long, denom, covered, on, added: store.transactions.length - n, tx: [store.transactions[0].amount, store.transactions[0].category], after: inp.value };
    });
    for (const s of [r.one, r.long, r.denom]) { expect(s.cut).toBe(false); expect(s.fits).toBe(true); }
    expect(r.long.v).toBe('999,999,999,999');
    expect(r.long.size).toBeLessThanOrEqual(r.one.size);
    expect(r.long.w).toBeGreaterThan(r.denom.w);
    expect(r.denom.v).toBe('50,000');
    expect(r.covered).toBe(false);
    expect(r.on.filter((x) => x === 'true').length).toBe(1);
    expect(r.on.length).toBe(6);
    expect([r.added, ...r.tx, r.after]).toEqual([1, 50000, 'an_uong', '']);
  });
});

test('v48: icon trong manifest có số phiên bản (?v=) và tải được, để Android nhận logo mới', async ({ page }) => {
  await openApp(page);
  const icons = await page.evaluate(async () => {
    const m = await (await fetch('./manifest.json')).json();
    return Promise.all(m.icons.map(async (i) => {
      const bmp = await createImageBitmap(await (await fetch(i.src)).blob());
      return { src: i.src, ok: `${bmp.width}x${bmp.height}` === i.sizes };
    }));
  });
  expect(icons.length).toBe(2);
  for (const i of icons) { expect(i.src).toMatch(/\.png\?v=\d+$/); expect(i.ok).toBe(true); }
});

test.describe('v49: nhắc đăng nhập', () => {
  test('Chưa đăng nhập: đủ 10 khoản thật mới nhắc, không tính dữ liệu mẫu, mất mạng không nhắc, Để sau 14 ngày, ẩn lời nhắc sao lưu', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(() => {
      const vis = (id) => !document.getElementById(id).classList.contains('hidden');
      const show = () => { renderAll(); return vis('loginHint'); };
      const old = Date.now() - 200 * 86400000;
      const add = (n) => { store.transactions = store.transactions.filter((t) => !/^tx_\d{13}_/.test(t.id)).concat(Array.from({ length: n }, (_, i) => ({ id: `tx_${old + i}_z`, date: '2026-01-05', type: 'expense', category: 'an_uong', amount: 1000, note: 'x' }))); };
      const out = {};
      switchTab('cashflow');
      window.__myfinSignedIn = false;
      out.mau = show();
      add(9); out.chin = show();
      window.__myfinSignedIn = undefined; add(60); out.matMang = show();
      window.__myfinSignedIn = true; out.daDangNhap = show();
      out.saoLuuKhiDaDangNhap = vis('backupHint');
      window.__myfinSignedIn = false; out.nhac = show(); out.saoLuuKhiNhac = vis('backupHint');
      localStorage.setItem('myfin_sync_base_v1', '{"uid":"u1","at":{}}'); out.daCoTaiKhoan = show(); localStorage.removeItem('myfin_sync_base_v1');
      show(); document.getElementById('loginHintLater').click(); out.deSau = show();
      const k = localStorage.getItem('myfin_login_snooze_v1');
      out.ngay = daysBetweenISO(getRealTodayISO(), k);
      localStorage.setItem('myfin_login_snooze_v1', getRealTodayISO()); out.hetHan = show();
      switchTab('quick_add'); out.nhapNhanh = vis('loginHint'); switchTab('portfolio'); out.dauTu = vis('loginHint');
      out.trongStore = JSON.stringify(store).includes('login_snooze');
      document.getElementById('loginHintBtn').click(); out.moDangNhap = vis('authModal');
      return out;
    });
    expect(r).toEqual({ mau: false, chin: false, matMang: false, daDangNhap: false, saoLuuKhiDaDangNhap: true, nhac: true, saoLuuKhiNhac: false, daCoTaiKhoan: false, deSau: false, ngay: 14, hetHan: true, nhapNhanh: false, dauTu: true, trongStore: false, moDangNhap: true });
    expect(errors).toEqual([]);
  });

  // Mở app khi chưa đăng nhập, có sẵn 12 khoản trên máy; rồi đăng nhập qua đúng hàm của nút Đăng nhập
  const openSignedOut = async (page, cloudDocs) => {
    const tx = Array.from({ length: 12 }, (_, i) => ({ id: `that_${i}`, date: '2026-01-05', hour: '08h', type: 'expense', category: 'an_uong', amount: 1000 + i, note: 'x' }));
    await page.addInitScript(() => { Object.defineProperty(window, '__fakeUser', { configurable: true, get: () => window.__user || null, set: () => {} }); });
    const errors = await openAppWithCloud(page, { cloudDocs, localData: { ...FLAGS, transactions: tx, assets: [], salesHistory: [] } });
    await page.evaluate(() => switchTab('cashflow'));
    await expect(page.locator('#loginHint')).toBeVisible();
    return errors;
  };
  const signIn = (page, mode) => page.evaluate(async (m) => {
    window.__user = { uid: 'u1', email: 'a@b.c', isAnonymous: false };
    await window.submitMyFinEmailAuth(m, 'a@b.c', 'x');
    window.__authCb(window.__user);
  }, mode);

  test('Từ lời nhắc, tạo tài khoản mới: lời nhắc ẩn, dữ liệu trên máy lên Cloud đủ', async ({ page }) => {
    const errors = await openSignedOut(page, {});
    await signIn(page, 'signup');
    await expect(page.locator('#loginHint')).toBeHidden();
    await expect.poll(() => page.evaluate(() => { const d = window.__cloud.docs.tx_2026; return d ? JSON.parse(d.serialized).length : 0; })).toBe(12);
    expect(await page.evaluate(() => store.transactions.length)).toBe(12);
    expect(errors).toEqual([]);
  });

  test('Từ lời nhắc, đăng nhập tài khoản đã có dữ liệu: Cloud giữ nguyên, dữ liệu trên máy được tự sao lưu', async ({ page }) => {
    const at = '2026-01-01T00:00:00.000Z';
    const errors = await openSignedOut(page, {
      main_state: { serialized: JSON.stringify({ ...FLAGS, transactions: [], txSplit: 1, assets: [], salesHistory: [] }), updatedAt: at },
      tx_2026: { serialized: JSON.stringify([{ id: 'cloud_1', date: '2026-02-02', hour: '08h', type: 'expense', category: 'an_uong', amount: 777, note: 'cloud' }]), updatedAt: at }
    });
    await signIn(page, 'login');
    await expect.poll(() => page.evaluate(() => store.transactions.map((t) => t.id))).toEqual(['cloud_1']);
    expect(await page.evaluate(() => JSON.parse(window.__cloud.docs.tx_2026.serialized).map((t) => t.id))).toEqual(['cloud_1']);
    await expect.poll(() => page.evaluate(async () => { const n = readAutoBackups().length; for (let i = 0; i < n; i++) { const d = JSON.parse(await readAutoBackupJson(i)); if (d.transactions.filter((x) => /^that_/.test(x.id)).length === 12) return true; } return false; })).toBe(true);
    await expect(page.locator('#loginHint')).toBeHidden();
    expect(errors).toEqual([]);
  });
});

test('v50: Ghi nhanh — chọn đúng khoản hay lặp lại, chạm chỉ điền sẵn, bấm số thì thay số tiền, Lưu ghi đúng, màn thấp không che ghi chú', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const errors = await openApp(page);
  await page.evaluate(DATE_HELPER);
  const r = await page.evaluate(() => {
    let k = 0;
    const t = (n, note, amount, o = {}) => ({ id: 'g' + k++, date: __d(n), hour: '08h', type: 'expense', category: 'an_uong', amount, note, ...o });
    store.autoSyncCash = false; store.categoryBudgets = {}; store.assets = []; store.salesHistory = [];
    const chips = () => [...document.querySelectorAll('#qaQuickList button')].map((b) => b.textContent.trim());
    const hidden = () => document.getElementById('qaQuickRow').classList.contains('hidden');
    const out = {};
    store.transactions = [t(0, 'Một lần', 1000)]; switchTab('quick_add'); out.chuaCo = hidden();
    store.transactions = [
      t(1, 'Cà phê', 40000), t(2, 'cà phê', 35000), t(3, 'Cà phê', 35000), t(4, 'Cà Phê', 35000),
      t(1, 'Gửi xe', 5000, { category: 'di_chuyen' }), t(2, 'Gửi xe', 5000, { category: 'di_chuyen' }),
      t(70, 'Cũ rồi', 9000), t(80, 'Cũ rồi', 9000), t(-1, 'Ngày mai', 9000), t(-2, 'Ngày mai', 9000),
      t(1, 'Tiền nhà', 5000000, { id: 'tx_rec_1_2026-11' }), t(31, 'Tiền nhà', 5000000, { id: 'tx_rec_1_2026-10' }),
      t(1, 'Lương', 9000000, { type: 'income', category: 'luong_chinh' }), t(31, 'Lương', 9000000, { type: 'income', category: 'luong_chinh' }),
      t(1, 'Cổ tức', 100, { type: 'income', category: 'dau_tu' }), t(2, 'Cổ tức', 100, { type: 'income', category: 'dau_tu' })];
    renderQuickAddTab(); out.chi = chips();
    setQaType('income'); out.thu = chips(); setQaType('expense');
    const n = store.transactions.length; const amt = () => document.getElementById('qaAmountInput').value;
    setQaQuickDate('yesterday');
    document.querySelectorAll('#qaQuickList button')[1].click();
    out.dien = [amt(), qaCategoryId, document.getElementById('qaNoteInput').value, store.transactions.length - n];
    tapDenom(1000); out.cong = amt(); qaKeypad('0'); out.noi = amt();
    document.querySelectorAll('#qaQuickList button')[1].click(); qaKeypad('7'); qaKeypad('000'); out.thay = amt();
    window.scrollTo(0, 0);
    out.che = document.getElementById('qaNoteInput').getBoundingClientRect().bottom > document.getElementById('qaKeypadCard').getBoundingClientRect().top;
    saveQuickAdd();
    const s = store.transactions[0]; out.luu = [s.amount, s.category, s.note, s.date === __d(1), store.transactions.length - n, amt()];
    return out;
  });
  expect(r).toEqual({ chuaCo: true, chi: ['Cà phê35,000', 'Gửi xe5,000'], thu: ['Lương9,000,000'], dien: ['5,000', 'di_chuyen', 'Gửi xe', 0], cong: '6,000', noi: '60,000', thay: '7,000', che: false, luu: [7000, 'di_chuyen', 'Gửi xe', true, 1, ''] });
  expect(errors).toEqual([]);
});

test.describe('v52: Nhập nhanh nhiều mã — lệnh trùng', () => {
  const setup = async (page) => {
    const errors = await openApp(page);
    await page.evaluate(() => {
      store.assets = []; store.transactions = []; store.salesHistory = []; store.cashBalance = 0;
      window.__paste = (ch, text) => {
        openBulkImportModal(); document.getElementById('biChannel').value = ch; biOnChannelChange();
        document.getElementById('biText').value = text; biRender();
        return biRows.map((r) => [r.dup || '', Boolean(r.skip), r.err]);
      };
      window.__btn = () => { const b = document.getElementById('biSubmit'); return [b.disabled, b.textContent]; };
    });
    return errors;
  };
  const A = 'AAA; Mua; 200; 10000; 01/12/2026\nAAA; CP thưởng; 20; 02/12/2026\nAAA; Cổ tức; 95000; 03/12/2026\nAAA; Bán; 100; 12000; 04/12/2026';

  test('dán lại đúng danh sách cũ: mua (đã bán bớt), CP thưởng, cổ tức, bán đều nhận ra và bỏ qua; chỉ lệnh mới được ghi', async ({ page }) => {
    const errors = await setup(page);
    const r = await page.evaluate(async (A) => {
      const out = { first: __paste('co_phieu', A) }; await biSubmit();
      const snap = () => JSON.stringify([store.assets.map((a) => [a.lots, a.dividends, a.costAdjust]), store.salesHistory, store.transactions]);
      const before = snap();
      out.again = __paste('co_phieu', A); out.btn = __btn(); await biSubmit(); out.same = snap() === before;
      closeModal('bulkImportModal');
      out.mix = __paste('co_phieu', A + '\nAAA; Mua; 100; 11000; 05/12/2026\nAAA; Mua; 200; 10100; 01/12/2026'); out.mixBtn = __btn();
      await biSubmit();
      out.lots = store.assets[0].lots.map((l) => [l.date, l.unitPrice]); out.sales = store.salesHistory.length; out.toast = document.getElementById('toastSlot').textContent.trim();
      return out;
    }, A);
    expect(r.first).toEqual(Array(4).fill(['', false, '']));
    expect(r.again).toEqual(Array(4).fill(['saved', true, '']));
    expect(r.btn).toEqual([true, 'Các dòng này đã có trong app']);
    expect(r.same).toBe(true);
    expect(r.mix.slice(4)).toEqual([['', false, ''], ['', false, '']]);
    expect(r.mixBtn).toEqual([false, 'Nhập 2 dòng vào danh mục']);
    expect(r.lots.length).toBe(4);
    expect(r.sales).toBe(1);
    expect(r.toast).toContain('bỏ qua 4 dòng trùng');
    expect(errors).toEqual([]);
  });

  test('bấm Vẫn nhập thì ghi thêm; hai dòng giống nhau trong danh sách chỉ nhắc; đếm đúng số lệnh đã có; Thay toàn bộ thì không kiểm tra', async ({ page }) => {
    const errors = await setup(page);
    const r = await page.evaluate(async () => {
      const L = 'BBB; Mua; 100; 20000; 01/12/2026'; const out = {};
      out.twin = __paste('co_phieu', L + '\n' + L); out.twinText = document.querySelector('.bi-dup').textContent; out.twinBtn = __btn()[1];
      document.querySelector('.bi-dup button').click(); out.twinSkip = biRows.map((x) => Boolean(x.skip)); await biSubmit();
      out.n1 = store.assets[0].lots.length;
      out.two = __paste('co_phieu', L + '\n' + L);
      document.querySelector('.bi-dup button').click(); out.kept = biRows.map((x) => Boolean(x.skip)); await biSubmit();
      out.n2 = store.assets[0].lots.length;
      out.reset = __paste('co_phieu', L);
      document.querySelector('input[name="biMode"][value="replace"]').checked = true; biRender(); out.replace = biRows.map((x) => x.dup || '');
      out.quy = __paste('quy_dau_tu', L);
      return out;
    });
    expect(r.twin).toEqual([['', false, ''], ['twin', false, '']]);
    expect(r.twinText).toContain('Giống một dòng ở trên');
    expect(r.twinBtn).toBe('Nhập 2 dòng vào danh mục');
    expect(r.twinSkip).toEqual([false, true]);
    expect(r.n1).toBe(1);
    expect(r.two).toEqual([['saved', true, ''], ['twin', false, '']]);
    expect(r.kept).toEqual([false, false]);
    expect(r.n2).toBe(3);
    expect(r.reset).toEqual([['saved', true, '']]);
    expect(r.replace).toEqual(['']);
    expect(r.quy).toEqual([['', false, '']]);
    expect(errors).toEqual([]);
  });

  test('mã đã bán hết: dán lại cả lệnh mua và bán không ghi lặp; crypto Earn và số lẻ', async ({ page }) => {
    const errors = await setup(page);
    const r = await page.evaluate(async () => {
      const S = 'CCC; Mua; 100; 20000; 01/12/2026\nCCC; Bán; 100; 25000; 02/12/2026'; const out = {};
      __paste('co_phieu', S); await biSubmit();
      out.sold = __paste('co_phieu', S); closeModal('bulkImportModal');
      const C = 'BTC; Mua; 0.00056; 1158000000; 05/12/2026\nBTC; Earn; 0.0021; 06/12/2026';
      __paste('crypto', C); await biSubmit();
      out.crypto = __paste('crypto', C + '\nBTC; Mua; 0.00057; 1158000000; 05/12/2026');
      return out;
    });
    expect(r.sold).toEqual([['saved', true, ''], ['saved', true, '']]);
    expect(r.crypto).toEqual([['saved', true, ''], ['saved', true, ''], ['', false, '']]);
    expect(errors).toEqual([]);
  });
});

test.describe('v53: Cloud từ chối kết nối (App Check, mạng chặn)', () => {
  const AT = '2026-12-01T00:00:00.000Z';
  const splitDocs = () => ({
    main_state: { serialized: JSON.stringify({ ...FLAGS, assets: [], salesHistory: [], transactions: [], txSplit: 1 }), updatedAt: AT },
    tx_2026: { serialized: JSON.stringify([mkTx('cloud')]), updatedAt: AT }
  });
  const reopen = async (page, flags) => {
    await page.addInitScript((f) => { window.__fakeUser = { uid: 'u1', email: 'a@b.c', isAnonymous: false }; window.__cloud = { docs: JSON.parse(sessionStorage.getItem('docs') || '{}'), writes: 0, ...f }; }, flags);
    await page.evaluate(() => sessionStorage.setItem('docs', JSON.stringify(window.__cloud.docs)));
    await page.reload();
    await page.waitForFunction(() => typeof store === 'object' && typeof window.pushMyFinCloudVault === 'function');
  };
  const online = (page) => page.evaluate(() => window.dispatchEvent(new Event('online')));

  for (const known of [true, false]) {
    test(`bị từ chối một lần lúc mở app (${known ? 'máy đã từng đồng bộ' : 'máy mới'}): không được hiểu nhầm là kiểu 1 document rồi mất Thu chi`, async ({ page }) => {
      const errors = await openAppWithCloud(page, { cloudDocs: splitDocs() });
      await page.waitForFunction(() => store.transactions.some((x) => x.note === 'cloud'));
      if (!known) await page.evaluate(async () => { localStorage.clear(); await new Promise((ok) => { const q = indexedDB.databases ? indexedDB.databases() : Promise.resolve([]); q.then((l) => { l.forEach((d) => indexedDB.deleteDatabase(d.name)); setTimeout(ok, 200); }); }); });
      await reopen(page, { denyColOnce: true });
      await page.waitForFunction(() => window.__cloud.denied === 1);
      await page.waitForTimeout(600);
      if (known) expect(await page.evaluate(() => store.transactions.map((x) => x.note))).toEqual(['cloud']);
      await online(page);
      await page.waitForFunction(() => store.transactions.length === 1 && store.transactions[0].note === 'cloud');
      expect(await page.evaluate(() => JSON.parse(window.__cloud.docs.main_state.serialized).txSplit)).toBe(1);
      expect(errors).toEqual([]);
    });
  }

  test('bị từ chối hoàn toàn: có báo, giữ khoản vừa ghi trên máy, hết bị chặn thì tự đưa lên đủ', async ({ page }) => {
    const errors = await openAppWithCloud(page, { cloudDocs: splitDocs() });
    await page.waitForFunction(() => store.transactions.some((x) => x.note === 'cloud'));
    await reopen(page, { denyAll: true });
    await expect(page.locator('#toastSlot')).toContainText('Chưa kết nối được Cloud');
    expect(await page.evaluate(() => document.getElementById('accountDot').title)).toContain('Chưa đồng bộ');
    await page.evaluate(() => { store.transactions.unshift({ id: 'tx_1796000000009_zz', date: '2026-12-23', type: 'expense', category: 'khac', amount: 1000, note: 'thử' }); persistStore(); flushCloudPush(); });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => [store.transactions.length, JSON.parse(window.__cloud.docs.tx_2026.serialized).length])).toEqual([2, 1]);
    await page.evaluate(() => { window.__cloud.denyAll = false; });
    await online(page);
    await expect.poll(() => page.evaluate(() => JSON.parse(window.__cloud.docs.tx_2026.serialized).map((x) => x.note).sort())).toEqual(['cloud', 'thử']);
    expect(await page.evaluate(() => [store.transactions.length, JSON.parse(window.__cloud.docs.main_state.serialized).transactions.length, document.getElementById('accountDot').title])).toEqual([2, 0, '']);
    expect(errors).toEqual([]);
  });

  test('đang dùng thì bị từ chối: không gộp Thu chi vào main_state, hết chặn thì lưu tiếp', async ({ page }) => {
    const errors = await openAppWithCloud(page, { cloudDocs: splitDocs() });
    await page.waitForFunction(() => store.transactions.some((x) => x.note === 'cloud'));
    await page.evaluate(() => { window.__cloud.denyAll = true; store.transactions[0].note = 'sửa'; persistStore(); flushCloudPush(); });
    await page.waitForTimeout(400);
    await page.evaluate(() => { window.__cloud.denyAll = false; });
    await online(page);
    await waitCloudNote(page, 'sửa');
    expect(await page.evaluate(() => JSON.parse(window.__cloud.docs.main_state.serialized).transactions)).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test('v54: mỗi dịp lễ có cảnh màn hình chờ riêng, đúng lời chào, chữ không bị cắt trên máy nhỏ, chỉ giữ cảnh đang dùng', async ({ page }) => {
  test.setTimeout(90000);
  const CASES = [['2026-12-20', 'Merry Christmas'], ['2026-12-31', 'Happy New Year', '2027'], ['2028-01-02', 'Happy New Year', '2028'], ['2027-02-05', 'Chào xuân Đinh Mùi 2027'],
    ['2026-02-13', "Happy Valentine's Day"], ['2027-04-10', 'Happy Birthday Month'], ['2026-07-10', 'Happy Birthday Month'], ['2026-09-25', 'Trung thu vui vẻ'], ['2026-10-28', 'Happy Halloween'], ['2026-11-19', "Happy Men's Day"]];
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (r) => (r.request().url().startsWith('http://localhost:8765/') ? r.continue() : r.abort()));
  await page.addInitScript(() => {
    new MutationObserver((_, ob) => {
      const sp = document.getElementById('appSplash');
      if (!sp || !document.getElementById('appShell')) return;
      ob.disconnect();
      const box = [...sp.querySelectorAll('text')].map((e) => e.getBoundingClientRect());
      const c = document.getElementById('seasonGreet');
      window.__sp = { chao: c && c.textContent, nam: (sp.querySelector('[data-nam]') || {}).textContent, fits: box.every((r) => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight),
        scenes: sp.querySelectorAll('svg.le').length, html: sp.innerHTML.length, tpl: document.querySelectorAll('template[id^="le-"]').length, mark: Boolean(sp.querySelector('.mark')) };
    }).observe(document, { childList: true, subtree: true });
  });
  await page.setViewportSize({ width: 320, height: 568 });
  const seen = new Set();
  for (const [d, chao, nam] of CASES) {
    await page.clock.setFixedTime(new Date(d + 'T09:00:00+07:00'));
    await page.goto('/index.html');
    const r = await page.evaluate(() => window.__sp);
    expect([d, r.chao, r.nam, r.fits, r.scenes, r.tpl]).toEqual([d, chao, nam, true, 1, 0]);
    seen.add(r.html);
  }
  expect(seen.size).toBe(9);
  await page.clock.setFixedTime(new Date('2026-06-10T09:00:00+07:00'));
  await page.goto('/index.html');
  const n = await page.evaluate(() => window.__sp);
  expect([n.chao, n.scenes, n.tpl, n.mark]).toEqual([null, 0, 0, true]);
  expect(errors).toEqual([]);
});

test('v55: logo thanh trên cùng đổi màu theo dịp, mỗi dịp một hình nhỏ và không che mũi tên; ngày thường giữ màu MyFin', async ({ page }) => {
  await openApp(page);
  const look = async (d) => {
    await page.clock.setFixedTime(new Date(d + 'T09:00:00+07:00')); await page.reload();
    return page.evaluate(() => {
      const h = document.querySelector('.hdr-logo');
      const deco = [...h.querySelectorAll('.deco')].filter((e) => getComputedStyle(e).display !== 'none');
      const arrow = h.querySelector('path').getBoundingClientRect();
      const hit = deco.some((e) => { const r = e.getBoundingClientRect(); return r.right > arrow.left + arrow.width * 0.5 && r.left < arrow.right && r.bottom > arrow.top && r.top < arrow.bottom; });
      return [getComputedStyle(h.querySelector('stop')).stopColor, deco.length, hit];
    });
  };
  const seen = new Set();
  for (const d of ['2026-12-20', '2026-12-31', '2027-02-05', '2026-02-13', '2027-04-10', '2026-07-10', '2026-09-25', '2026-10-28', '2026-11-19']) {
    const [color, n, hit] = await look(d);
    expect([d, n, hit]).toEqual([d, 1, false]);
    seen.add(color);
  }
  expect(seen.size).toBe(9);
  expect(await look('2026-06-10')).toEqual(['rgb(20, 105, 140)', 0, false]);
});

test('v56: chốt mốc bằng con số tổng — phần chênh thành một dòng, chọn nhóm, sửa chi tiết giữ tổng, tháng sau cộng lại, không đụng danh mục', async ({ page }) => {
  const errors = await openApp(page);
  await page.evaluate(() => {
    store.assets = [{ id: 'A', name: 'FPT', ticker: 'FPT', channel: 'co_phieu', unit: 'CP', marketPrice: 50000, lots: [{ id: 'l', date: '2026-01-05', quantity: 1000, unitPrice: 50000, fee: 0 }], dividends: [] }];
    store.salesHistory = []; store.wealthHistory = []; store.cashBalance = 10000000; store.trackWealthHistory = true;
    window.__before = JSON.stringify([store.assets, store.cashBalance, store.transactions]);
    switchTab('portfolio'); openWealthSnapshotModal();
  });
  const gapBox = page.locator('#wsGapBox'); const total = page.locator('#wsTotalInput'); const blur = () => page.locator('#wsModalTitle').click();
  await expect(total).toHaveValue('60,000,000');
  await expect(gapBox).toBeHidden();
  await expect(page.locator('#wsDetailBox')).toBeHidden();
  // Gõ thiếu so với phần đã nhập thì báo, rồi gõ đúng tổng
  await total.fill('55000000'); await expect(gapBox).toContainText('ít hơn 5,000,000');
  await total.fill('160000000'); await expect(gapBox).toContainText('100,000,000');
  await page.selectOption('#wsGapGroup', 'tiet_kiem');
  // Bổ sung tiền mặt: tổng giữ nguyên, phần chưa nhập giảm
  await page.click('#wsDetailToggle'); await page.fill('#wsCashInput', '30000000'); await blur();
  await expect(total).toHaveValue('160,000,000'); await expect(gapBox).toContainText('80,000,000');
  await page.click('#wsSubmitBtn');
  const r = await page.evaluate(() => ({ s: store.wealthHistory, same: JSON.stringify([store.assets, store.cashBalance, store.transactions]) === window.__before, html: document.getElementById('invWealthSnapshotList').textContent }));
  expect(r.same).toBe(true);
  expect(r.s.length).toBe(1);
  expect([r.s[0].totalWealth, r.s[0].cashValue, r.s[0].investedValue]).toEqual([160000000, 30000000, 130000000]);
  expect(r.s[0].items).toEqual([{ n: 'FPT', c: 'co_phieu', v: 50000000 }, { n: 'Chưa nhập chi tiết', c: 'tiet_kiem', v: 80000000 }]);
  expect(r.html).toContain('Tiết kiệm');
  // Sửa mốc cũ: nhận lại đúng phần chưa nhập; Bỏ phần này thì về tổng tự cộng
  await page.evaluate(() => openWealthSnapshotModal(store.wealthHistory[0].month));
  await expect(gapBox).toContainText('80,000,000'); await expect(total).toHaveValue('160,000,000');
  await gapBox.getByText('Bỏ phần này').click(); await expect(total).toHaveValue('80,000,000'); await expect(gapBox).toBeHidden();
  // Chốt lần sau: một chạm cộng lại, tổng = số hiện tại + phần chưa nhập
  await page.evaluate(() => { closeModal('wealthSnapshotModal'); openWealthSnapshotModal(); });
  await page.click('#wsGapAgain'); await expect(total).toHaveValue('140,000,000'); await expect(page.locator('#wsGapGroup')).toHaveValue('tiet_kiem');
  // Xóa trống ô tổng thì quay về số tự cộng
  await total.fill(''); await blur(); await expect(total).toHaveValue('60,000,000');
  expect(errors).toEqual([]);
});

test('v56: chốt mốc theo tổng từng nhóm — coin thiếu, cổ phiếu ghi thừa, nhóm chưa có gì; gõ thêm tổng chung; mở lại và dùng lại tháng sau đúng', async ({ page }) => {
  const errors = await openApp(page);
  await page.evaluate(() => {
    const lot = (q, p) => [{ id: 'l' + p, date: '2026-01-05', quantity: q, unitPrice: p, fee: 0 }];
    store.assets = [{ id: 'A', name: 'FPT', ticker: 'FPT', channel: 'co_phieu', unit: 'CP', marketPrice: 50000, lots: lot(1000, 50000), dividends: [] },
      { id: 'B', name: 'BTC', ticker: 'BTC', channel: 'crypto', unit: 'BTC', marketPrice: 1000000000, lots: lot(0.01, 1000000000), dividends: [] }];
    store.salesHistory = []; store.wealthHistory = []; store.cashBalance = 0; store.trackWealthHistory = true;
    window.__before = JSON.stringify(store.assets);
    switchTab('portfolio'); openWealthSnapshotModal();
  });
  const sum = (c) => page.locator(`#wsGroupSum_${c}`); const row = (c) => page.locator(`#wsGapRow_${c}`); const total = page.locator('#wsTotalInput');
  await page.click('#wsDetailToggle');
  await sum('crypto').fill('50000000'); await expect(row('crypto')).toContainText('Gồm 40,000,000');
  await sum('co_phieu').fill('45000000'); await expect(row('co_phieu')).toContainText('Ít hơn số trong app 5,000,000');
  await sum('tiet_kiem').fill('100000000');
  await expect(total).toHaveValue('195,000,000'); await expect(page.locator('#wsGapBox')).toBeHidden();
  // Tổng chung vẫn gõ được; gán vào nhóm đã gõ thì cộng thêm vào nhóm đó
  await total.fill('200000000'); await page.selectOption('#wsGapGroup', 'crypto');
  await expect(sum('crypto')).toHaveValue('55,000,000'); await expect(sum('tiet_kiem')).toHaveValue('100,000,000');
  // Gõ lại nhóm đó thì số nhóm là số cuối cùng
  await sum('crypto').fill('60000000'); await expect(total).toHaveValue('205,000,000');
  await page.click('#wsSubmitBtn');
  const saved = await page.evaluate(() => ({ s: store.wealthHistory[0], same: JSON.stringify(store.assets) === window.__before }));
  expect(saved.same).toBe(true);
  expect(saved.s.totalWealth).toBe(205000000);
  expect(saved.s.items.reduce((n, x) => n + x.v, 0)).toBe(205000000);
  expect(saved.s.items.slice(2)).toEqual(expect.arrayContaining([{ n: 'Chưa nhập chi tiết', c: 'crypto', v: 50000000 }, { n: 'Giảm so với app', c: 'co_phieu', v: -5000000 }, { n: 'Chưa nhập chi tiết', c: 'tiet_kiem', v: 100000000 }]));
  await page.evaluate(() => openWealthSnapshotModal(store.wealthHistory[0].month));
  await expect(total).toHaveValue('205,000,000'); await expect(sum('co_phieu')).toHaveValue('45,000,000');
  await page.evaluate(() => { closeModal('wealthSnapshotModal'); store.assets[1].marketPrice = 2000000000; openWealthSnapshotModal(); });
  await expect(total).toHaveValue('70,000,000');
  await page.click('#wsGapAgain'); await expect(total).toHaveValue('215,000,000');
  await page.click('#wsDetailToggle'); await expect(sum('crypto')).toHaveValue('70,000,000');
  // Xóa trống ô nhóm thì về số của app
  await sum('crypto').fill(''); await page.locator('#wsModalTitle').click(); await expect(sum('crypto')).toHaveValue('20,000,000');
  expect(errors).toEqual([]);
});
