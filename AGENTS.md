# MyFin — Ghi chú bảo trì (dành cho người và AI agent tiếp quản)

Đọc file này trước khi sửa code. Chủ app: Hong Anh. Ngôn ngữ giao diện: **tiếng Việt** (giữ tiếng Anh chỉ với từ quen thuộc).

## Việc cần nhớ theo lịch

| Khi nào | Việc | Bắt buộc? |
|---|---|---|
| Hằng năm | 6 mùa trang trí **tự lặp lại mỗi năm** (Tết, Trung thu tự tính theo lịch âm). Không cần làm gì, không có bảng ngày phải cập nhật. | Không |
| Bất kỳ lúc nào | Chủ app muốn đổi/gỡ một mùa: làm theo mục "Trang trí theo mùa". | Không |
| Mỗi lần sửa app | Tăng `CACHE_NAME` trong `sw.js` (ví dụ `myfin-shell-v16` → `v16`). | **Có** |

## Cấu trúc repo (GitHub Pages: https://honganhtran.github.io/myfin/)

Chỉ có 5 file chạy app, không có bước build:

- `index.html` — toàn bộ app (HTML + CSS + JS trong một file).
- `sw.js` — service worker, cache "network-first" (luôn lấy bản mới khi có mạng).
- `manifest.json` — thông tin PWA (tên, icon, màu).
- `icon-192.png`, `icon-512.png` — icon app.
- `AGENTS.md` — file này.

## Quy tắc khi sửa

1. **Tăng `CACHE_NAME` trong `sw.js` mỗi lần phát hành** để máy người dùng bỏ cache cũ.
2. **Tailwind đã biên dịch sẵn** trong `<style id="tw-build">` (không dùng CDN). Class Tailwind mới chưa có trong khối này sẽ không có tác dụng. Hãy dùng class đã có, hoặc CSS/inline style riêng, hoặc biên dịch lại Tailwind.
3. **Không đổi tên file icon** trừ khi thật cần. Nếu đổi, phải sửa đủ 3 nơi: `index.html` (2 thẻ `<link>` + ảnh màn hình chờ), `manifest.json`, danh sách `SHELL_FILES` trong `sw.js`. Lưu ý: icon trên màn hình chính điện thoại **không tự đổi**; người dùng phải gỡ và cài lại app (Android có thể tự cập nhật sau vài ngày).
4. **Không đụng vào dữ liệu người dùng** khi chỉ sửa giao diện. Mọi thay đổi cấu trúc dữ liệu phải có migration trong `migrateStoreIfNeeded()`.
5. Kiểm tra bằng trình duyệt giả lập điện thoại trước khi tải lên; không được có lỗi JavaScript.

## Dữ liệu

- Lưu trong máy: `localStorage` khóa `myfin_local_vault_v2`.
- Đồng bộ đám mây (khi đăng nhập): Firestore `artifacts/{appId}/users/{uid}/myfin_vault/main_state`.
- Đối tượng chính `store`:
  - `assets[]` — tài sản theo nhóm (`channel`: `co_phieu`, `quy_dau_tu`, `vang`, `tiet_kiem`, `crypto`, `bat_dong_san`).
    - `lots[]` — các lần mua: `date`, `quantity` (số còn giữ), `unitPrice`, `fee`, `feePct`, `boughtQty` (số mua ban đầu nếu đã bán bớt).
    - `dividends[]` — cổ tức: `type: 'cash'` (có `net`, `tax`, `txId` trỏ tới khoản thu trong Thu chi) hoặc `type: 'stock'` (có `qty`, `lotId` trỏ tới lần mua giá 0).
  - `transactions[]` — Thu chi. Cổ tức tiền mặt và lãi/lỗ chốt khi bán là khoản thu nhóm `dau_tu`.
  - `salesHistory[]` — lịch sử bán (`txId` trỏ tới khoản chốt lời/lỗ).
- Giá vốn đã **gồm phí mua**. Thuế cổ tức **không** cộng vào giá vốn.
- Bán: chỉ trừ các lần mua có trước ngày bán (`applySellCore`). Cổ phiếu mặc định bán từ lần mua cũ nhất (FIFO) để số lượng luôn tròn.

## Nhập nhanh (dán / file CSV)

Tab Đầu tư → "Nhập nhanh nhiều mã". Mỗi dòng: `Mã; [Loại]; Số lượng; Giá; Ngày`.

- Loại: bỏ trống hoặc `Mua`; `Bán`; `Cổ tức` (chỉ ghi số tiền thực nhận sau thuế); `CP thưởng` (chỉ ghi số cổ phiếu).
- Có ô phí mua % và phí + thuế bán % (cổ phiếu TCBS: 0,03% và 0,13%).
- Chế độ **"Thay toàn bộ nhóm"** xóa sạch tài sản, lịch sử bán, cổ tức của nhóm đó rồi nhập lại; tiền mặt giữ nguyên.
- Dữ liệu gốc của chủ app (đã đối chiếu với TCBS/Fmarket) được lưu ngoài repo dưới dạng file `tcbs_full.csv` và `fmarket_import.csv`.

## Trang trí theo mùa (tự lặp lại hằng năm)

Một script trong `<head>` của `index.html` (ngay sau khối CSS có chú thích `TRANG TRÍ THEO MÙA`) chọn **một** mùa theo ngày hôm nay và gắn class lên thẻ `<html>`. Thứ tự ưu tiên từ trên xuống:

| Class | Thời gian | Màn hình chờ | Logo "M" |
|---|---|---|---|
| `bday` | Cả tháng 7 ("Birthday Month") | Bóng bay, kim tuyến, "Happy Birthday Month" | Mũ sinh nhật |
| `xmas` | 01/12 → 06/01 | Tuyết, "Merry Christmas" | Mũ ông già Noel |
| `valentine` | 12/02 → 14/02 (nhường Tết nếu rơi vào mùng 1–3) | Tim rơi, "Happy Valentine's Day" | Trái tim |
| `tet` | 10/01 → hết mùng 10 Tết | Đèn lồng, cánh mai, "Chúc mừng năm mới / Xuân [Can Chi] [năm]" | Hoa mai |
| `halloween` | 24/10 → 31/10 | Dơi, lá cam/tím, "Happy Halloween" | Bí ngô |
| `trungthu` | Rằm tháng 8 âm lịch −7 ngày → +1 ngày | Trăng tròn, đèn ông sao, sao lấp lánh, "Trung thu vui vẻ" | Mặt trăng |

- Ngày Tết và Trung thu được **tính bằng thuật toán lịch âm Việt Nam** (Hồ Ngọc Đức, múi giờ +7, hàm `LUNAR()`), đúng cho mọi năm. Đã đối chiếu Tết 2024–2033 và Trung thu 2024–2028. Lưu ý: Tết 2030 theo lịch Việt Nam là **02/02/2030** (sớm hơn lịch Trung Quốc 1 ngày); đây là đúng, không phải lỗi.
- Tên năm Can Chi tính tự động (`CAN[y%10]`, `CHI[y%12]`).
- Phần tử chỉ hiện trong mùa có class `<mùa>-only` (ví dụ `tet-only`). Ngoài mùa bị ẩn (`display:none`), tổng cả 6 mùa khoảng 15 KB.
- **Đổi thời gian một mùa**: sửa điều kiện tương ứng trong script chọn mùa.
- **Gỡ một mùa**: xóa dòng `else if` của mùa đó trong script (phần tử `<mùa>-only` sẽ không bao giờ hiện; muốn sạch hẳn thì xóa luôn các phần tử và CSS của mùa đó).
- **Gỡ toàn bộ**: xóa khối CSS `TRANG TRÍ THEO MÙA`, script chọn mùa, script nhỏ điền `seasonGreet` ngay sau `#appSplash`, mọi phần tử `*-only` / `.deco` / `.fx` / `.lantern` / `.bigmoon` / `.bats` / `.balloon` / `.season-greet`.
- Sau mọi thay đổi: tăng `CACHE_NAME` trong `sw.js`.

## Việc còn dang dở / gợi ý

- **Giá cổ phiếu chưa tự cập nhật**: `BUILTIN_LIVE_PRICE_API` đang để trống, chỉ quỹ (Fmarket) tự lấy giá. Giá cổ phiếu phải nhập tay (chạm "Giá hiện tại" trên thẻ) cho tới khi có nguồn giá.
- Cổ tức hiện chỉ hiển thị, **chưa** cộng vào lãi/lỗ và lãi kép bình quân/năm.
- Lãi/lỗ đã chốt tính theo FIFO nên có thể khác số của công ty chứng khoán (TCBS dùng giá vốn bình quân); tổng lãi/lỗ vẫn như nhau.


## Nguồn giá cổ phiếu & vàng (Apps Script)
- Link Web App `/exec` được gắn cứng ở hằng số `BUILTIN_LIVE_PRICE_API` trong index.html. Người dùng không cần nhập; ô "Nguồn giá nâng cao" chỉ để ghi đè (store.customPriceApiUrl).
- Gọi GET `?stocks=FPT,TCB&funds=..&golds=SJC_MIENG,...`, trả JSON `{ok, updatedAt, prices:{MÃ: giá}}`. Khóa vàng: SJC_MIENG, SJC_NHAN, BTMC_NHAN, PNJ_NHAN, DOJI_NHAN, ...
- KHÔNG thêm `headers` vào fetch (sẽ bị CORS). Khi sửa script, dùng "Quản lý bản triển khai → Sửa → Phiên bản mới" để giữ nguyên link; tạo triển khai mới sẽ đổi link và app mất giá.
