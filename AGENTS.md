# MyFin — Ghi chú bảo trì (dành cho người và AI agent tiếp quản)

Đọc file này trước khi sửa code. Chủ app: Hong Anh. Ngôn ngữ giao diện: **tiếng Việt** (giữ tiếng Anh chỉ với từ quen thuộc).

## Việc cần nhớ theo lịch

| Khi nào | Việc | Bắt buộc? |
|---|---|---|
| Hằng năm | Trang trí Noel (01/12–06/01) và Tết (10/01 → hết mùng 10 Tết) **tự bật/tắt**, không cần làm gì. | Không |
| **Trước 01/2033** | Bổ sung ngày mùng 1 Tết và tên năm Can Chi cho năm 2033 trở đi vào bảng `TET` (script trong `<head>` của `index.html`). Bảng hiện có 2027–2032; năm không có trong bảng thì không hiện Tết. | **Có** (nếu muốn giữ Tết) |
| Bất kỳ lúc nào | Chủ app muốn gỡ hẳn trang trí: làm theo mục "Trang trí theo mùa". | Không |
| Mỗi lần sửa app | Tăng `CACHE_NAME` trong `sw.js` (ví dụ `myfin-shell-v13` → `v14`). | **Có** |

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

## Trang trí theo mùa (Noel, Tết)

Thêm ngày 01/12/2026. Một script nhỏ trong `<head>` thêm class vào thẻ `<html>` theo ngày:

| Class | Thời gian | Hiện gì |
|---|---|---|
| `xmas` | 01/12 → 06/01 | Mũ ông già Noel + tuyết trên màn hình chờ; mũ nhỏ trên logo "M" ở góc trên |
| `tet` | 10/01 → hết mùng 10 Tết | 2 đèn lồng đỏ, cánh mai vàng rơi, hoa mai trên logo, dòng "Chúc mừng năm mới / Xuân [Can Chi] [năm]" trên màn hình chờ; hoa mai nhỏ trên logo "M" |

- Ngày Tết lấy từ bảng `TET` (2027: 06/02 Đinh Mùi; 2028: 26/01 Mậu Thân; 2029: 13/02 Kỷ Dậu; 2030: 03/02 Canh Tuất; 2031: 23/01 Tân Hợi; 2032: 11/02 Nhâm Tý). **Cần bổ sung từ 2033.**
- Mỗi phần trang trí chỉ vài KB, ngoài mùa bị ẩn hoàn toàn (`display:none`) nên **không cần gỡ**.
- **Gỡ hẳn** (nếu chủ app yêu cầu), trong `index.html`:
  1. Xóa khối CSS từ chú thích `TRANG TRÍ NOEL` đến hết các quy tắc `.hdr-logo .mai` (gồm cả phần `TRANG TRÍ TẾT`).
  2. Xóa thẻ `<script>` chọn mùa (có bảng `TET`) ngay sau khối CSS, và thẻ `<script>` nhỏ điền `tetYearLabel` ngay trước script ẩn màn hình chờ.
  3. Xóa mọi phần tử có class `xmas-only` hoặc `tet-only` (trong `#appSplash` và `.hdr-logo`).
  4. Tăng `CACHE_NAME` trong `sw.js`.

  Chỉ gỡ một mùa: làm tương tự nhưng chỉ với phần của mùa đó.

## Việc còn dang dở / gợi ý

- **Giá cổ phiếu chưa tự cập nhật**: `BUILTIN_LIVE_PRICE_API` đang để trống, chỉ quỹ (Fmarket) tự lấy giá. Giá cổ phiếu phải nhập tay (chạm "Giá hiện tại" trên thẻ) cho tới khi có nguồn giá.
- Cổ tức hiện chỉ hiển thị, **chưa** cộng vào lãi/lỗ và lãi kép bình quân/năm.
- Lãi/lỗ đã chốt tính theo FIFO nên có thể khác số của công ty chứng khoán (TCBS dùng giá vốn bình quân); tổng lãi/lỗ vẫn như nhau.
