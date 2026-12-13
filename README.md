# Kansan PWA (v2.6.3)

> **Not all those who travel do math.**

PWA cho người đi du lịch/công tác nước ngoài: xem nhanh giá hàng hóa quy ra VND và biết trước khoản phải trả cho thẻ do VPBank, TPBank hoặc Shinhan phát hành (chưa gồm phí giao dịch), theo nhận diện **eleventh8**.

## Ba chế độ (đổi cách đọc hóa đơn Offline / AI online ở Recap hoặc Cài đặt)
1. **Bảng quy đổi**: quy đổi hai chiều và bảng mốc `1 → 100K`.
2. **Konbini** (motto: *one tool to estimate them all*): 9 điểm đến (US, JP, DE, IT, ES, FR, GB, KR, TH), thanh trượt số lượng, tổng tiền, chọn tiền tệ đích, bán ra/mua vào, dự trù tiền mặt.
3. **Recap**: cộng dồn chi tiêu (nhập tay hoặc đọc số từ hóa đơn), hiện dư nợ thẻ ước tính theo tỷ giá hiện tại và theo tỷ giá lúc nhập, xuất CSV, copy tổng kết.

## Hướng dẫn mở đủ chức năng
Mở `guide.html` (cũng có nút trong Cài đặt): kiểm tra nguồn, dựng CORS proxy, thêm ngân hàng, tìm API, bật Gemini, đối chiếu dư nợ thẻ.

## Nguồn dữ liệu
Nhãn cạnh tỷ giá luôn cho biết đang dùng: trực tiếp từ ngân hàng / tỷ giá tham chiếu / ngoại tuyến ước tính. Lấy số trực tiếp từ ngân hàng cần CORS proxy của bạn (`proxy/worker.js`).

## Quyền riêng tư
Không có máy chủ của Kansan, dữ liệu chuyến đi lưu trong trình duyệt. Đọc hóa đơn mặc định chạy trên máy; chỉ khi bạn tự nhập Gemini API Key thì ảnh mới được gửi tới Google.

## Cách chạy & triển khai
1. Giải nén gói `kansan-pwa.zip`.
2. Phục vụ thư mục qua bất kỳ máy chủ tĩnh HTTPS hoặc localhost nào, ví dụ:
   ```bash
   npx serve kansan-pwa
   # hoặc Python:
   python3 -m http.server 8080 --directory kansan-pwa
   ```
3. Mở trên trình duyệt (Chrome, Edge, Safari) và chọn **Cài đặt App / Add to Home Screen** để sử dụng như ứng dụng độc lập.
