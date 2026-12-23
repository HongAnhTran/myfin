# MyFin — Bản bàn giao (dành cho người và AI agent tiếp quản)

**Đọc hết file này trước khi sửa bất cứ thứ gì.** Chủ app: Hong Anh (Tenzing VN). Ngôn ngữ giao diện: **tiếng Việt** (chỉ giữ tiếng Anh với từ quen thuộc như CAGR, ticker; không dùng "lot" — gọi là "lần mua"). Người dùng ưu tiên: **thân thiện, dễ dùng, ít bước nhập liệu**.

## 0. Cách làm việc với chủ app (đọc trước tiên)

- **Trình bày cụ thể và chờ chủ app đồng ý trước khi đưa lên GitHub.** Được sửa và chạy test trên bản làm việc trước. Gửi kèm ảnh chụp trước / sau nếu đổi giao diện.
- **Viết tiếng Việt, dễ hiểu cho người không làm kỹ thuật.** Người dùng app phần lớn chỉ có app, Excel, tài khoản của họ và một công cụ AI miễn phí; hướng dẫn nằm ngay trong app, không phụ thuộc AI agent.
- **Không đưa dữ liệu tài chính cá nhân** vào repo, tài liệu hay test (test chỉ dùng số liệu giả). Ảnh / file người dùng gửi để thiết kế cũng không đưa vào repo.
- **Không nhập mật khẩu, mã xác minh thay chủ app.** GitHub / Google / Firebase đòi xác minh thì nhờ chủ app tự làm.
- **Hỏi trước khi:** xóa vĩnh viễn; sửa Firestore Rules, App Check hay cài đặt bảo mật; sửa Apps Script đang chạy thật (nằm trong tài khoản Google của chủ app).
- **Database phải nhẹ** (gói Firebase Spark miễn phí): cài đặt hiển thị của từng máy để ở localStorage, không đưa vào `store`.
- Những quyết định đã chốt, **đừng tự đổi**: định dạng số kiểu USD (mục 5b); tiết kiệm nhập theo tiêu chí sổ, không "theo số dư" (mục 5); bán theo giá vốn bình quân như TCBS (mục 5); giữ font Inter, thẻ tổng nền nhạt ít màu (mục 5b). Những đề xuất chủ app đã từ chối nằm ở cuối mục 10.
- Đề xuất có nhiều lựa chọn thì liệt kê đánh số để chủ app chọn ("đồng ý mục 1, 2, 4…"); chỉ làm đúng các mục được chọn.

## 1. App là gì

PWA quản lý tài chính cá nhân: Thu chi (định kỳ, ngân sách, xuất Excel), danh mục đầu tư (cổ phiếu, quỹ mở, vàng, tiết kiệm, crypto, bất động sản), cổ tức, lãi kép bình quân/năm (CAGR), lịch sử tài sản (snapshot), đối chiếu danh mục với app chứng khoán, chia sẻ dữ liệu có thời hạn. Chạy hoàn toàn ở trình duyệt, **không có server riêng, không có bước build**.

Ba tab: **Nhập nhanh** (bàn phím số ghi thu chi), **Thu chi**, **Đầu tư** (có thể khóa bằng mã PIN / sinh trắc học). Thanh trên cùng: Đăng nhập, Sáng / Tối, ẩn số tiền, Cài đặt.

- Địa chỉ: https://honganhtran.github.io/myfin/ (GitHub Pages, repo `HongAnhTran/myfin`, nhánh `main`).
- Đăng nhập + đồng bộ: Firebase Auth + Firestore (dự án `myfin-7e050`; cấu hình client nằm trong `SELF_HOST_CLOUD_CONFIG` ở index.html — đây là cấu hình công khai của Firebase, bảo mật dựa vào Firestore Rules, không phải giấu key).
- Giá thị trường: Apps Script (cổ phiếu, vàng) + API Fmarket (quỹ) + CoinGecko (crypto). Xem mục 6.

## 2. Việc bắt buộc mỗi lần phát hành

1. **Tăng `CACHE_NAME` trong `sw.js`** lên 1 so với số đang có trong file (ví dụ `myfin-shell-v34` → `myfin-shell-v35`). Đọc số hiện tại trong `sw.js`, đừng tin số ghi trong tài liệu. Quên bước này thì máy người dùng có thể giữ bản cũ.
2. **Chạy bộ kiểm thử** (mục 12) và đảm bảo tất cả đều đạt. GitHub cũng tự chạy sau mỗi lần tải lên (tab **Actions**, dấu ✓ xanh / ✗ đỏ cạnh commit).
3. Tải **index.html + sw.js (+ `huong-dan.html`, `guide/`, AGENTS.md, file test, `firebase/firestore.rules` nếu đổi)** lên GitHub. **Trình bày và chờ chủ app đồng ý trước khi tải lên.** Luôn tải **AGENTS.md** cùng lúc nếu có sửa (từng có lần bản sửa tài liệu chỉ nằm ở máy, repo vẫn giữ bản cũ).
   - **Cách 1 (đã dùng từ v35, nên dùng):** phiên Claude gắn repo bằng `add_repo` (quyền push), `git clone --depth 1`, chép file đã sửa vào, chạy test ngay trong bản clone, commit, `git -c push.negotiate=true push origin HEAD:main`. Trước khi push, `git fetch` để chắc `main` không có commit mới của người khác.
   - **Cách 2 (dự phòng):** giao diện web `https://github.com/HongAnhTran/myfin/upload/main` (thư mục con: `…/upload/main/tests`, `…/upload/main/firebase`) qua trình duyệt đã đăng nhập sẵn của chủ app.
   - Kiểm tra sau khi đưa lên: tab **Actions** (hoặc `gh run list --repo HongAnhTran/myfin`) có 2 dòng xanh "Kiểm thử MyFin" và "pages build and deployment" (Pages báo lỗi 502 là lỗi máy chủ GitHub: bấm "Re-run failed jobs"); rồi mở `https://honganhtran.github.io/myfin/sw.js?x=<số bất kỳ>` xem `CACHE_NAME` đã là bản mới.
4. Người dùng cuối **không phải tải lại gì**: sw.js dùng "network-first" nên mở app có mạng là nhận bản mới (đóng hẳn và mở lại app một lần nếu chưa thấy). Mạng yếu quá 3 giây (`NET_WAIT_MS`) thì mở bằng bản đã lưu, bản mới tải tiếp ở phía sau và dùng cho lần mở sau.
5. Cập nhật file này nếu thay đổi cách app hoạt động. Lần đưa lên **chỉ sửa tài liệu** (AGENTS.md, chữ / ảnh hướng dẫn) thì không cần tăng `CACHE_NAME`, vì `huong-dan.html` cũng lấy bản mới khi có mạng.
6. **Đổi giao diện, tên nút hoặc cách dùng thì sửa luôn `huong-dan.html`** (chữ và ảnh trong `guide/`), xem mục 5c.

## 3. Cấu trúc repo

5 file chạy app + trang hướng dẫn + tài liệu + bộ kiểm thử:

| File | Vai trò |
|---|---|
| `index.html` | Toàn bộ app (HTML + CSS + JS trong một file, ~730 KB; tải qua mạng còn khoảng 175 KB vì được nén) |
| `sw.js` | Service worker, cache network-first (chờ mạng tối đa 3 giây), `skipWaiting` + `clients.claim` |
| `manifest.json` | PWA: tên, màu, icon (`./icon-192.png`, `./icon-512.png`, scope `./`) |
| `icon-192.png`, `icon-512.png` | Icon app: chữ **MF** (chân phải của M là thân chữ F, nét trên của F đi lên thành mũi tên) trên nền xanh chuyển sắc (từ v44, chủ app muốn đủ chữ MF; v42–v43 chỉ có chữ M). Hình nằm gọn trong vòng tròn an toàn để Android không cắt mất |
| `huong-dan.html` | Hướng dẫn sử dụng cho người dùng (v39). Mở trong app từ Cài đặt, hoặc mở riêng tại `…/myfin/huong-dan.html` (mục 5c) |
| `guide/` | 18 ảnh cắt từ màn hình app (dữ liệu mẫu, .webp) và font chữ của trang hướng dẫn, tổng khoảng 300 KB |
| `AGENTS.md` | File này |
| `tests/` | Bộ kiểm thử tự động (Playwright). Không ảnh hưởng app, không tải về điện thoại |
| `tests/chup-anh-huong-dan.js` | Chụp lại ảnh cho trang hướng dẫn sau khi đổi giao diện (mục 5c). Không phải bài kiểm thử |
| `.github/workflows/test.yml` | Cho GitHub tự chạy `tests/` mỗi lần có code mới |
| `apps-script/Code.gs` | Bản sao script lấy giá (mục 6). Không chạy trên GitHub |
| `firebase/firestore.rules` | Bản sao Firestore Rules đang publish trên Firebase (sửa trên Console thì cập nhật file này) |

**Không đổi tên icon.** Nếu bắt buộc đổi, sửa đủ 3 nơi: 2 thẻ `<link>` + ảnh màn hình chờ trong index.html, `manifest.json`, `SHELL_FILES` trong sw.js. **Đổi hình logo thì tăng số `?v=` ở 2 dòng icon trong `manifest.json`** (từ v48; giữ nguyên tên file). Chrome từ bản 144 chỉ tải lại icon khi **địa chỉ** icon trong manifest đổi; v42 và v44 đổi hình mà giữ địa chỉ nên máy đã cài không nhận logo mới. Đổi số rồi thì Android tự cập nhật sau khi mở app, nhưng **không hẹn được ngày**: thường Chrome kiểm tra 1 lần / 24 giờ, có thể giãn tới 30 ngày, và chỉ cài khi app đã đóng + đang sạc + có Wi-Fi; có thể hỏi người dùng xác nhận vì hình khác nhiều. Muốn nhanh: Chrome › `about://webapks` › MyFin › Update. Không có MyFin trong danh sách đó = cài bằng trình duyệt khác hoặc chỉ là lối tắt, phải cài lại bằng Chrome (đồng bộ xong + xuất sao lưu trước). Đừng tăng số này khi hình không đổi, đừng đổi tên hay chỗ của `manifest.json`, `start_url`. iPhone không tự đổi icon: phải gỡ và cài lại. **Trên iPhone, gỡ app khỏi màn hình chính là xóa luôn dữ liệu trên máy**: luôn dặn người dùng đăng nhập, chờ đồng bộ và xuất file sao lưu trước. Từng có sự cố tải thừa file `-v2`/`-v3` rồi phải xóa trên GitHub; đừng lặp lại.

## 4. Quy tắc sửa code

- **Tailwind đã biên dịch sẵn** trong `<style id="tw-build">`, không dùng CDN. Class mới chưa có trong khối này sẽ **không có tác dụng** (ví dụ `max-w-[440px]` không chạy). Dùng class đã có, CSS riêng, hoặc style inline.
- **Không bao giờ phá dữ liệu người dùng, và không đưa dữ liệu cá nhân của ai (số liệu tài khoản, file nhập, link riêng) vào repo hay tài liệu.** Đổi cấu trúc dữ liệu thì phải thêm migration trong `migrateStoreIfNeeded()` (đã có: backfill `dividends`, xóa `dividendTaxDrag`, dọn ghi chú "Nhập nhanh").
- **Không dùng `localStorage` mới cho dữ liệu tài chính**; mọi thứ đi qua `store` + `persistStore()` để đồng bộ Firestore.
- **Không thêm `headers` vào `fetch` gọi Apps Script** (bị CORS, vì Apps Script chuyển hướng 302). Chỉ `fetch(url, {redirect:'follow'})`.
- Đừng viết tiếng Anh vào giao diện nếu đã có từ tiếng Việt quen thuộc. Từ khóa người dùng thích: "Lãi kép bình quân/năm" (hiển thị nổi bật), "lần mua".
- Số tiền: VND, định dạng kiểu USD (1,000,000.5; xem mục 5b); giá cổ phiếu trong app là **đồng/cổ phiếu** (không phải nghìn đồng).

## 5. Dữ liệu

- Lưu máy: `localStorage` khóa `myfin_local_vault_v2`. Toàn bộ khóa localStorage app dùng:

| Khóa | Nội dung | Lên Cloud? | Xóa khi đăng xuất? |
|---|---|---|---|
| `myfin_local_vault_v2` | Bản dữ liệu chính trên máy, khi còn vừa (≤ 3 triệu ký tự). Lớn hơn thì nằm trong IndexedDB, khóa này không còn | Có (qua `store`) | Có |
| `myfin_vault_idb_v1` | `1` = dữ liệu chính đang ở IndexedDB; `0` = ở localStorage (luôn giữ sẵn `0` để khi localStorage đầy vẫn đổi thành `1` được) | Không | Về `0` |
| `myfin_auto_backups_v1` | Bản tự sao lưu kiểu cũ (trước v40), hoặc khi máy không dùng được IndexedDB. Bình thường được chuyển sang IndexedDB rồi xóa | Không | Có |
| `myfin_live_prices_v1` | Giá tự lấy khi mở app | Không | Có |
| `myfin_sync_base_v1`, `myfin_sync_dirty_v1` | Mốc đồng bộ (mục "Đồng bộ nhiều thiết bị") | Không | Có |
| `myfin_pf_bio_cred_v1` | Mã khóa sinh trắc học (WebAuthn) để mở khóa tab Đầu tư trên máy này; chỉ là id khóa, không phải dữ liệu tài chính | Không | Không |
| `myfin_hide_amounts_v1` | Đang ẩn số tiền (mục 5b) | Không | Không |
| `myfin_reconcile_snooze_v1` | Ngày hết "Để sau" của lời nhắc đối chiếu | Không | Không |
| `myfin_login_snooze_v1` | Ngày hết "Để sau" của lời nhắc đăng nhập | Không | Không |
| `myfin_backup_snooze_v1` | Ngày hết "Để sau" của lời nhắc sao lưu | Không | Không |

  Khóa mới chỉ được dùng cho **cài đặt hiển thị của một máy**; dữ liệu tài chính luôn đi qua `store` (mục 4). Thêm khóa thì thêm vào bảng này.
- **IndexedDB** (v40, `LocalBig`, cơ sở dữ liệu `myfin`, kho `kv`): vùng nhớ lớn trên máy. Các khóa: `vault` `{ seq, json }`; `backups` + `backup:<id>` (tự sao lưu); `cloudMeta` + `cloud:<id>` (bản sao các phần trên Cloud). Đăng xuất thì xóa sạch (`clearLocalVault`).
- **Dữ liệu chính trên máy khi lớn dần** (v40, `saveLocalVault`, `loadVaultFromIdb`):
  - localStorage chỉ khoảng 5 triệu ký tự; 10 khoản/ngày trong 10 năm là khoảng 6 triệu. Vượt `vaultLocalMax` hoặc ghi localStorage bị lỗi thì **chuyển hẳn sang IndexedDB** và không quay lại (trừ khi đăng xuất).
  - Khi đã ở IndexedDB, mở app phải **chờ** `window.myfinVaultReady` xong mới `initApp()` và mới kết nối Cloud. Đọc lỗi thì đặt `vaultBlocked` (không ghi đè lên dữ liệu đang có) và báo người dùng.
  - **Số thứ tự `_seq`:** mỗi lần lưu trên máy có số tăng dần (nằm trong JSON lưu trên máy, bỏ ra khi nạp, không lên Cloud). Mốc đồng bộ ghi kèm `seq`. Mở app mà bản trên máy có số **nhỏ hơn** mốc đồng bộ = bản cũ do lần lưu trước bị lỗi → **không bao giờ đẩy lên**, giữ Cloud và sao lưu bản trên máy.
  - Không lưu được ở cả hai nơi thì báo (`warnLocalNotSaved`), không im lặng như trước.
  - **Lưu ý khi quay lui về bản trước v40:** máy đã chuyển dữ liệu sang IndexedDB thì bản cũ không đọc được (hiện dữ liệu mẫu, đăng nhập thì tải lại từ Cloud). Đừng quay lui nếu không bắt buộc.
- **Chỉ tải phần có thay đổi** (v40, `loadCloudCache` / `saveCloudCache` / `bindVaultListener`): máy giữ bản sao từng phần của Cloud; mở app chỉ xin các document có `updatedAt` mới hơn (mốc mới nhất đã thấy − 7 ngày). Lý do: gói miễn phí giới hạn **10 GiB tải về mỗi tháng**, trong khi trước đây mỗi lần mở app đều tải lại mọi năm.
  - `seenAt` chỉ tăng khi **máy chủ** gửi dữ liệu về, không tăng theo lần ghi của chính máy này (nếu tăng, có thể bỏ sót thay đổi của thiết bị khác).
  - 7 ngày để chịu được đồng hồ các máy lệch nhau; mốc `updatedAt` khi ghi luôn lớn hơn mọi mốc đã thấy.
  - Tải lại toàn bộ khi: chưa có bản sao, bản sao thiếu phần, khác tài khoản, quá 30 ngày, một phần tự nhiên biến khỏi kết quả, hoặc truy vấn lỗi. Xem dữ liệu được chia sẻ thì luôn tải toàn bộ và không lưu bản sao.
  - Snapshot `fromCache` (Firebase báo tạm khi chưa nối được máy chủ, có thể **trống**) phải bỏ qua; `includeMetadataChanges: true` để vẫn được báo khi nối lại mà nội dung không đổi.
- Đám mây: Firestore thư mục `artifacts/{appId}/users/{uid}/myfin_vault/` (`appId` mặc định `myfin-cloud-app`). Mỗi document có dạng `{ serialized, updatedAt }` và giới hạn 1 MiB:
  - `main_state` chứa mọi thứ **trừ** Thu chi (`transactions: []`, cờ `txSplit: 1`).
  - `tx_YYYY` chứa mảng Thu chi của năm YYYY (năm lấy từ `date`; ngày lỗi thì vào `tx_0000`).
  - Một năm chứa được khoảng 6.000 khoản (khoảng 15 khoản/ngày), nên dùng lâu dài được.
  - Mỗi lần lưu chỉ ghi document nào thay đổi (`splitParts` / `assembleParts`).
  - Dữ liệu kiểu cũ (Thu chi nằm trong `main_state`) vẫn đọc được: khi ghép, gộp và bỏ trùng theo id, rồi app tự tách theo năm ngay sau lần tải đầu.
  - Nếu Firestore Rules chỉ cho phép `main_state` (lỗi permission khi đọc thư mục hoặc ghi `tx_YYYY`), app tự quay về chế độ 1 document (`splitMode = false`). Rules nên dùng `match /artifacts/{appId}/users/{uid}/{document=**}` với điều kiện `request.auth.uid == uid`.
- **Nạp dữ liệu trên máy ở CUỐI script chính** (`store = loadLocalVaultOrSample()` ngay trước `window.addEventListener('load')`). Đầu script chỉ tạm `createSampleStore()`. Lý do: `migrateStoreIfNeeded` dùng các `const` khai báo phía dưới; gọi sớm sẽ lỗi (TDZ), rơi về dữ liệu mẫu. Bản cũ bị lỗi này: mở app lúc mất mạng thì thấy dữ liệu mẫu, sửa gì sẽ đẩy dữ liệu mẫu đè lên Cloud. Có test bảo vệ.
- **Đồng bộ nhiều thiết bị** (module Firebase cuối `index.html`):
  - Ghi bằng `runTransaction`, **theo từng document**: chỉ ghi một document khi `updatedAt` của nó trên Cloud vẫn đúng là `base[id]` (bản máy này đang dựa vào). Nhờ vậy hai thiết bị sửa hai phần khác nhau (ví dụ tài sản và thu chi) thì giữ được cả hai. Nếu lệch, tức thiết bị khác đã lưu bản mới hơn: **không ghi đè**, gọi `window.onMyFinCloudConflict`. Hàm này sao lưu bản trên máy (lý do "bị thiết bị khác lưu đè"), dùng bản Cloud và báo toast.
  - Chưa nhận snapshot đầu tiên thì chưa ghi. Thay đổi chờ đẩy nằm ở `pendingState`. Gặp lỗi thì thử lại sau 20 giây hoặc khi có mạng lại (sự kiện `online`); toast báo lỗi tối đa 1 lần/phút.
  - Hai khóa localStorage: `myfin_sync_base_v1` = `{uid, at: {id: updatedAt}}` (dạng cũ `at` là chuỗi thì hiểu là của `main_state`) (dữ liệu trên máy thuộc tài khoản nào, dựa trên bản Cloud nào) và `myfin_sync_dirty_v1` (`persistStore` đặt, xóa khi đã lên Cloud).
  - Mở app mà còn "dirty", ví dụ lần trước đóng app lúc mất mạng: nếu Cloud chưa đổi so với `base.at` thì đẩy bản trên máy lên; nếu Cloud đã đổi thì giữ Cloud và sao lưu bản trên máy. Dữ liệu trên máy của tài khoản khác hoặc chưa đăng nhập (`foreign`) được sao lưu trước khi bị thay.
  - **Lưới an toàn:** bản không có dữ liệu người dùng (`storeHasUserEntries` = false, tức trống hoặc chỉ dữ liệu mẫu) không bao giờ được đè lên dữ liệu thật trên Cloud. Ngoại lệ duy nhất là khi người dùng chủ động "Xóa hết" / "Nạp dữ liệu mẫu" (`allowCloudWipe`).
  - `storeHasUserEntries` nhận ra dữ liệu mẫu qua bộ id của `createSampleStore()`, cộng khoản "Chốt lời" mà app tự tạo cho lần bán mẫu. **Khi thêm mục mẫu mới thì không cần sửa gì**, nhưng id mẫu phải cố định (không dùng `makeId`).
  - Dữ liệu vượt 70% giới hạn thì cảnh báo; vượt 1 MiB thì không ghi và báo lỗi.
- **Chia sẻ dữ liệu có thời hạn** (Cài đặt › tài khoản › "Chia sẻ dữ liệu" → `shareModal`):
  - **Cấu trúc:** chủ dữ liệu ghi 2 document cùng lúc (writeBatch):
    - `users/{owner}/shares/{emailThường}` = `{ email, role: 'view'|'edit', expiresAt: Timestamp }`. Rules dùng bản này để cấp quyền.
    - `shareIndex/{emailThường}/from/{owner}` = `{ ownerUid, ownerEmail, role, expiresAt }`, để người được mời tìm thấy.
  - **Rules:** xem file `firebase/firestore.rules` (đã publish). Người được mời phải đăng nhập đúng email đó và **đã xác minh email** (`email_verified`), để chống việc ai đó đăng ký tài khoản bằng email của người khác. App có nút "Gửi email xác minh" và "Tôi đã xác minh"; nút sau gọi `reload` + `getIdToken(true)` để Rules thấy trạng thái mới.
  - **Khi mở dữ liệu được chia sẻ** (`myfinOpenShared`): module đổi `vaultUser()` sang chủ dữ liệu và nghe/ghi thư mục `myfin_vault` của họ. Phía app (`getSharedInfo()`):
    - **Không** ghi dữ liệu đó vào bộ nhớ máy (`saveLocalVault`), không tự sao lưu, không chạy khoản định kỳ.
    - Không hỏi mã PIN của chủ dữ liệu.
    - Hiện dải thông báo vàng có nút "Về dữ liệu của tôi".
    - Quyền "chỉ xem": `persistStore` báo lỗi rồi tải lại bản Cloud. Quyền "sửa": chỉ đẩy lên Cloud của chủ dữ liệu.
  - **Mất quyền:** hết hạn (có hẹn giờ) hoặc bị thu hồi (lỗi permission) thì app tự quay về dữ liệu của mình (`leaveShared`) và nạp lại dữ liệu trên máy (`onMyFinSharedChange(null)`).
  - **Test:** Firebase giả lập trong test có giả lập luôn Rules này (vault người khác chỉ đọc/ghi khi có `shares/{email}` còn hạn và email đã xác minh).
- **Đăng xuất** (`handleEmailSignOut` → `signOutMyFinEmail`): đẩy nốt thay đổi lên Cloud; nếu chưa lưu được thì **không cho đăng xuất**. Sau đó `onMyFinSignedOut` xóa dữ liệu trên máy (vault, bản tự sao lưu, cache giá, mốc đồng bộ) để máy dùng chung không lộ dữ liệu, rồi hiện dữ liệu mẫu.
- **App Check** (Fraud Defense, tức reCAPTCHA Enterprise):
  - Khóa site công khai `6LfLJ0EuAAAAAM6bg9HZmDb3qHCl2DqVqTGqsC_2`, chỉ cho tên miền `honganhtran.github.io` (tạo ở Google Cloud › Security › Fraud Defense, dự án `myfin-7e050`).
  - App chỉ khởi tạo App Check trên đúng tên miền đó. **Cả Cloud Firestore và Authentication đang để Monitoring** (chưa chặn). Ngày 23/12/2026 chủ app định bật Enforce cho Firestore nhưng bấm nhầm Authentication: máy thứ hai không nhận khoản mới; tắt đi thì đồng bộ lại bình thường. **Đừng bật cho Authentication** (Firebase còn ghi Preview). Số liệu Firestore 30 ngày: 101/104 hợp lệ, từ 10/12 là 100%.
  - **Nếu sau này bật Enforce cho Firestore:** request Firestore không có token hợp lệ bị từ chối. Đừng gỡ đoạn `initializeAppCheck`, đừng đổi khóa site; bản chạy ở tên miền khác hoặc localhost sẽ không đọc / ghi được Firestore thật.
  - **Khi Cloud từ chối kết nối** (v53, `onDenied`, `knowsSplit`): App Check từ chối cũng báo lỗi `permission-denied`, giống hệt Rules kiểu cũ. Bản trước hiểu nhầm, quay về chế độ 1 document rồi hiện thiếu Thu chi (dữ liệu trên Cloud không mất), lại không báo gì. Nay: đã biết dữ liệu tách theo năm (`tx_YYYY` hoặc `txSplit: 1`) thì không quay về 1 document; báo "Chưa kết nối được Cloud", chấm cạnh tên tài khoản đổi màu vàng, giữ dữ liệu trên máy, thử lại sau 20 giây / khi có mạng / khi mở lại app.
  - **Có người báo không đồng bộ được:** nghĩ tới App Check trước (trình chặn quảng cáo chặn reCAPTCHA, mạng công ty). Xem Firebase › App Check › APIs › Cloud Firestore; cần thì nhờ chủ app bấm **Unenforce** (có thể mất tới 15 phút). Trong lúc đó dặn người dùng đừng gỡ app hay xóa dữ liệu trình duyệt.
  - Đổi tên miền, ví dụ sang tên miền riêng: thêm tên miền mới vào khóa trước.
  - Test giả lập module `firebase-app-check.js` trong `FAKE_FB`.
- Mã PIN khóa tab Đầu tư chỉ là **khóa màn hình** (hash đơn giản, dữ liệu không mã hóa); bảo mật thật nằm ở Firestore Rules (`firebase/firestore.rules`): chỉ chủ `uid` đọc/ghi được `artifacts/{appId}/users/{uid}/**`, cộng với quyền chia sẻ có thời hạn ở trên. **Sửa Rules thì sửa cả file này** cho khớp.
- Đối tượng `store`:
  - `assets[]` — `channel`: `co_phieu`, `quy_dau_tu`, `vang`, `tiet_kiem`, `crypto`, `bat_dong_san`. Có `ticker`, `marketPrice`, `unit`.
    - `lots[]` — các lần mua: `date`, `quantity` (số còn giữ), `unitPrice`, `fee`, `feePct`, `boughtQty` (số mua ban đầu nếu đã bán bớt).
    - `dividends[]` — `type:'cash'` (có `net`, `tax`, `txId` trỏ khoản thu trong Thu chi) hoặc `type:'stock'` (có `qty`, `lotId` trỏ lần mua giá 0).
  - `transactions[]` — Thu chi. Cổ tức tiền mặt và lãi/lỗ chốt khi bán là khoản thu nhóm `dau_tu`.
  - `salesHistory[]` — lịch sử bán (có `txId` trỏ khoản chốt lãi/lỗ).
  - `wealthHistory` (snapshot tài sản), `cashBalance`, `autoSyncCash`, `customPriceApiUrl`, `lastPriceSync`.
  - `recurring[]` (khoản định kỳ), `categoryBudgets{}` (ngân sách nhóm), `savedFilters[]` (nhóm lọc Thu chi), `lastReconcileAt` (ngày đối chiếu danh mục gần nhất), `portfolioLockEnabled` / `portfolioPinHash` (khóa tab Đầu tư), `theme`.
  - Cờ "đã tính lại dữ liệu một lần": `costMethod = 'avg_v1'`, `bonusTaxMethod = 'on_sell_v1'` (hai cờ này nằm trong `DATA_MIGRATION_FLAGS`, nên có tự sao lưu trước khi tính lại), `sampleFilterCleaned` (chỉ dọn nhóm lọc mẫu, không cần sao lưu).
- **Quy tắc tính toán (đã thống nhất với chủ app, đừng đổi tùy tiện):**
  - Giá vốn **gồm phí mua**. Thuế cổ tức **không** cộng vào giá vốn. Phí/thuế bán chỉ ảnh hưởng lãi/lỗ đã chốt.
  - **Bán = giá vốn bình quân như TCBS** (mọi nhóm tài sản): `applySellCore(asset, sellDate, sellQty, 'avg')` → giá vốn bán = giá vốn TB của các lần mua **có trước ngày bán** × số lượng bán; lãi/lỗ đã chốt = tiền thu về (sau phí + thuế bán) − giá vốn bán. Số lượng vẫn trừ từ lần mua cũ nhất để luôn tròn; chênh lệch giữa giá vốn kiểu cũ nhất-trước và giá vốn TB được giữ ở **`asset.costAdjust`** (cộng vào `totalCost` trong `evaluateAsset`, dàn theo tỷ lệ vào dòng tiền cho lãi kép). Nhờ vậy giá vốn TB của phần còn giữ **không đổi sau khi bán**, đúng như TCBS. Giá mua gốc từng lần mua không bị sửa (lãi/lỗ hiển thị theo từng lần mua vì thế có thể không cộng đúng bằng tổng của mã). Vẫn có tùy chọn bán theo một lần mua cụ thể (`lotMode` = id lần mua) — khi đó dùng giá vốn của lần mua đó.
  - Dữ liệu cũ (bán kiểu cũ nhất-trước) được tính lại **một lần** khi mở app (`migrateSalesToAvgCost`, cờ `store.costMethod = 'avg_v1'`): cập nhật `costBasis`, `realizedPnL` của từng lần bán, số tiền khoản "Chốt lời/lỗ" trong Thu chi, và `costAdjust`. Tiền mặt không bị đụng tới.
  - **Hoàn tác lần bán** (`promptUndoSale` → `undoSaleCore`): chỉ cho **lần bán gần nhất của mỗi mã** (`getLatestSaleIdOfAsset`), vì lần bán cũ hơn ảnh hưởng giá vốn / thuế CP thưởng của các lần sau. `applySellCore` trả `undo = { consumed: [{ id, qty, fee, lot? }], adjDelta }` và lưu vào lần bán cùng `cashAdded` (tiền đã cộng vào Tiền mặt). Hoàn tác trả lại số lượng + phí cho từng lần mua (lần mua đã bị xóa thì thêm lại bản gốc), trừ `adjDelta` khỏi `costAdjust`, xóa khoản "Chốt lời/lỗ" trong Thu chi, trừ lại `cashAdded`. Lần bán cũ không có `undo` → trả lại cổ phiếu thành một lần mua theo giá vốn lúc bán (tổng giá vốn đúng), không đụng Tiền mặt (vì không biết đã cộng chưa). Để database nhẹ, `compactStoreForSave` **bỏ `undo` của mọi lần bán trừ lần gần nhất mỗi mã**.
  - `getQtyHeldOnDate(asset, ngày)` = số giữ hôm nay − số mua sau ngày đó + số đã bán sau ngày đó. Dùng cho nhập cổ tức theo tiền/cổ phiếu và chia cổ tức giữ/đã bán.
  - Cổ phiếu thưởng = lần mua giá 0 (làm giảm giá vốn bình quân), **không** cộng 500 đ/cp vào giá vốn. Cổ tức tiền mặt ghi số thực nhận sau thuế.
  - **Thuế cổ phiếu thưởng trừ khi bán, như TCBS** (`calcBonusShareTax`): 5% × mệnh giá 10.000 đ (hoặc × giá bán nếu thấp hơn mệnh giá) cho phần cổ phiếu bán ra được coi là cổ phiếu thưởng **trước**, tới khi hết số cổ phiếu thưởng đã nhận tính đến ngày bán (theo hướng dẫn của cơ quan thuế: nộp mỗi lần chuyển nhượng cổ phiếu cùng loại cho tới khi hết số cổ phiếu nhận thay cổ tức). Lần bán lưu `bonusTax`, `bonusTaxQty`; `sellTotal` là tiền thực nhận sau phí, thuế bán và thuế CP thưởng; lãi/lỗ đã chốt = `sellTotal − costBasis`. Dữ liệu cũ được chuyển **một lần** (`migrateBonusShareTax`, cờ `store.bonusTaxMethod = 'on_sell_v1'`): bỏ dự phòng 500 đ/cp ở lần nhận cũ, trừ thuế vào lần bán cũ, cập nhật Thu chi; tiền mặt không đổi.
  - Tổng hợp những gì lãi/lỗ đã chốt đã trừ: phí mua (trong giá vốn), phí bán 0,03% + thuế bán 0,1% (ô phí bán, mặc định 0,13% — sửa nếu biểu phí khác), thuế cổ phiếu thưởng; cộng thêm cổ tức tiền mặt (sau thuế 5%) của phần đã bán. Lãi/lỗ tạm tính **chưa** trừ phí/thuế bán dự kiến (giống TCBS).
  - **Cổ tức tiền mặt được cộng vào lãi/lỗ và lãi kép bình quân/năm** (trong `evaluateAsset`: `divCash`, `divInflows`, `pnlTotal`, `roiTotal`). Chỉ tính phần ứng với số cổ phiếu **còn giữ** (số giữ tại ngày nhận được dựng lại từ `boughtQty` + `salesHistory`), để khớp với giá vốn đang hiển thị. Lãi kép coi cổ tức là dòng tiền nhận vào đúng ngày nhận (kiểu XIRR, tham số `inflows` của `computeAnnualizedCagr`). **Giá trị tài sản không cộng cổ tức** vì tiền đó đã nằm trong Tiền mặt (tránh đếm hai lần). `a.pnl`/`a.roi` vẫn là lãi/lỗ chỉ do giá.
  - Phần cổ tức ứng với cổ phiếu **đã bán** (hàm `getSoldDividendParts`) được cộng vào **lãi/lỗ đã chốt** (đầu tab Đầu tư, phần tổng kết theo kỳ, từng nhóm, và dòng "Cổ tức của phần đã bán" trong danh sách đã bán của mỗi mã). Phần còn giữ + phần đã bán luôn bằng đúng tổng cổ tức đã nhận. Chỉ là hiển thị: không tạo thêm khoản thu nào trong Thu chi (cổ tức đã được ghi thu một lần lúc nhập).
  - Thẻ tiết kiệm chỉ hiện "Quy ra lãi kép" khi khác lãi thực nhận ≥ 0,05 điểm % (ví dụ trả lãi hàng tháng), tránh hiện hai số giống nhau.
- Thu chi mặc định lọc **tháng hiện tại**: khoản nhập ngày cũ sẽ không hiện ở tháng này (người dùng từng tưởng mất dữ liệu).

- **Tự sao lưu trên máy** (`saveAutoBackup`, từ v40 nằm trong IndexedDB; ghi **bất đồng bộ** theo hàng đợi `backupQueue`, đọc nội dung bằng `readAutoBackupJson(i)`; `readAutoBackups()` chỉ trả danh sách; tối đa 3 bản, **không** lên database; không sao lưu dữ liệu trống / dữ liệu mẫu): tự lưu khi xảy ra xung đột đồng bộ và trước khi app tính lại dữ liệu (`migrateStoreIfNeeded` thấy dữ liệu chưa có đủ cờ trong `DATA_MIGRATION_FLAGS`), trước khi nhập file sao lưu, "Thay toàn bộ nhóm", nạp dữ liệu mẫu, xóa toàn bộ. Không lưu trùng bản giống hệt. Xem / tải về trong Cài đặt (mục "Bản tự sao lưu trên máy này"); khôi phục bằng "Nhập file sao lưu". **Khi thêm một lần tính lại dữ liệu mới: thêm cờ của nó vào `DATA_MIGRATION_FLAGS`** để được sao lưu trước.

- **Nhóm lọc Thu chi** (`store.savedFilters`, dòng có ★ ở tab "Theo mục đích" của Thu chi): dữ liệu mẫu có nhóm "Ăn nhà hàng" (`sf_nha_hang`). Bản cũ lỡ bù nhóm này vào dữ liệu thật khi dữ liệu chưa có `savedFilters` (do `{...base, ...incoming}`) — người dùng thấy chip lạ không xóa được. Đã sửa: dữ liệu thật thiếu `savedFilters` thì để `[]`; gỡ nhóm mẫu còn nguyên **một lần** (cờ `sampleFilterCleaned`). Mỗi nhóm lọc tự tạo có nút ✎ cuối dòng để sửa / xóa. **Bài học:** khi thêm trường mới vào `createSampleStore()`, đừng để giá trị mẫu lọt vào dữ liệu thật qua `migrateStoreIfNeeded`.

- **Lãi kép bình quân/năm chỉ hiện khi đã giữ đủ 1 năm** (thời gian giữ bình quân theo vốn, `avgHoldDays`, `CAGR_MIN_DAYS = 365`). Giữ ít hơn 1 năm thì quy ra %/năm sẽ phóng đại (lãi 10% trong 2 tháng thành +77%/năm). Khi đó thẻ tài sản hiện "Chưa đủ 1 năm · mới giữ ~N tháng", còn nhóm và tổng hiện "chưa đủ 1 năm" (`formatCagrLabel(cagr, cashflows)`). Riêng Tiết kiệm vẫn hiện %/năm vì lãi suất vốn đã tính theo năm.

- **Khoản định kỳ** (`store.recurring`, nút "Định kỳ & ngân sách" trong Thu chi → `planModal`): mỗi khoản có `{ id, type, category, amount, note, day, startYm, lastYm, paused }`.
  - `applyRecurring()` thêm các tháng tới hạn: ngày > số ngày của tháng thì lấy ngày cuối tháng; khoản trước mốc tiền mặt thì `beforeCashAnchor` và không đụng Tiền mặt.
  - `lastYm` là con trỏ: người dùng xóa giao dịch đã thêm thì tháng đó **không** bị thêm lại.
  - Id giao dịch cố định `tx_rec_<id>_<YYYY-MM>` để hai thiết bị không thêm trùng.
  - Chạy khi mở app (sau 3 giây) và sau khi dữ liệu Cloud về (`runRecurringAndSave`).
  - Bật lại khoản đang dừng thì không thêm bù các tháng đã dừng.
- **Ngân sách theo nhóm** (`store.categoryBudgets = { catId: số tiền/tháng }`): Thu chi hiện "Đã dùng x%" (≥90% màu cam, vượt màu đỏ), nhân theo số tháng của kỳ đang xem. Khi lưu khoản chi ở Nhập nhanh, `getCategoryBudgetWarning` nhắc nếu nhóm đã dùng từ 90% trở lên.
- `migrateStoreIfNeeded`: dữ liệu thiếu `recurring` / `categoryBudgets` thì để `[]` / `{}` (không lấy từ dữ liệu mẫu).
- **Crypto nhận thưởng / Earn / Staking:** trong Nhập nhanh gõ `Earn`, `Thưởng`, `Staking`, `Airdrop` (kind `reward`) thì app thêm một lần mua giá vốn 0 (ghi chú "Thưởng / lãi Earn"). Không tạo cổ tức và không tính thuế CP thưởng. Ở nhóm Crypto, "CP thưởng" cũng được hiểu là `reward`.
- **Tiền mặt âm:** hiện hộp giải thích (`pfCashNegHint`) và nút "Đặt lại số dư" (`focusCashReset`).

- **Dải "Đây là dữ liệu mẫu"** (`#sampleBanner`, `renderSampleBanner`, v35): hiện khi `isSampleStore(store)` (có mục mẫu, không có mục nào do người dùng nhập) và không đang xem dữ liệu được chia sẻ. Nút "Bắt đầu với dữ liệu của tôi" (`startWithOwnData`) thay bằng dữ liệu trống (cả nhóm lọc, ngân sách, định kỳ, lịch sử tài sản mẫu) **không** bật `allowCloudWipe`, nên lưới an toàn vẫn chặn bản trống đè dữ liệu thật trên Cloud. Nút "Đăng nhập" trong dải ẩn khi đã đăng nhập (`window.__myfinSignedIn`, đặt trong `updateAuthHeaderUI`).
- **Hoàn tác khi xóa** (v35): xóa giao dịch, tài sản, lần mua, lần cổ tức, khoản định kỳ, nhóm lọc đều hiện thông báo có nút "Hoàn tác" khoảng 6 giây (`showToast(msg, isError, { label, fn })`). Cách làm: `takeUndoSnapshot()` chụp `store` ngay trước khi xóa; `toastDeletedWithUndo` ghi lại `persistSeq` sau khi lưu; `undoDelete` chỉ khôi phục khi từ đó chưa có lần lưu nào khác và `store` chưa bị bản Cloud thay (nếu không thì báo "Không hoàn tác được"), nên không làm mất thay đổi mới hơn. Bản chụp chỉ nằm trong bộ nhớ, không lưu vào database. Hộp xác nhận trước khi xóa vẫn giữ. **Thêm chỗ xóa mới thì dùng cùng cách này.**
- **Xuất Thu chi ra Excel** (nút "Tải Excel" trong thẻ tổng kết tab Thu chi, `exportCashflowXlsx`, v35): xuất **mọi** khoản thu và chi của kỳ đang xem (không theo bộ lọc loại / nhóm / tìm kiếm) ra `MyFin_ThuChi_<kỳ>.xlsx`. Sheet "Thu chi": Ngày, Giờ, Loại, Nhóm, Ghi chú, Thu, Chi, hàng Tổng cộng và Còn lại (công thức SUM). Sheet "Theo nhóm": COUNTIFS / SUMIFS. File .xlsx tự tạo không cần thư viện (`buildXlsxBlob`, zip kiểu "stored" + CRC32); công thức có kèm sẵn kết quả để trình xem nhanh trên iPhone (không tự tính) vẫn hiện số. Không ghi gì vào store / database. Số xuất ra là số thật kể cả khi đang ẩn số tiền.
- **Đối chiếu danh mục** (tab Đầu tư › nút "Khác" › "Đối chiếu danh mục", `reconcileModal`, v36). Lý do: người dùng hay quên ghi lần mua / bán / cổ tức, nhất là khi giao dịch nhiều. Thay vì ghi từng lệnh, họ dán danh mục đang giữ trên app chứng khoán / quỹ / sàn (`Mã; Số lượng; Giá vốn TB`, giá vốn không bắt buộc; có câu lệnh AI `RC_AI_PROMPT` để chuyển ảnh chụp thành dòng). Chỉ cho nhóm Cổ phiếu, Quỹ, Crypto (`RC_CHANNELS`).
  - `rcParseLines` đọc dòng (cổ phiếu: giá vốn < 1000 thì ×1000). `rcBuildPlan` so với MyFin (tài sản đầu tiên cùng mã trong nhóm, như `biFindAsset`) → mỗi mã là `ok` / `buy` / `sell`. Ô "Đây là toàn bộ nhóm này" (mặc định tắt): mã có trong MyFin mà không có trong danh sách = bán hết.
  - Giá đề xuất: mua thiếu có giá vốn TB → giá sao cho **giá vốn TB trên MyFin bằng giá vốn TB thật** (`(TB thật × SL thật − tổng giá vốn MyFin) / SL thiếu`, chỉ dùng nếu nằm trong 0,2–5 lần TB); mã mới → bằng giá vốn TB; giá tính ra ≤ 5% giá vốn TB (số lượng tăng mà giá vốn TB giảm theo) → đề xuất **CP thưởng giá 0** (crypto: Thưởng / Earn), vì đó gần như chắc là cổ tức bằng cổ phiếu — mỗi dòng có nút đổi Mua / CP thưởng (`rcSetKind`); còn lại → giá thị trường. Cổ tức tiền mặt **không** phát hiện được bằng đối chiếu (tiền nằm ngoài danh mục). Bán thiếu → giá thị trường (không suy ra được giá bán). Người dùng sửa được giá; dòng nào thiếu giá hoặc ngày ghi sớm hơn lần mua thì không cho ghi.
  - Ghi bằng `applyImportRows` (hàm dùng chung với Nhập nhanh, tách ra từ `biSubmit`): mua phí 0% (giá đã tính để khớp), bán dùng ô "Phí + thuế bán" (cổ phiếu 0,13%), thuế CP thưởng như thường. **Không đụng Tiền mặt** (giống Nhập nhanh). Có nút Hoàn tác (`takeUndoSnapshot`). Mọi lần đối chiếu (kể cả khi đã khớp hết) đặt `store.lastReconcileAt` = hôm nay.
- **Nhắc đối chiếu** (`renderReconcileHint`, dải xanh ở tab Đầu tư, v36): hiện khi có cổ phiếu / quỹ / crypto đang giữ và đã ≥ 30 ngày (`RC_REMIND_DAYS`) không có lần mua, bán, cổ tức hay đối chiếu nào (`getReconcileReminder`). "Để sau" ẩn 7 ngày (`RC_SNOOZE_DAYS`, localStorage `myfin_reconcile_snooze_v1`, chỉ trên máy này). Không nhắc với dữ liệu mẫu hoặc khi đang xem dữ liệu được chia sẻ. Chỉ hiện trong app, không có thông báo đẩy.
- **Ghi lại khoản cũ** (v41, nút "Ghi thêm một khoản giống vậy cho hôm nay" trong màn Sửa giao dịch, `repeatEditingTx`; tên cũ "Ghi lại cho hôm nay" bị chê khó hiểu): thêm khoản mới theo số tiền / loại / nhóm / ghi chú **đang hiện trong form**, ngày giờ hiện tại; khoản cũ giữ nguyên; theo `autoSyncCash`; có Hoàn tác. Ẩn với nhóm `dau_tu` (cổ tức, chốt lời gắn với tài sản) và khi chỉ được xem.
- **Nhắc đăng nhập** (v49, `#loginHint`, `needsLoginReminder`): hiện khi chưa đăng nhập và đã có từ 10 khoản / lần mua do người dùng nhập (không tính mục mẫu). Chỉ hiện khi Firebase đã trả lời là chưa đăng nhập (`__myfinSignedIn === false`), nên mất mạng không nhắc nhầm. Chỉ hiện ở Thu chi và Đầu tư; **không** hiện ở Nhập nhanh vì sẽ đẩy ô ghi chú xuống dưới phím số. Màu dùng biến `--hero-*` để không chói ở nền tối. "Để sau" ẩn 14 ngày, chỉ trên máy này. Đang hiện lời nhắc này thì ẩn lời nhắc sao lưu.
- **Nhắc sao lưu 6 tháng một lần** (v41, `#backupHint`, `getBackupReminder`): `store.lastBackupAt` = ngày bấm "Xuất file sao lưu" gần nhất (đồng bộ giữa các máy). Chưa xuất lần nào thì tính từ **lúc nhập** khoản đầu tiên (thời điểm trong id), không theo ngày giao dịch. Cần từ 50 mục trở lên; không nhắc với dữ liệu mẫu / dữ liệu được chia sẻ. "Để sau" ẩn 30 ngày trên máy đó.
- **Tiết kiệm nhập theo tiêu chí sổ** (lãi suất, kỳ hạn, cách trả lãi, thuế 5%), kể cả BUFF, TIMA. Chủ app **không** muốn kiểu "theo số dư" cho tiết kiệm. Cách nhập nhanh:
  - **Nhập nhanh › nhóm "Tiết kiệm (sổ ngân hàng, BUFF, Tima…)":** mỗi dòng một khoản gửi `Tên; Số tiền; Lãi suất; Kỳ hạn (tháng, 0/KKH); Ngày gửi; Cuối kỳ | Hàng tháng | Ngày N; Thuế 5%`. Hàm đọc là `biParseSavingsLine`, chịu được `50.000.000`, `9.5%`, `12 tháng`. Hàm ghi là `biSubmitSavings`: cùng tên thì gộp vào một tài sản với nhiều lần gửi; mỗi lần gửi lưu đủ thông số; không đụng Tiền mặt. "Thay toàn bộ" phải xác nhận trước và có tự sao lưu.
  - **Câu lệnh AI** `SV_AI_PROMPT`: chụp màn hình app ngân hàng / BUFF / TIMA, nhờ AI miễn phí chuyển thành dòng. Ảnh không lên app hay Cloud.
  - Ô phí mua/bán bị ẩn khi chọn nhóm này.
- **Kiểu "theo số dư" đã gỡ hẳn ở v34.** Kiểu này có ở v32–v33 (nhóm `sinh_loi`, `balanceMode`); chủ app không dùng, và đã kiểm tra trên Firebase là không tài khoản nào có khoản kiểu này. `migrateStoreIfNeeded` chỉ còn dọn dấu vết: khoản sót thì đưa về `tiet_kiem` và xóa `balanceMode`/`balanceAt`; `channelOrder` tự bỏ `sinh_loi`.
- **Bất động sản nhập gọn:** form chỉ có tên, ngày mua, **giá mua tổng** (đã gồm phí/thuế) và **giá trị hiện tại ước tính** (`naReValue`, trống = bằng giá mua), ghi chú. Ẩn số lượng, đơn vị và phí: `quantity = 1`, `unit = 'BĐS'`, `marketPrice` = giá trị hiện tại. Form "Mua thêm" của bất động sản cũng ẩn số lượng và phí.

## 5b. Giao diện (điện thoại)

- Trên điện thoại, cả trang cuộn theo cửa sổ. CSS `@media (max-width: 639px)` đặt `#appShell { overflow: clip }` và `main { overflow: visible }`. **Đừng** thêm `overflow: hidden/auto` cho phần tử cha của tab: `position: sticky` sẽ hỏng.
- Bàn phím số Nhập nhanh (`#qaKeypadCard`) dính ở đáy, ngay trên thanh tab (`--qa-sticky-bottom`, do `updateQaStickyOffset` đặt theo chiều cao thanh tab). Khi đang gõ vào ô nhập trong tab Nhập nhanh thì bỏ dính để không che ô.
- **Dải "Ghi nhanh"** (v50, đầu tab Nhập nhanh, `renderQaQuick`, `getQuickItems`): các khoản đã ghi ≥ 2 lần trong 60 ngày, gộp theo loại + nhóm + ghi chú (không phân biệt dấu, hoa thường), nhiều lần nhất đứng trước, tối đa 8; số tiền là số hay gặp nhất. Bỏ nhóm `dau_tu` và khoản định kỳ. Tính lại từ Thu chi mỗi lần vẽ, **không lưu gì thêm** vào `store`. Chạm = **điền sẵn** (`useQaQuick`), bấm Lưu mới ghi, để không ghi nhầm; bấm số ngay sau đó thì thay số tiền (`qaAmountPrefilled`). Chưa có khoản lặp lại thì ẩn dải. Khi có dải, class `co-ghi-nhanh` thu bớt khoảng cách để ô ghi chú không bị phím số che. Đặt ở đầu trang vì phần dưới bàn phím số phải cuộn mới thấy.
- **Trang Nhập nhanh (v47, mẫu chủ app chọn):** thẻ số tiền `#qaAmountCard` dùng chung màu `--hero-*` với thẻ tổng; 6 nhóm trên 1 hàng (`.qa-cat`, biểu tượng màu `catIconHtml`); **chỉ nút Lưu tô đậm**, mục đang chọn khác dùng nền nhạt / viền. `fitQaAmount()` đặt bề rộng ô số và tự nhỏ chữ khi số dài: chỗ nào gán giá trị cho `#qaAmountInput` thì gọi lại hàm này. Màn hình cao ≤ 790px có CSS thu gọn để phím số không che ô ghi chú (đã đo ở 390×664). **Còn hạn chế:** máy rất nhỏ (360×640, 375×553, 320×568) phím số vẫn che một phần tag / ghi chú, phải cuộn; bản trước v47 che nhiều hơn.
- **Font: giữ Inter** (22/12/2026 đã so với Plus Jakarta Sans, Manrope, Be Vietnam Pro; chủ app chọn giữ).
- Nút Chi tiêu / Thu nhập nằm ở đầu thẻ số tiền, chia đôi bề ngang. Số tiền nhanh là một dải cuộn ngang. Các dải cuộn ngang có class `scroll-fade`; mép phải chỉ mờ khi còn mục bị khuất (`updateScrollFades` bật class `has-more`, chạy khi cuộn, đổi kích thước hoặc DOM thay đổi).
- Thu chi ẩn nhóm 0 đ. Ô "Gồm tiền mặt" = cộng Tiền mặt vào Tổng tài sản và biểu đồ phân bổ.
- **Định dạng số thống nhất kiểu USD** (dấu phẩy ngăn hàng nghìn, dấu chấm thập phân: 1,000,000.5), theo quyết định của chủ app. **Không** đổi sang kiểu Việt Nam. Hiển thị dùng `formatVND` / `formatNumberEN` / `toLocaleString('en-US')`; không dùng `toLocaleString()` không có locale, vì kết quả sẽ phụ thuộc cài đặt điện thoại. Ô nhập vẫn đọc được cả `50.000.000` khi dán từ chỗ khác.
- **Chọn kỳ ở Thu chi gọn một dòng** (v35): `‹ Tháng 12/2026 ›`. Chạm vào giữa (`toggleCfPeriodPicker`) để mở bảng chọn năm / Cả năm / quý / nhiều tháng (`#cfPeriodPicker`, mặc định đóng, chọn quý / Tháng này / Cả năm thì tự đóng). Nhãn do `getCfPeriodShortLabel` tạo: "Tháng N/YYYY", "Quý N/YYYY", "Cả năm YYYY", "N tháng · YYYY". Mũi tên đi từng tháng; đang xem một quý thì đi từng quý; nhiều tháng khác thì đi từng năm.
- **Thẻ "Chi tiêu theo nhóm / mục đích"** (v38): hai tab `Theo nhóm` / `Theo mục đích` (`cfBreakdownTab`, `setCfBreakdownTab`, không lưu). Cả hai cùng một kiểu: danh sách có tên, số tiền, % trên tổng chi của kỳ, thanh tỷ trọng; **chạm một dòng để lọc** danh sách bên dưới, chạm lại để bỏ, và app **cuộn xuống hộp "Đang lọc"** (`scrollToCfResults`).
  - Tab Mục đích (`renderCfPurposeBreakdown`, tính trên **khoản chi** của kỳ đang xem): nhóm lọc ★ của người dùng trước (thanh màu cam, nút ✎ cuối dòng mở form sửa / xóa, không bật lọc), rồi tối đa 16 mục app tự gom từ ghi chú theo tag (`computePurposeTags`). Hiện 5 dòng + "Xem thêm N mục" (`cfPurposeShowAll`); dòng đang chọn luôn hiện. Nút **"＋ Tạo nhóm lọc"** luôn ở cuối danh sách. Chọn một mục khi đang ở "Thu" thì tự sang "Chi".
  - Form tạo / sửa nhóm lọc (`cfSavedFilterForm`) nằm trong thẻ này; mở từ "＋ Tạo nhóm lọc", ✎, hoặc "Lưu thành nhóm lọc" ở hộp Đang lọc (`openCfSavedFilterForm` tự chuyển sang tab Mục đích và cuộn tới form).
  - Lý do (12/2026): trước đây mục đích là **dải chip cuộn ngang** ở khu lọc: phần lớn chip và nút "+ Nhóm lọc" bị khuất, mỗi nhóm ★ kèm một nút ✎ riêng, và có hai cách dùng khác nhau cho hai bảng thống kê. Gộp vào một thẻ, một cách dùng. **Đừng thêm lại dải chip cuộn ngang.**
- **Lọc Thu chi** (v37). Thứ tự từ trên xuống: hàng nút loại `Tất cả / Thu / Chi` (`cfTypeFilter`) + nút xếp `⇅ Mới nhất / Lớn nhất` (`cfSortMode`, `toggleCfSort`); ô tìm kiếm + nút phạm vi `Chỉ kỳ này / Mọi lúc` (`cfAllTime`, áp cho tìm kiếm và mọi bộ lọc); hộp tổng kết có dòng **"Đang lọc:"** mỗi bộ lọc một chip ✕ (`renderCfActiveFilters`, `clearCfFilterPart`).
  - Khoản thu **không hiện hai lần**: khung "Các khoản thu trong kỳ" chỉ hiện ở "Tất cả", xếp Mới nhất, không lọc nhóm (`showIncomeCard`); khi đó danh sách theo ngày bỏ các dòng thu (dòng ngày vẫn có tổng thu, ngày chỉ có khoản thu thì bỏ qua). Chọn "Thu" thì ẩn khung, khoản thu nằm trong danh sách.
  - Lọc theo nhóm (chạm dòng trong biểu đồ phân bổ, chỉ có nhóm **chi**): chỉ lấy khoản chi; đang ở "Thu" thì tự chuyển sang "Chi"; chọn "Thu" thì bỏ lọc nhóm.
  - Xếp "Lớn nhất": danh sách phẳng theo số tiền giảm dần (có ngày ở mỗi dòng), ẩn khung khoản thu. `cfSortMode` chỉ là trạng thái màn hình, không lưu.
  - Nút cũ "Chi trên 1 triệu" đã **bỏ** ở v37: chủ app chọn chỉ giữ cách xếp "Lớn nhất" (đã thử thêm ô chọn mức "Khoản lớn" rồi bỏ vì rối mắt, ít người cần cộng tổng các khoản lớn). Đừng thêm lại bộ lọc theo mức số tiền nếu chủ app không yêu cầu.
  - "Lớn nhất" cố ý **không lưu** khi đóng app (giống mọi bộ lọc khác): bộ lọc còn bật khi mở lại dễ làm người dùng tưởng mất dữ liệu (xem mục 5, lọc tháng hiện tại).
- **Nút ẩn số tiền** (con mắt trên thanh trên cùng, `toggleHideAmounts`, v35): `formatVND` / `formatCompactVND` trả `••••••`, ô Tiền mặt hiện dấu chấm khi không gõ (`html.amounts-hidden`). Phần trăm, số lượng, giá đơn vị vẫn hiện. Cài đặt riêng từng máy: localStorage `myfin_hide_amounts_v1`, **không** nằm trong `store` nên không lên Firestore. Ô nhập số tiền (Nhập nhanh, các form) không bị ẩn để người dùng thấy mình gõ gì. Số hiện ra mà không đi qua `formatVND` thì sẽ không được ẩn: khi thêm chỗ hiển thị số tiền, luôn dùng `formatVND`.
- Thanh trên cùng: dưới 440px nút Sáng/Tối chỉ còn biểu tượng (`#themeLabel` ẩn), dưới 380px ẩn dòng chữ phụ "Chi tiêu & đầu tư" (`#hdrSubtitle`), để đủ chỗ cho nút ẩn số tiền.
- **Thẻ tài sản mặc định thu gọn** (v35, `expandedAssetIds` bắt đầu rỗng): chỉ hiện tên, giá trị hiện tại, lãi/lỗ (%), lãi kép/năm (hoặc "Chưa đủ 1 năm"; tiết kiệm hiện lãi %/năm) và nhắc "Có N kỳ lãi chưa ghi vào Thu chi" nếu có. Chạm thẻ để mở đủ chi tiết, nút Mua thêm / Cổ tức / Bán và lịch sử mua, bán, cổ tức; chạm tên hoặc nút ▲ để thu gọn. Thêm tài sản / mua thêm / bán vẫn tự mở thẻ đó.
- Tailwind đã biên dịch sẵn: chỉ dùng class đã có trong file (kiểm tra bằng grep), nếu không thì dùng style inline.

- **Giao diện từ v42 (mẫu 2 chủ app chọn, chỉnh thêm ở v43–v47):**
  - **Màu:** màu nhấn `--accent` / nút chính `--btn-primary-bg` = xanh `#00668D` (sáng), `#7EC4E3` (tối). Thẻ tổng `.hero` (từ v45): nền xanh **rất nhạt** (sáng) / xanh xám tối (tối), màu nằm trong các biến `--hero-*`. Bản v42 dùng nền xanh đậm với chữ xanh lá, hồng: chủ app thấy đau đầu. **Đừng quay lại nền đậm, đừng thêm nhiều màu chữ vào một thẻ.** Từ v46 thẻ Thu chi và thẻ Đầu tư **cùng một bố cục**: nhãn, số lớn, dòng phụ (`#cfSavingsPct` + `#cfSavingsLabel`), đường kẻ, hai số trái / phải, hàng nút 1 nút chính + 1 nút phụ. Sửa một thẻ thì sửa cả thẻ kia.
  - **Đầu tab Đầu tư:** tổng tài sản → lãi/lỗ → vốn, lãi đã chốt → "Thêm tài sản" + nút **"Khác"** (`togglePfMore`: Cập nhật giá, Nhập nhanh nhiều mã, Đối chiếu danh mục).
  - **Thẻ phân bổ:** biểu đồ tròn SVG (`#pfAllocationDonut`), chạm một phần hoặc một dòng thì mở nhóm đó. Dòng Tiền mặt (ô "Gồm tiền mặt", nút "Tự động", số dư, nhắc âm tiền) nằm ngay dưới; cách tính không đổi.
  - **Đầu tab Thu chi:** "Còn lại" là số lớn nhất; dòng phụ ghi "x% thu nhập còn giữ lại", hoặc "Chi nhiều hơn thu", "Chưa có khoản thu trong kỳ này", "Chưa có khoản nào trong kỳ này". Dưới là Tổng thu / Tổng chi, thanh ngân sách, nút "Ghi thu chi" (`#cfAddBtn`, mở Nhập nhanh) và "Tải Excel" (`#cfExportBtn`). Khung "Gần đây" (v42–v50) **đã bỏ ở v51**: lặp lại danh sách bên dưới và dải Ghi nhanh, làm loãng bố cục; đừng thêm lại.
  - **Biểu tượng nhóm có nền màu** (`catIconHtml`, `catColor`). Từ v43 dùng **bộ màu dịu**: màu gốc trong dữ liệu người dùng được đổi khi hiển thị qua bảng `SOFT_COLORS` (không sửa dữ liệu); nhóm tài sản đổi thẳng trong `ASSET_CHANNELS`. Chủ app thấy các màu gắt (như `#2563EB`) bị chói: thêm nhóm mới thì chọn màu có độ dịu tương đương.
  - Thanh tab dưới: tab đang mở có vạch màu ở trên thay vì khối đậm.
  - **Một logo cho mọi nơi:** SVG chữ MF có mũi tên ở thanh trên, màn hình chờ và icon. Sửa thì sửa đủ 3 chỗ (2 chỗ trong index.html, 2 file icon).

## 5c. Hướng dẫn sử dụng (v39)

- **Người dùng mở ở đâu:** Cài đặt › "Hướng dẫn sử dụng" (nút đầu tiên). Hoặc gửi link `https://honganhtran.github.io/myfin/huong-dan.html` cho người chưa cài app. Mỗi mục có link riêng, ví dụ `…/huong-dan.html#cau-hoi`.
- **Trong app:** `openGuide()` mở `#guideModal` phủ kín màn hình, bên trong là iframe `#guideFrame` trỏ tới `huong-dan.html`. App không tải lại, đóng ra vẫn ở chỗ cũ. `openGuide` thêm một mốc lịch sử (`history.pushState`), nên nút / thao tác **Quay lại** của điện thoại đóng hướng dẫn thay vì thoát app; `closeGuide()` gọi `history.back()`, `popstate` mới thực sự ẩn (`hideGuide`).
- **Trang tự nhận biết đang nằm trong app** (có `parent.closeGuide`): thêm class `trong-app` và `data-theme` theo Sáng / Tối của app; ẩn phần `.chi-web`; bấm mục lục thì cuộn mà **không** thêm vào lịch sử duyệt (nếu thêm, người dùng phải bấm Quay lại nhiều lần mới đóng được); link về app thì đóng hướng dẫn.
- **Nội dung:** 8 mục, HTML viết tay, không có bước build. Mỗi ý là một `<li data-k="từ khóa tìm kiếm">` gồm `<h3>`, `<p>` và ảnh `.pic` (nếu có). Thêm ý mới thì thêm `<li>`, ghi vài từ khóa người dùng hay gõ vào `data-k`. Thêm mục mới thì thêm cả dòng ở `#muc-luc`, `id` của `<section>` chỉ dùng chữ thường không dấu và dấu gạch ngang.
- **Tìm kiếm** không phân biệt dấu; ưu tiên tiêu đề, rồi tới `data-k`; chỉ dò phần giải thích khi hai chỗ trên không có kết quả (nếu không, gõ "ban" sẽ ra mọi chữ "bạn").
- **Bố cục:** điện thoại 1 cột, ảnh nằm ngay dưới bước nó minh họa; từ 700px là 2 cột CSS (`columns`). Đừng tách ảnh thành cột riêng: từng làm vậy và để lại nhiều khoảng trống.
- **Ảnh:** đổi giao diện xong thì chạy `cd tests && node chup-anh-huong-dan.js`: tự chụp lại cả 18 ảnh từ app với **dữ liệu mẫu** và sửa kích thước trong `huong-dan.html`. Thêm ảnh mới thì thêm một dòng vào `SHOTS`. Chụp xong **phải mở xem ảnh**: đổi bố cục có thể làm ảnh bị cắt sai chỗ (đã gặp ở v47). Không dùng ảnh có dữ liệu thật.
- **Giọng văn** (chủ app yêu cầu): nói thẳng tính năng và cách làm, không khẩu hiệu, không lời văn hoa mỹ.
- **Màu:** dùng biến CSS + `prefers-color-scheme`, không dùng `light-dark()` (iPhone cũ hơn iOS 17.5 không hiểu).
- **Mất mạng:** `huong-dan.html` nằm trong `SHELL_FILES`; ảnh được lưu sau lần mở đầu tiên. Trong `sw.js`, trang dự phòng `index.html` không áp dụng cho iframe, để app không bị mở lồng trong chính nó.
- **Các bản khác:** bản PDF và HTML một file gửi chủ app để lưu trữ (xuất lại theo v47 ngày 22/12/2026); trang hướng dẫn và bộ slide 14 trang trên claude.ai là bản cũ, giao diện trước v42. **Bản trong repo là bản chính**, các bản kia không tự cập nhật.

## 6. Giá thị trường

| Loại | Nguồn | Ghi chú |
|---|---|---|
| Cổ phiếu, vàng | Google Apps Script, link `/exec` gắn cứng ở hằng số `BUILTIN_LIVE_PRICE_API` trong index.html | Người dùng không phải nhập. Ô "Nguồn giá nâng cao" chỉ để ghi đè (`store.customPriceApiUrl`, ưu tiên hơn mặc định) |
| Quỹ mở | `POST https://api.fmarket.vn/res/products/filter` (gọi thẳng từ app, lấy NAV theo `shortName`) | Dự phòng nếu script không có mã quỹ |
| Crypto | CoinGecko `simple/price` (VND) | ~40 coin phổ biến (`cryptoMap` trong `index.html`); coin khác nhập giá tay |
| Tiết kiệm, BĐS | Nhập tay | |

**Giao thức Apps Script:** `GET <exec>?stocks=FPT,TCB&funds=..&golds=SJC_MIENG,PNJ_NHAN` → JSON `{ok, updatedAt, prices:{MÃ: giá}}`. App cũng chấp nhận `data` hoặc JSON phẳng, khóa không phân biệt hoa thường. Mã không tồn tại bị bỏ qua (dòng đó báo "cần nhập tay"). Script nhận **mã cổ phiếu bất kỳ** (đã thử VNM, VCB, SSI), nhưng chỉ trả các loại vàng nó biết.

**Mã vàng** (`GOLD_BRAND_PRESETS`): `SJC_MIENG` (lượng), `SJC_NHAN`, `BTMC_SJC`, `BTMC_NHAN`, `PNJ_SJC`, `PNJ_NHAN`, `DOJI_SJC`, `DOJI_NHAN`, `PHUQUY_SJC`, `PHUQUY_NHAN`, `MIHONG_SJC`, `MIHONG_999` (nhẫn tính theo chỉ). Hàm `resolveGoldApiCode` đổi bí danh (SJC → SJC_MIENG…).

**Tài sản phải có `ticker`** thì app mới biết gọi mã nào (nếu thiếu, app đoán từ tên bằng `inferTickerFromAssetName`; không đoán được thì báo "cần nhập tay").

**Rủi ro cần nhớ:**
- Link `/exec` nằm công khai trong mã nguồn. Script chỉ được trả giá thị trường; **không bao giờ cho script đọc/ghi dữ liệu cá nhân**.
- Sửa script Apps Script: dùng **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới** để **giữ nguyên link**. Tạo triển khai mới sẽ đổi link và app mất giá (khi đó sửa `BUILTIN_LIVE_PRICE_API`).
- Bản sao mã nguồn script: `apps-script/Code.gs` (bản chạy thật nằm trong tài khoản Google của chủ app; sửa bên đó xong thì chép lại file này cho khớp). Không được đưa khóa bí mật hay dữ liệu cá nhân vào script vì repo công khai.

**Script lấy giá từ đâu** (mỗi nguồn có bộ nhớ đệm trong `CacheService`):

| Loại | Nguồn (theo thứ tự thử) | Đệm |
|---|---|---|
| Cổ phiếu | VPS `bgapidatafeed` (giá khớp gần nhất, hết giờ thì giá tham chiếu) → Entrade (giá đóng cửa 7 ngày gần nhất) → Yahoo Finance `.VN` | 3 phút |
| Quỹ | API Fmarket (NAV) | 10 phút |
| Vàng | Đọc bảng giá HTML trên webgia.com → giavang.org, lọc dòng theo từ khóa trong `brandConfigs` | 5 phút |

- Vàng lấy **giá mua vào của tiệm** (giá bạn bán lại được), tức định giá thận trọng, không phải giá bán ra.
- **Chỗ dễ hỏng nhất là giá vàng**: script đọc HTML của trang web khác. Nếu trang đổi giao diện, giá vàng trả về rỗng và app báo "cần nhập tay". Khi đó sửa `getParsedRowsForSlug` / từ khóa trong `brandConfigs`.
- `normalizeGoldUnit` đoán đơn vị bằng ngưỡng cố định (giá < 300.000 coi là nghìn đồng; vàng miếng < 30 triệu thì nhân 10; vàng nhẫn > 30 triệu thì chia 10). Đúng ở mức giá hiện tại (miếng ~130 triệu/lượng, nhẫn ~13 triệu/chỉ), nhưng **sẽ sai nếu vàng tăng quá ~2,3 lần** (nhẫn > 30 triệu/chỉ). Khi đó phải nâng ngưỡng.
- Gọi không kèm tham số thì trả vài mã mẫu (FPT, VEA, SJC_MIENG, PNJ_NHAN), chỉ để kiểm tra nhanh.
- Bộ kiểm thử trong `tests/` giả lập script, **không** kiểm tra script thật. Muốn kiểm tra script thật: mở `<link /exec>?stocks=FPT&golds=SJC_MIENG,PNJ_NHAN` trên trình duyệt.
- Khi lấy giá lỗi, banner ở màn "Cập nhật giá" nêu lý do (chưa có link, HTTP lỗi, không phải JSON, JSON rỗng). Biến debug: `window.__priceApiError`.
- Giá lấy được trong màn "Cập nhật giá" chỉ là **bản nháp** cho tới khi người dùng bấm "Lưu bảng giá".
- **Tự lấy giá ngầm khi mở app** (`autoRefreshPrices`, chạy 2,5 giây sau khi mở và khi app quay lại từ nền). Trong giờ giao dịch (T2–T6, 9:00–15:00) lấy lại nếu đã quá 30 phút; ngoài giờ chỉ lấy nếu chưa có giá sau giờ đóng cửa gần nhất hoặc chưa lấy trong hôm nay (`shouldAutoRefreshPrices`). Không có bộ hẹn giờ chạy nền.
- **Ưu tiên database nhẹ:** giá lấy tự động **chỉ lưu trên máy** (`localStorage` khóa `myfin_live_prices_v1` + bản dữ liệu trên máy), **không** gọi `persistStore()` nên không tạo lần ghi Firestore nào. Giá chỉ lên đám mây khi người dùng tự lưu giá hoặc khi có thay đổi khác cần lưu. Khi dữ liệu đám mây về (`onMyFinCloudUpdate`) thì áp lại giá trên máy (`applyCachedLivePrices`) để không lùi về giá cũ. Người dùng tự sửa giá (chạm giá trên thẻ hoặc "Lưu bảng giá") thì xóa giá tự động tương ứng (`forgetLivePrices`) để giá tay được ưu tiên. **Đừng đổi sang `persistStore()`** — có test bảo vệ.
- Database không phình theo thời gian vì giá: không lưu lịch sử giá, mỗi lần lưu chỉ ghi đè đúng một bản ghi.

## 7. Nhập nhanh (dán / file CSV)

Tab Đầu tư → "Khác" → "Nhập nhanh nhiều mã". Mỗi dòng: `Mã; [Loại]; Số lượng; Giá; Ngày dd/mm/yyyy`.

- Loại: bỏ trống hoặc `Mua`; `Bán`; `Cổ tức` (ghi **số tiền thực nhận**); `CP thưởng` (ghi số cổ phiếu); crypto có thêm `Earn` / `Staking` / `Airdrop` (ghi số coin, giá vốn 0).
- Giá cổ phiếu nhỏ hơn 1000 tự nhân 1000 (người dùng hay gõ "62.7").
- Có ô phí mua % và phí + thuế bán %. Mặc định cổ phiếu (TCBS): mua 0,03%, bán + thuế 0,13%.
- Chế độ **"Thay toàn bộ nhóm"** xóa sạch tài sản, lịch sử bán, cổ tức của nhóm đó rồi nhập lại; tiền mặt giữ nguyên. **Rất nguy hiểm**: luôn xác nhận với người dùng trước.
- **Lệnh trùng** (v52, `biMarkDuplicates`, `biCountExisting`): dòng trùng mã + loại + ngày + số lượng + giá (cổ tức: số tiền) với lệnh đã ghi thì mặc định **bỏ qua**, có nút "Vẫn nhập". Đếm theo số lệnh: đã có 1 mà dán 2 dòng giống nhau thì chỉ bỏ qua 1. Hai dòng giống nhau trong chính danh sách vừa dán chỉ nhắc, vẫn nhập. Lần mua đã bán bớt so theo `boughtQty`; đã bán hết thì tìm trong `undo.consumed` của lần bán gần nhất. Không áp dụng cho "Thay toàn bộ nhóm", tiết kiệm, file Binance (có cách chống trùng riêng). **Không nhận ra:** lệnh ghi khác ngày hoặc khác giá (ví dụ phần thiếu do Đối chiếu danh mục ghi thêm), lần mua đã bán hết từ các lần bán cũ hơn.
- Hàm: `biParse`, `biRender`, `biSubmit`, `biWipeChannel`, `openBulkImportModal`, `biOnChannelChange`.
- Không có API chính thức để lấy lệnh/giá vốn/cổ tức từ TCBS hay Fmarket nên phải nhập qua dán/CSV.

### Nhập crypto từ Binance (nhóm Crypto trong Nhập nhanh)

Người dùng thường chỉ có app, file Excel, tài khoản sàn và AI miễn phí — hướng dẫn nằm **ngay trong màn Nhập nhanh** ("Cách lấy file?"), không phụ thuộc AI agent.

- Lấy file trên binance.com: **Orders → Spot Order → Trade History → biểu tượng tải xuống → Data Download Center**. Data Type **Spot – Trade History** (lệnh Spot) hoặc **Asset History – C2C History** (P2P); Time Range **Customize** (chọn được nhiều năm); định dạng **CSV**; Generate → Download sau ~5 phút (link giữ 7 ngày; quota 300 / 100 lần mỗi tháng). Binance trả về **.zip chứa CSV** — app đọc thẳng .zip (`bnReadZipCsvTexts`, dùng `DecompressionStream('deflate-raw')`), không cần giải nén. Trang "Trade History" thường chỉ hiện 6 tháng — phải dùng Download Center.
- Đọc theo **tên cột**, chịu được nhiều kiểu (`bnParseTrades`): "Date(UTC+7)/Date(UTC)" (UTC thì +7 giờ), Pair/Symbol, Side/Type, Price, Executed/Filled + Amount (tiền) hoặc Amount (số lượng) + Total, Fee (có thể kèm đơn vị như `0.00000056BTC`) hoặc Fee Coin riêng. Chỉ nhận cặp với stablecoin (USDT, FDUSD, USDC…); cặp khác (ETH/BTC) bị bỏ qua và báo.
- Phí: trả bằng chính coin mua → trừ vào số lượng; bằng USDT → cộng giá vốn; bằng BNB → ước 0,075% giá trị lệnh.
- **P2P / C2C** (`bnParseP2P`): lệnh **mua/bán coin bằng VND** (vd mua BTC 4.000.000 đ) → nhập thẳng thành lần mua/bán đúng số tiền; lệnh **mua USDT** → tính giá USDT trung bình để quy đổi lệnh Spot. Không có P2P thì dùng tỷ giá người dùng nhập (mặc định lấy giá USDT/VND hiện tại từ CoinGecko).
- Gộp các lệnh cùng **ngày + coin + chiều** thành 1 dòng (database nhẹ). Chống nhập trùng: mỗi tài sản lưu `bnSyncedAt` (Spot) và `bnP2pSyncedAt` (P2P) = thời điểm lệnh mới nhất đã nhập; lần sau bỏ qua lệnh cũ hơn (chế độ "Thay toàn bộ nhóm" thì không bỏ qua). Dòng lỗi (vd bán nhiều hơn số giữ do coin nạp từ ví khác) bị **bỏ qua** khi nhập, các dòng khác vẫn nhập.
- Tài sản crypto mới tạo có đơn vị = mã coin (BTC). Tự lấy giá crypto qua CoinGecko theo `cryptoMap` (~40 coin phổ biến); coin ngoài danh sách phải nhập giá tay.
- **Số lượng giữ 8 chữ số thập phân** (`QTY_DECIMALS`) ở mọi chỗ (bán, hoàn tác, hiển thị, ô nhập). Đừng làm tròn về 4 số — 0,00056 BTC sẽ sai ~7%.
- **Định dạng thật đã kiểm chứng (12/2026)** — file Spot tải từ Download Center: `.zip` chứa `Binance-Spot-Trade-History-<giờ>(UTC+7)-part1-of1.csv` (có BOM), cột `Order No,Time,Pair,Side,Price,Executed,Amount,Fee,AOR Conversion Pair,AOR Conversion Rate`; Time đã là giờ VN; Pair dạng `BTCUSDT`; Executed `0.00056BTC`; Amount `24.672256USDT`; Fee `0.00000056BTC`. File C2C (đã kiểm chứng): `.zip` chứa `Binance-C2C-Order-History-<giờ>(UTC+7)-part1-of1.csv`, cột `Order Number,Order Type,Asset,Fiat Type,Total Price,Price,Quantity,Exchange rate,Maker Fee,Taker Fee,Counterparty,Status,Created Time`; Status có `Completed` / `System cancelled`; **Taker Fee tính bằng coin và bị trừ vào số coin nhận** (vd mua USDT: Quantity 184.9, fee 0.07 → nhận 184.83) — parser đã trừ. Nếu báo "Không nhận ra file…", xin người dùng dòng tiêu đề để chỉnh `bnFindCol`.
- **Bài học khi hỗ trợ người dùng thật** (đã ghi vào mục "Gặp vấn đề?" trong app, `#biBnFaq` — sửa cả hai nơi khi có thay đổi):
  - Trang Orders → Trade History chỉ hiện 6 tháng; trang P2P Order chỉ lọc tối đa 180 ngày trong 24 tháng → luôn dùng **Data Download Center**. Bộ chọn ngày có nút **Confirm** nằm cuối hộp (có thể bị khuất, phải cuộn).
  - **Generate ≠ tải về**: phải đợi ~5 phút, tải lại trang, rồi bấm Download. Link giữ 7 ngày. Tải nhiều không ảnh hưởng tài khoản (quota ~300 Spot / 100 C2C mỗi tháng).
  - Đặt tiền tệ VND trong Binance chỉ đổi hiển thị; file vẫn tính USDT.
  - Người dùng Việt thường **mua coin trực tiếp bằng VND qua P2P** (BTC, ETH, BNB…) chứ không chỉ mua USDT → thiếu file C2C thì số coin trên app ít hơn ví.
  - Tỷ giá USDT: nếu biết lô USDT cụ thể đã dùng cho lệnh Spot thì gõ đúng giá đó thay vì giá trung bình.
  - Coin từ ví khác / Earn / Airdrop không có trong file → thêm tay; lệnh bán vượt số giữ bị bỏ qua.
  - Không đọc được file .zip trên trang Binance bằng script (link ở tên miền khác, bị chặn CORS) — muốn kiểm tra định dạng thì để người dùng tải về và đính kèm. **Đừng chặn `window.open` trong tab Binance** để "đọc thay vì tải": nút Download sẽ không chạy cho tới khi tải lại trang.

### Không có file? Nhờ AI miễn phí

Trong Nhập nhanh có mục "Không có file? Nhờ AI miễn phí chuyển giúp" với **câu lệnh mẫu** (nút Chép câu lệnh) để dán vào ChatGPT / Gemini / Copilot cùng ảnh chụp hoặc file Excel. Câu lệnh yêu cầu đúng định dạng `Mã; Loại; Số lượng; Giá; Ngày`, số không có dấu phân cách hàng nghìn, số lẻ dùng dấu chấm, giá bằng VND. Luôn nhắc người dùng kiểm tra bảng xem trước vì AI có thể đọc nhầm số.

Câu lệnh đổi theo nhóm đang chọn (`biOnChannelChange`): cổ phiếu / quỹ / vàng dùng câu chung (chữ nằm sẵn trong `#biAiPrompt`); tiết kiệm dùng `SV_AI_PROMPT`; **crypto dùng `CR_AI_PROMPT`** (v46): coin nhận miễn phí ghi `Earn` không kèm giá, bỏ qua nạp / rút / chuyển ví. Màn Đối chiếu có câu riêng `RC_AI_PROMPT`. Dòng ví dụ trong câu lệnh phải nhập được bằng `biParse` (có test).

## 8. Trang trí theo mùa (tự lặp lại hằng năm)

Hàm `pick(ngày)` trong script ở `<head>` chọn **một** mùa theo ngày hôm nay, gắn class mùa và class chung `mua` lên `<html>`. Thứ tự ưu tiên từ trên xuống:

| Class | Thời gian | Cảnh màn hình chờ (v54) | Ở logo thanh trên cùng |
|---|---|---|---|
| `bday` + `bday-nu` | Cả tháng 4: sinh nhật bạn nữ ("Happy Birthday Month") | Bánh kem hai tầng, dây cờ, nền hồng nhạt | Vương miện |
| `bday` + `bday-nam` | Cả tháng 7: sinh nhật bạn nam ("Happy Birthday Month") | Khinh khí cầu chở hộp quà | Mũ sinh nhật |
| `newyear` | 30/12 → 06/01 ("Happy New Year" + năm mới; ngày 30–31/12 dùng số năm **sắp tới**) | Số năm thật lớn, pháo hoa trên thành phố | Pháo hoa nhỏ |
| `xmas` | 01/12 → 29/12 | Logo trên quả châu treo cành thông, tuyết | Mũ ông già Noel |
| `mensday` | Đúng 19/11 ("Happy Men's Day", chủ app yêu cầu) | Bộ vest thắt nơ | Nơ vàng |
| `valentine` | 12/02 → 14/02 (nhường Tết nếu rơi vào mùng 1–3) | Trái tim bay ra từ lá thư | Trái tim |
| `tet` | 10/01 → hết mùng 10 Tết ("Chào xuân [Can Chi] [năm]") | Logo là dấu vàng trên bao lì xì, cành mai, nền sáng | Hoa mai |
| `halloween` | 24/10 → 31/10 | Logo khắc phát sáng trên quả bí ngô, lâu đài | Bí ngô |
| `trungthu` | Rằm tháng 8 âm lịch −7 ngày → +1 ngày | Logo giữa trăng tròn, dây đèn lồng, thỏ | Đèn ông sao |

- **Mỗi dịp chỉ một dòng chào.** Chủ app không thích câu phụ bên dưới (kiểu "Giáng sinh an lành"), đã bỏ; đừng thêm lại.
- Đã đề xuất nhưng chủ app chưa chọn: 8/3 và 20/10; 30/4 và 2/9.
- Test chạy `window.__pickSeason` cho **từng ngày từ 2026 đến 2126**.
- Tết/Trung thu tính bằng thuật toán lịch âm Việt Nam (Hồ Ngọc Đức, múi giờ +7, hàm `LUNAR()`), đúng cho mọi năm; Can Chi tính tự động. Tết 2030 theo lịch Việt là **02/02/2030** (sớm hơn lịch Trung Quốc 1 ngày): đúng, không phải lỗi. Tết luôn rơi khoảng 21/01–20/02 nên 10/01 luôn là trước Tết.
- **Mỗi dịp một cảnh riêng, logo nằm trong cảnh** (v54). Bản v42 dùng chung một khuôn (nền tối + logo giữa + hình nhỏ ở góc), chỉ khác màu: chủ app chê "na ná nhau". **Thêm dịp mới thì vẽ cảnh mới, đừng chỉ đổi màu.**
- Cảnh nằm trong `<template id="le-<dịp>" data-nen="màu nền">` ngay trên `#appSplash` (`le-bday-nu` / `le-bday-nam` cho tháng 4 / 7). Script ngay sau `#appSplash` đưa đúng một cảnh vào rồi xóa mọi template. Khung vẽ 390×844, cắt vừa màn hình (`slice`) nên **chữ và logo phải nằm trong khoảng y = 97–747**. Lời chào điền vào `[data-chao]` (thành `#seasonGreet`), số năm vào `[data-nam]`. Id bên trong cảnh có tiền tố `le-`. 9 cảnh khoảng 50 KB (11 KB khi tải).
- Chuyển động là CSS `.le .lac / .tuyet / .roi / .no / .bay / .lua / .den / .sang`; máy bật giảm chuyển động thì đứng yên. Ngày lễ màn hình chờ hiện tối thiểu 1.5 giây (ngày thường 0.9 giây).
- Logo thanh trên cùng (v55): nền và chữ MF đổi theo màu cảnh của dịp bằng biến `--l1..--l4` (nền trên, nền dưới, mũi tên, chữ M), kèm hình nhỏ `.hdr-logo .deco` với class `<mùa>-only` (và `nu` / `nam`). Hình nhỏ đặt ở góc trên bên trái, **đừng để che mũi tên**. Ngày thường logo giữ xanh MyFin; icon ngoài màn hình chính không đổi theo mùa.
- **Đổi thời gian**: sửa điều kiện trong `pick`. **Gỡ một dịp**: xóa dòng của dịp đó trong `pick`, `<template>` và phần `<mùa>-only` ở thanh trên cùng.
- Không cần làm gì hằng năm.

## 9. Màn hình chờ, icon, cập nhật

- Màn hình chờ trong app: `#appSplash` (logo MF, chữ "MyFin" trắng, lời chào mùa). **Ngày thường** có cảnh nền theo giờ trên điện thoại (v44, `.canh`, `window.__pickGio`): 5h–11h mặt trời mọc, 11h–18h trời xanh, 18h–5h trăng sao; vẽ bằng SVG/CSS khoảng 5 KB, không dùng ảnh. Đang có dịp lễ thì cảnh này không hiện; `manifest.json` dùng cùng màu nền để không bị chớp đen khi mở. Logo header: `.hdr-logo`.
- App tự cập nhật nhờ sw.js (xem mục 2). Dữ liệu và app chỉ nặng thêm vài KB cho phần trang trí.

## 10. Việc còn dang dở / gợi ý

Cập nhật lại danh sách này mỗi khi làm xong hoặc phát sinh việc mới. Thứ tự là thứ tự đề xuất.

1. **Kế hoạch đã thống nhất với chủ app (22/12/2026):**
   - Đã xong: v41 (ghi lại khoản cũ, nhắc sao lưu), v42–v47 (giao diện mới cả ba tab), v46 (câu lệnh AI crypto có Earn, GitHub Actions v7 / Node 24).
   - **Còn lại:** so sánh năm với năm; nén dữ liệu các năm cũ trên Cloud.
   - Đã bỏ: nâng cỡ chữ toàn app (người dùng trẻ, bố cục đang gọn).
2. **Tự nhắc cổ tức (đã thống nhất làm sau Đối chiếu):** script lấy giá lấy thêm lịch chia cổ tức của các mã đang giữ; tới ngày thì app hỏi "FPT trả … đ/cp, bạn giữ … cp vào ngày chốt, dự kiến nhận … Ghi vào app?". Phần tính đã có (`getQtyHeldOnDate`, ghi cổ tức như Nhập nhanh). Còn thiếu **nguồn dữ liệu cổ tức** ổn định (xem ghi chú ở đây khi đã chọn nguồn); mọi nguồn đọc từ trang ngoài đều dễ hỏng như giá vàng. Không đọc email / hộp thư người dùng.
3. **App Check:** nếu muốn, hướng dẫn chủ app bật Enforce đúng dòng **Cloud Firestore** (không phải Authentication), rồi thử đồng bộ hai máy ngay. Không gấp.
4. **Cần chủ app kiểm tra thực tế:**
   - Chia sẻ dữ liệu với một tài khoản thật (mới test trên bản giả lập).
   - Tài khoản thứ hai trên Firebase vẫn lưu kiểu cũ (`main_state` một document); khi người đó mở bản mới, app sẽ tự tách thu chi theo năm.
   - File Excel xuất ra: mở thử trên điện thoại (iPhone: lưu vào Tệp rồi mở bằng Excel / Numbers) và trên máy tính.
   - Trang Nhập nhanh v47 trên máy thật: hàng 6 nhóm có dễ bấm, chữ dưới biểu tượng có quá nhỏ không.
5. **Đã cân nhắc nhưng chủ app không chọn (12/2026), đừng tự làm:** bỏ bắt buộc ghi chú ở Nhập nhanh; rút gọn chữ gợi ý ô tìm kiếm Thu chi; nhắc nhập Thu chi hằng ngày; đổi font khác Inter; thêm nhóm chi tiêu thứ 7 (đã bàn "Mua sắm", "Giải trí", chủ app chốt giữ 6 nhóm); logo ngoài màn hình chính đổi theo mùa; bộ lọc theo mức số tiền ("Chi trên 1 triệu" / "Khoản lớn") — dùng "Lớn nhất" thay.
6. **Hướng dẫn sử dụng, có thể làm thêm (chưa hỏi / chưa chốt):** nút "?" ở từng tab mở thẳng tới mục tương ứng; link "Xem hướng dẫn" trên dải dữ liệu mẫu cho người mới.

## 11. Lỗi đã gặp (đừng lặp lại)

- Đổi tên icon rồi tải thừa file → clutter + cache icon cũ.
- Bán một phần khiến mọi lần mua (kể cả mua sau) bị co lại → đã sửa bằng `applySellCore` có kiểm tra ngày + `boughtQty`.
- Cộng thuế cổ tức vào giá vốn làm giá vốn bình quân sai → đã bỏ + migration.
- Tưởng app mất dữ liệu vì Thu chi chỉ hiện tháng hiện tại.
- Lãi/lỗ đã chốt từng tính theo lần mua cũ nhất trước nên lệch TCBS → đã đổi sang giá vốn bình quân + `costAdjust`.
- Nhập cổ tức theo tiền/cổ phiếu cho ngày cũ từng dùng số cổ phiếu hiện tại (thiếu phần đã bán sau đó) → đã sửa `getQtyHeldOnDate`.
- Tưởng giá lỗi do CORS/`data.prices` trong khi thật ra app **chưa có link nguồn giá** (nay đã gắn cứng).
- Lệnh `fetch` tới Apps Script mà thêm `headers` là bị chặn CORS.
- Mở app lúc mất mạng thấy dữ liệu mẫu (gọi `loadLocalVaultOrSample` trước khi các `const` được khai báo) → đã chuyển xuống cuối script + lưới an toàn chống đẩy dữ liệu mẫu lên Cloud.
- Hai thiết bị ghi đè lẫn nhau (lưu sau thắng, mất dữ liệu) → transaction kiểm tra `updatedAt`.
- `pushPromise = (async () => {...})()`: nếu thân hàm `return` trước `await` đầu tiên thì `finally` chạy **trước** phép gán, `pushPromise` kẹt mãi và không lưu được nữa → luôn `await Promise.resolve()` ở đầu.
- Tắt "Tự động" Tiền mặt mà Mua thêm / Thêm tài sản / Bán vẫn trừ, cộng tiền: các ô "Trừ tiền mua vào Tiền mặt", "Cộng tiền bán vào Tiền mặt" luôn được tích sẵn. Đã sửa: mặc định theo `store.autoSyncCash`. Khi thêm chỗ nào đụng Tiền mặt, luôn kiểm tra `autoSyncCash`.
- Không bao giờ nhập mật khẩu/thông tin đăng nhập của chủ app; chỉ làm việc trên phiên đã đăng nhập sẵn khi được yêu cầu, và hỏi lại trước khi xóa hàng loạt hoặc tải lên GitHub.
- **Mất dữ liệu khi bộ nhớ máy đầy (sửa ở v40):** `saveLocalVault` nuốt lỗi (`catch (_) {}`), bản trên máy đứng yên trong khi mốc đồng bộ vẫn tăng; lần mở sau app tưởng bản cũ đó là "thay đổi chưa đẩy" và đè lên Cloud. **Đừng bao giờ bỏ qua lỗi khi lưu dữ liệu tài chính**, và mốc đồng bộ phải gắn với đúng bản đã lưu (`_seq`).
- Bản sửa `AGENTS.md` chỉ nằm ở máy chủ app, repo vẫn giữ bản cũ (còn ghi v25) suốt nhiều bản phát hành → mỗi lần phát hành tải `AGENTS.md` cùng các file khác, và đọc bản trong repo (không phải bản được gửi kèm) khi bắt đầu.
- Class Tailwind mới (ví dụ `w-9`, `ml-1`) không có tác dụng vì CSS đã biên dịch sẵn → kiểm tra class có trong `<style id="tw-build">` trước khi dùng (mục 4).
- v37 đặt chip "+ Nhóm lọc" ở **cuối** dải chip cuộn ngang → có nhiều chip thì nút bị khuất, chủ app tưởng không thêm được nhóm lọc. v38 bỏ hẳn dải chip, chuyển mục đích thành tab "Theo mục đích" có nút "＋ Tạo nhóm lọc" luôn hiện. **Nút hành động không bao giờ đặt ở cuối một dải cuộn ngang.**
- Khoản thu hiện hai lần ở Thu chi (khung "Các khoản thu trong kỳ" và danh sách theo ngày), và chạm nhóm chi khi đang lọc "Thu" ra "0 giao dịch" không rõ vì sao → đã sửa ở v37 (mục 5b).
- Thẻ tổng v42 nền xanh đậm cộng chữ xanh lá, hồng và nhiều ô nền → chủ app thấy đau đầu, phải làm lại ở v45–v46. Trang Nhập nhanh cũ có 4 chỗ cùng tô đậm nên không rõ nút chính → v47 chỉ tô nút Lưu. **Mỗi màn hình một nút tô đậm, mỗi thẻ ít màu.**
- Đối chiếu danh mục bản nháp đầu hiểu cổ tức bằng cổ phiếu (số lượng tăng, giá vốn TB giảm) là một lần mua theo giá thị trường → đã thêm nhận diện CP thưởng giá 0 + nút đổi Mua / CP thưởng.

## 12. Kiểm thử tự động

- Nằm trong `tests/myfin.spec.js` (Playwright Test, Chromium giả lập iPhone, múi giờ Việt Nam). Mạng ngoài bị chặn trong lúc test; giá Apps Script được giả lập, nên test không phụ thuộc Internet hay dữ liệu thật.
- Hiện có **146 bài** (v55), chạy khoảng 1 phút với `npx playwright test --workers=2`. Số bài phải không giảm sau mỗi lần sửa (trừ khi cố ý bỏ tính năng).
- Chạy trên máy: `cd tests && npm ci && npx playwright install chromium && npx playwright test` (cần Node 18+ và Python 3; tự mở server ở cổng 8765).
- GitHub tự chạy mỗi lần push lên `main` (`.github/workflows/test.yml`). Xem kết quả ở tab **Actions** của repo; nếu đỏ, tải "playwright-report" để xem chi tiết. Từ v46 dùng `checkout` / `setup-node` / `upload-artifact` **v7**, Node **24**.
- Đang kiểm tra: app mở không lỗi JS; giá vốn gồm phí mua, thuế cổ tức không vào giá vốn; bán theo giá vốn bình quân (giá vốn TB phần còn giữ không đổi, số lượng tròn, không đụng lần mua sau ngày bán, `costAdjust`, bán nhiều lần, chặn bán quá số giữ), tính lại dữ liệu cũ đúng một lần; thuế cổ phiếu thưởng khi bán (bán qua màn Bán, giá dưới mệnh giá, không tính hai lần, chuyển dữ liệu cũ); số cổ phiếu giữ vào một ngày; tự lấy giá khi mở app (quy tắc thời gian, không ghi database, giữ giá khi dữ liệu đám mây về, giá tay được ưu tiên); nhập crypto từ Binance (.zip / .csv, 2 kiểu cột, phí BTC/USDT/BNB, P2P mua coin bằng VND + tỷ giá USDT, gộp theo ngày, bỏ qua giao dịch đã nhập, chỉ có P2P, thiếu tỷ giá); số lượng crypto 8 số lẻ; phí Taker P2P trừ vào số coin; nhóm lọc mẫu không lọt vào dữ liệu thật + nút ✎; hoàn tác lần bán (trả lại đúng như trước khi bán, chỉ lần gần nhất, bán theo lần mua, lần bán cũ không có chi tiết, chỉ giữ `undo` ở lần gần nhất khi lưu); tự sao lưu (trước khi tính lại dữ liệu, không trùng, tối đa 3 bản, trước Thay toàn bộ nhóm / xóa toàn bộ, hiện trong Cài đặt); cổ tức chia đúng giữa phần còn giữ và phần đã bán, lãi/lỗ và lãi kép gồm cổ tức, giá trị không cộng cổ tức; Nhập nhanh (4 loại dòng, giá < 1000 ×1000, lỗi bán quá, phí mua %, không còn ghi chú "Nhập nhanh"); lấy giá (link mặc định, GET không header, ô nhập tay ghi đè); đồng bộ Cloud nhiều thiết bị với Firebase giả lập (`FAKE_FB`, `openAppWithCloud`, nhiều document + Rules chỉ cho `main_state`): tải dữ liệu kiểu cũ rồi tách Thu chi theo năm (chỉ ghi document thay đổi), hai thiết bị sửa hai phần khác nhau, tự quay về 1 document khi Rules chặn, không ghi đè bản mới hơn của thiết bị khác, đóng app lúc mất mạng (Cloud chưa đổi / đã đổi), không để dữ liệu mẫu đè dữ liệu thật, đăng xuất xóa dữ liệu trên máy và chặn khi chưa lưu xong; mở app lúc mất mạng nạp đúng dữ liệu trên máy; "Quy ra lãi kép" ẩn/hiện đúng; 12 ngày trang trí theo mùa + tên năm Can Chi; giao diện (chưa đủ 1 năm không quy ra %/năm, ẩn nhóm 0 đ, icon bánh răng, dải cuộn chỉ mờ khi còn mục); crypto Earn/Thưởng giá vốn 0; tiền mặt âm có hướng dẫn; khoản định kỳ (đúng ngày, không trùng, xóa không thêm lại, ngày 31 tháng ngắn, mốc tiền mặt); ngân sách nhóm; chia sẻ dữ liệu (tạo/thu hồi, chỉ xem không ghi được và không đè dữ liệu trên máy, được sửa thì lưu lên dữ liệu chủ, chưa xác minh email không thấy lời mời, bị thu hồi khi đang xem thì tự quay về); nhập nhanh tiết kiệm theo sổ (định dạng, gộp theo nơi gửi, báo lỗi số tiền), bất động sản nhập gọn, dọn dấu vết nhóm Sinh lời thử nghiệm; v35: dải dữ liệu mẫu (hiện / ẩn, "Bắt đầu với dữ liệu của tôi" không đẩy bản trống lên Cloud, mở lại vẫn trống), Hoàn tác khi xóa (trả lại đúng kể cả Tiền mặt, từ chối khi đã có thay đổi mới hơn), chọn kỳ Thu chi gọn (nhãn, đi theo tháng / quý), ẩn số tiền (không vào dữ liệu đồng bộ, giữ sau khi mở lại), thẻ tài sản thu gọn / mở, xuất Excel (đúng khoản, đúng tổng, CRC hợp lệ, kỳ trống thì báo); v36: đối chiếu danh mục (lần mua / bán thiếu, cổ tức cổ phiếu → CP thưởng giá 0, giá vốn TB khớp, mã mới, bán hết khi chọn "toàn bộ", crypto số lẻ, giá < 1000 ×1000, phí bán, không đụng Tiền mặt, Hoàn tác, đã khớp hết, ngày ghi quá sớm / thiếu giá thì không cho ghi), lời nhắc đối chiếu (30 ngày, Để sau 7 ngày chỉ trên máy, không nhắc với dữ liệu mẫu / chỉ có vàng, tiết kiệm); v37: lọc Thu chi (khoản thu không lặp ở "Tất cả" / "Thu", chọn nhóm khi đang "Thu" tự sang "Chi", nhóm thu trùng id không lọt, dòng "Đang lọc" ✕ từng bộ lọc, xếp Lớn nhất, nút phạm vi cạnh ô tìm); v38: thẻ Chi tiêu theo nhóm / mục đích (đổi tab, nhóm ★ đứng đầu, 5 dòng + Xem thêm, nút Tạo nhóm lọc, chạm dòng để lọc và tự sang "Chi", ✎ không bật lọc, "Lưu thành nhóm lọc" mở form ở tab Mục đích, cuộn xuống Đang lọc); v39: hướng dẫn sử dụng (mở từ Cài đặt, không tải lại app, đủ 8 mục, đủ ảnh, không link hỏng, theo màu app, nút Đóng và nút Quay lại, ô tìm kiếm, mở riêng bằng link không cần mạng ngoài); v40: localStorage đầy thì chuyển sang IndexedDB, 36,500 khoản lưu và mở lại đủ, bản trên máy cũ không đè Cloud, sửa lúc mất mạng vẫn đẩy lên, chỉ tải phần thay đổi (và các trường hợp phải tải lại toàn bộ), bỏ qua bản tạm trống của Firebase, chuyển bản tự sao lưu kiểu cũ, đăng xuất xóa sạch IndexedDB, service worker khi mạng nhanh / treo / mất; v41: ghi lại khoản cũ (Tiền mặt, Hoàn tác, ngân sách, ẩn với nhóm Đầu tư), nhắc sao lưu (đủ 6 tháng, đủ dữ liệu, Để sau, xuất file thì hết nhắc); v42: nút Khác, biểu đồ tròn và "Gồm tiền mặt", khung Gần đây và ↻, màn 320px không tràn, Tết dương lịch và 19/11, 100 năm ngày lễ; v43: bộ màu dịu; v44: cảnh nền theo giờ; v46: câu lệnh AI crypto (có Earn, dòng ví dụ nhập đúng), dòng phụ và nút của thẻ tổng Thu chi; v47: trang Nhập nhanh (số dài không bị cắt, máy thấp không che ô ghi chú, chọn nhóm, lưu); v48: icon trong manifest có số phiên bản và mở được; v49: lời nhắc đăng nhập; v50: dải Ghi nhanh; v52: lệnh trùng ở Nhập nhanh nhiều mã; v53: Cloud từ chối kết nối; v54: cảnh màn hình chờ từng dịp lễ; v55: màu logo thanh trên cùng theo dịp.
- Khi **cố ý** đổi cách tính: sửa đáp án trong test cùng lúc và ghi lý do ở mục 5. Khi sửa lỗi mới: thêm một test tái hiện lỗi đó.
- Đã kiểm chứng bộ test bắt được lỗi: cố tình bỏ phí mua khỏi giá vốn và bỏ cổ tức khỏi lãi/lỗ thì 2 test báo đỏ đúng chỗ.
- Thêm test cho hàm mới: hàm trong `<script>` chính là toàn cục, gọi được trong `page.evaluate`. Hàm `LUNAR()` nằm trong closure của `<head>` nên kiểm tra gián tiếp bằng `page.clock.setFixedTime` + class trên `<html>`.
