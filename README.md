<div align="center">

<img src="icon-192.png" width="88" alt="MyFin logo">

# MyFin

**A personal finance app for Vietnamese users: daily spending and a full investment portfolio in one place.**

[![Tests](https://github.com/HongAnhTran/myfin/actions/workflows/test.yml/badge.svg)](https://github.com/HongAnhTran/myfin/actions/workflows/test.yml)

[**Open the live app**](https://honganhtran.github.io/myfin/) · [User guide (Vietnamese)](https://honganhtran.github.io/myfin/huong-dan.html)

*No sign-up needed: the app opens with sample data.*

</div>

![Quick entry, cash flow, portfolio and performance screens, with sample data](docs/screens.webp)

## The problem

People in Vietnam often hold stocks, mutual funds, gold, bank deposits and crypto across several apps, while daily spending sits in yet another one. No single screen answers "how much do I have, and is it growing?"

MyFin puts all of it in one installable web app that works offline and syncs between devices.

## What it does

| Area | Features |
|---|---|
| **Daily money** | Keypad entry, one-tap repeat of frequent expenses, recurring items, category budgets, Excel export |
| **Investments** | Stocks, mutual funds, gold, savings, crypto and real estate; cash and stock dividends; average-cost selling; annualised return |
| **Less typing** | Paste many trades at once, import Binance files, detect duplicate orders, reconcile holdings against a brokerage app |
| **Wealth history** | Monthly net-worth snapshots, even when some holdings are not fully recorded |
| **Privacy** | Hide amounts, lock the portfolio with a PIN or biometrics, share data for a limited time |

## How it works

```mermaid
flowchart LR
  A["MyFin PWA<br/>(browser, offline-ready)"] <--> B["Local storage<br/>on the device"]
  A <-->|sync| C["Firebase Auth<br/>+ Firestore"]
  D["Google Apps Script<br/>stocks, gold"] --> A
  E["Fmarket<br/>mutual funds"] --> A
  F["CoinGecko<br/>crypto"] --> A
```

**Stack:** vanilla JavaScript, Tailwind CSS (precompiled), Firebase, Google Apps Script, Playwright, GitHub Actions, GitHub Pages. There is no server to run and no build step.

## Problems worth a look

- **Two devices editing at once.** Every write is a transaction that checks the version it was based on, so an older device cannot silently overwrite newer data. If versions conflict, the local copy is backed up first.
- **Staying small on a free database.** Transactions are split into one document per year, and only changed documents are written. Live prices stay on the device and never trigger a cloud write.
- **Numbers that match the broker.** Selling uses average cost, and tax on bonus shares is charged at sale. An annualised return appears only after a full year, because short periods exaggerate it.
- **Safe changes to real data.** When a calculation rule changes, the app backs up the data, then recalculates it exactly once.

## Quality

148 automated Playwright tests run in a simulated iPhone browser on every push. They cover calculations, sync conflicts, offline use, imports and sharing. All test data is made up.

```bash
cd tests
npm ci && npx playwright install chromium
npx playwright test
```

## My role

I own the product: the problem, requirements, calculation rules, design choices and acceptance of each release.

## License

Copyright © 2026 Hong Anh Tran. All rights reserved. The code is public for viewing as a portfolio project, not for reuse. See [`LICENSE`](LICENSE).

## Tóm tắt tiếng Việt

MyFin là app quản lý thu chi và đầu tư cá nhân (cổ phiếu, quỹ, vàng, tiết kiệm, crypto, bất động sản), chạy ngay trên trình duyệt, dùng được khi mất mạng và đồng bộ nhiều thiết bị. [Mở app](https://honganhtran.github.io/myfin/) để xem thử với dữ liệu mẫu, không cần đăng ký.

---

**Hong Anh Tran** · [GitHub](https://github.com/HongAnhTran)
