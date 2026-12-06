// MyFin — nguồn giá cổ phiếu, quỹ, vàng (Google Apps Script, triển khai dạng Web App).
// Bản sao để lưu trữ: bản đang chạy thật nằm trong tài khoản Google của chủ app.
// Sửa xong trong Apps Script: Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới (GIỮ NGUYÊN link /exec).
// Nhớ cập nhật lại file này cho khớp. Xem AGENTS.md mục 6.

function doGet(e) {
  var params = (e && e.parameter) ? e.parameter : {};
  var stocks = splitTickers(params.stocks);
  var funds = splitTickers(params.funds);
  var golds = splitTickers(params.golds);
  var prices = {};

  if (stocks.length > 0) {
    var stockMap = fetchMultipleVNStocks(stocks);
    for (var s in stockMap) {
      if (stockMap[s] > 0) prices[s] = stockMap[s];
    }
  }

  if (funds.length > 0) {
    var allFunds = getAllFmarketFundsMap();
    for (var f = 0; f < funds.length; f++) {
      var fc = funds[f];
      if (allFunds[fc] > 0) prices[fc] = allFunds[fc];
    }
  }

  if (golds.length > 0) {
    for (var g = 0; g < golds.length; g++) {
      var gc = golds[g];
      var gPrice = fetchBrandGoldBuyPrice(gc);
      if (gPrice > 0) prices[gc] = gPrice;
    }
  }

  if (stocks.length === 0 && funds.length === 0 && golds.length === 0) {
    var testStocks = fetchMultipleVNStocks(["FPT", "VEA"]);
    prices["FPT"] = testStocks["FPT"] || 0;
    prices["VEA"] = testStocks["VEA"] || 0;
    prices["SJC_MIENG"] = fetchBrandGoldBuyPrice("SJC_MIENG");
    prices["PNJ_NHAN"] = fetchBrandGoldBuyPrice("PNJ_NHAN");
  }

  var output = { ok: true, updatedAt: new Date().toISOString(), prices: prices };
  return ContentService
    .createTextOutput(JSON.stringify(output))
    .setMimeType(ContentService.MimeType.JSON);
}

function splitTickers(str) {
  if (!str) return [];
  return String(str)
    .split(",")
    .map(function(x) { return x.trim().toUpperCase(); })
    .filter(function(x) { return x.length > 0; });
}

function MYFIN_PRICE(type, code) {
  type = String(type || "").trim().toUpperCase();
  code = String(code || "").trim().toUpperCase();
  if (type === "STOCK") return fetchSingleVNStock(code);
  if (type === "FUND") {
    var map = getAllFmarketFundsMap();
    return map[code] || 0;
  }
  if (type === "GOLD") return fetchBrandGoldBuyPrice(code);
  return 0;
}

function fetchSingleVNStock(code) {
  var cleanCode = String(code || "").replace(/\.VN$/i, "").trim().toUpperCase();
  if (!cleanCode) return 0;
  var res = fetchMultipleVNStocks([cleanCode]);
  return res[cleanCode] || 0;
}

function fetchMultipleVNStocks(codes) {
  var cache = CacheService.getScriptCache();
  var result = {};
  var toFetch = [];

  for (var i = 0; i < codes.length; i++) {
    var c = String(codes[i]).replace(/\.VN$/i, "").trim().toUpperCase();
    if (!c) continue;
    var cachedVal = cache.get("stk_" + c);
    if (cachedVal) {
      result[c] = Number(cachedVal);
    } else {
      toFetch.push(c);
    }
  }

  if (toFetch.length === 0) return result;

  var headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "application/json"
  };

  try {
    var vpsUrl = "https://bgapidatafeed.vps.com.vn/getliststockdata/" + encodeURIComponent(toFetch.join(","));
    var vpsRes = UrlFetchApp.fetch(vpsUrl, { muteHttpExceptions: true, headers: headers });
    if (vpsRes.getResponseCode() === 200) {
      var list = JSON.parse(vpsRes.getContentText());
      if (Array.isArray(list)) {
        for (var j = 0; j < list.length; j++) {
          var item = list[j];
          var sym = String(item.sym || "").trim().toUpperCase();
          var rawPrice = Number(item.lastPrice) || Number(item.r) || 0;
          if (sym && rawPrice > 0) {
            var vndPrice = rawPrice < 1000 ? Math.round(rawPrice * 1000) : Math.round(rawPrice);
            result[sym] = vndPrice;
            cache.put("stk_" + sym, String(vndPrice), 180);
          }
        }
      }
    }
  } catch (e) {}

  var failed = [];
  for (var m = 0; m < toFetch.length; m++) {
    if (!result[toFetch[m]]) failed.push(toFetch[m]);
  }

  if (failed.length > 0) {
    var nowSec = Math.floor(Date.now() / 1000);
    var fromSec = nowSec - 604800;
    var reqs = failed.map(function(c) {
      return {
        url: "https://services.entrade.com.vn/chart-api/v2/ohlcs/stock?from=" + fromSec + "&to=" + nowSec + "&symbol=" + encodeURIComponent(c) + "&resolution=1D",
        muteHttpExceptions: true,
        headers: headers
      };
    });
    try {
      var resps = UrlFetchApp.fetchAll(reqs);
      for (var k = 0; k < resps.length; k++) {
        var tk = failed[k];
        try {
          if (resps[k].getResponseCode() === 200) {
            var dJson = JSON.parse(resps[k].getContentText());
            if (dJson.c && dJson.c.length > 0) {
              var lastClose = Number(dJson.c[dJson.c.length - 1]) || 0;
              if (lastClose > 0) {
                var pVnd = lastClose < 1000 ? Math.round(lastClose * 1000) : Math.round(lastClose);
                result[tk] = pVnd;
                cache.put("stk_" + tk, String(pVnd), 180);
              }
            }
          }
        } catch (err2) {}
      }
    } catch (e2) {}
  }

  var stillFailed = [];
  for (var n = 0; n < failed.length; n++) {
    if (!result[failed[n]]) stillFailed.push(failed[n]);
  }

  if (stillFailed.length > 0) {
    var yReqs = stillFailed.map(function(c) {
      return {
        url: "https://query2.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(c) + ".VN?interval=1d&range=1d",
        muteHttpExceptions: true,
        headers: headers
      };
    });
    try {
      var yResps = UrlFetchApp.fetchAll(yReqs);
      for (var y = 0; y < yResps.length; y++) {
        var yTk = stillFailed[y];
        try {
          if (yResps[y].getResponseCode() === 200) {
            var yJson = JSON.parse(yResps[y].getContentText());
            var meta = yJson.chart && yJson.chart.result && yJson.chart.result[0] && yJson.chart.result[0].meta;
            var yPrice = meta ? (meta.regularMarketPrice || meta.chartPreviousClose || 0) : 0;
            if (yPrice > 0) {
              result[yTk] = Math.round(yPrice);
              cache.put("stk_" + yTk, String(result[yTk]), 180);
            }
          }
        } catch (err3) {}
      }
    } catch (e3) {}
  }

  return result;
}

function getAllFmarketFundsMap() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get("fmarket_all_v1");
  if (cached) {
    try { return JSON.parse(cached); } catch (e) {}
  }
  var map = {};
  try {
    var payload = JSON.stringify({ types: ["NEW_FUND", "TRADING_FUND"], pageSize: 200, page: 1 });
    var res = UrlFetchApp.fetch("https://api.fmarket.vn/res/products/filter", {
      method: "post",
      contentType: "application/json",
      payload: payload,
      muteHttpExceptions: true
    });
    var rows = JSON.parse(res.getContentText()).data.rows || [];
    for (var i = 0; i < rows.length; i++) {
      var name = String(rows[i].shortName || "").trim().toUpperCase();
      var nav = Number(rows[i].nav) || 0;
      if (name && nav > 0) map[name] = nav;
    }
    if (Object.keys(map).length > 0) {
      try { cache.put("fmarket_all_v1", JSON.stringify(map), 600); } catch (e) {}
    }
  } catch (e) {}
  return map;
}

function toPlainUpper(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "D")
    .toUpperCase()
    .trim();
}

function fetchBrandGoldBuyPrice(code) {
  var brandConfigs = {
    "SJC_MIENG": { slug: "sjc", include: ["SJC"], exclude: ["NHAN", "NU TRANG", "99", "BAC"], isLuong: true },
    "SJC": { slug: "sjc", include: ["SJC"], exclude: ["NHAN", "NU TRANG", "99", "BAC"], isLuong: true },
    "SJC_NHAN": { slug: "sjc", include: ["NHAN"], exclude: ["NU TRANG", "BAC"], isLuong: false },
    "BTMC_SJC": { slug: "bao-tin-minh-chau", include: ["VANG SJC", "SJC"], anyInclude: true, exclude: ["NHAN", "TRANG SUC", "RONG", "BAC"], isLuong: true },
    "BTMC_NHAN": { slug: "bao-tin-minh-chau", include: ["NHAN TRON", "NHAN"], anyInclude: true, exclude: ["SJC", "TRANG SUC", "BAC"], isLuong: false },
    "PNJ_SJC": { slug: "pnj", include: ["SJC"], exclude: ["NHAN", "NU TRANG", "BAC"], isLuong: true },
    "PNJ_NHAN": { slug: "pnj", include: ["NHAN TRON", "NHAN", "PNJ"], anyInclude: true, exclude: ["SJC", "NU TRANG", "18K", "14K", "10K", "BAC"], isLuong: false },
    "DOJI_SJC": { slug: "doji", include: ["SJC"], exclude: ["BAC", "NHAN", "HUNG THINH", "NU TRANG", "NGUYEN LIEU"], isLuong: true },
    "DOJI_NHAN": { slug: "doji", include: ["HUNG THINH", "VUONG", "NHAN", "AVPL", "HTV"], anyInclude: true, exclude: ["BAC", "SJC", "NU TRANG", "NGUYEN LIEU"], isLuong: false },
    "PHUQUY_SJC": { slug: "phu-quy", include: ["SJC"], exclude: ["BAC", "NHAN", "TRON", "PHI SJC"], isLuong: true },
    "PHUQUY_NHAN": { slug: "phu-quy", include: ["NHAN TRON", "NHAN", "NPQ"], anyInclude: true, exclude: ["BAC", "SJC"], isLuong: false },
    "MIHONG_SJC": { slug: "mi-hong", include: ["SJC"], exclude: ["99,9", "99.9", "999", "985", "980", "950", "NHAN", "BAC"], isLuong: true },
    "MIHONG_999": { slug: "mi-hong", include: ["99,9", "99.9", "999", "NHAN"], anyInclude: true, exclude: ["SJC", "985", "980", "950", "9T8", "BAC"], isLuong: false }
  };

  var cfg = brandConfigs[code];
  if (!cfg) return 0;
  var rows = getParsedRowsForSlug(cfg.slug);
  if (!rows.length) return 0;

  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var skip = false;
    if (cfg.exclude) {
      for (var ex = 0; ex < cfg.exclude.length; ex++) {
        if (row.label.indexOf(cfg.exclude[ex]) !== -1) { skip = true; break; }
      }
    }
    if (skip) continue;

    var ok = false;
    if (cfg.anyInclude) {
      for (var k = 0; k < cfg.include.length; k++) {
        if (row.label.indexOf(cfg.include[k]) !== -1) { ok = true; break; }
      }
    } else {
      ok = true;
      for (var k2 = 0; k2 < cfg.include.length; k2++) {
        if (row.label.indexOf(cfg.include[k2]) === -1) { ok = false; break; }
      }
    }

    if (ok && row.buyPrice > 0) return normalizeGoldUnit(row.buyPrice, cfg.isLuong);
  }
  return 0;
}

function getParsedRowsForSlug(slug) {
  var cache = CacheService.getScriptCache();
  var cacheKey = "gold_v5_" + slug;
  var cached = cache.get(cacheKey);
  if (cached) {
    try { return JSON.parse(cached); } catch (e) {}
  }

  var urls = [
    "https://webgia.com/gia-vang/" + slug + "/",
    "https://giavang.org/trong-nuoc/" + slug + "/"
  ];
  var results = [];

  for (var u = 0; u < urls.length; u++) {
    try {
      var res = UrlFetchApp.fetch(urls[u], {
        muteHttpExceptions: true,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml"
        }
      });
      if (res.getResponseCode() !== 200) continue;

      var html = res.getContentText();
      var trList = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];

      for (var i = 0; i < trList.length; i++) {
        var tdRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
        var cells = [];
        var m;
        while ((m = tdRegex.exec(trList[i])) !== null) {
          var txt = m[1].replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
          if (txt) cells.push(txt);
        }
        if (cells.length < 2) continue;

        var labelParts = [];
        var firstPrice = 0;
        for (var c = 0; c < cells.length; c++) {
          var cleanedNum = cells[c].replace(/[₫đ\s]/g, "");
          var digitsOnly = cleanedNum.replace(/[.,]/g, "");
          if (/^\d{5,10}$/.test(digitsOnly) && firstPrice === 0) {
            var numVal = Number(digitsOnly);
            if (numVal >= 50000) firstPrice = numVal;
          } else {
            labelParts.push(cells[c]);
          }
        }

        var fullLabel = toPlainUpper(labelParts.join(" "));
        if (fullLabel && firstPrice > 0) results.push({ label: fullLabel, buyPrice: firstPrice });
      }
      if (results.length > 0) break;
    } catch (e) {}
  }

  if (results.length > 0) {
    try { cache.put(cacheKey, JSON.stringify(results), 300); } catch (e) {}
  }
  return results;
}

function normalizeGoldUnit(raw, isLuong) {
  var vnd = raw < 300000 ? raw * 1000 : raw;
  if (isLuong) return vnd < 30000000 ? vnd * 10 : vnd;
  return vnd > 30000000 ? Math.round(vnd / 10) : vnd;
}

function testVEA() {
  Logger.log(fetchMultipleVNStocks(["FPT", "VEA"]));
}
// === HET CODE ===
