# STAFF MANAGEMENT SYSTEM

Hệ thống quản lý nhân sự tập trung cho **Chicken Talk · Lean Talk · Net Talk**.

- Hướng dẫn chạy trên Windows: [`docs/HUONG-DAN-CHAY.md`](docs/HUONG-DAN-CHAY.md)
- Hướng dẫn xếp ca: [`docs/HUONG-DAN-XEP-CA.md`](docs/HUONG-DAN-XEP-CA.md)
- Lịch từ ảnh (AI) và cài lên iPhone: [`docs/HUONG-DAN-LICH-TU-ANH.md`](docs/HUONG-DAN-LICH-TU-ANH.md)
- Kiến trúc và cấu trúc thư mục: [`docs/KIEN-TRUC.md`](docs/KIEN-TRUC.md)
- Quy tắc làm việc của dự án: [`CLAUDE.md`](CLAUDE.md)

Đã có: nhân viên, Skill Matrix, Employee Card, xếp ca, Staff Tactics, chấm công QR, tính lương, tài khoản và bản đơn giản cho điện thoại. Mọi tên và số liệu có sẵn là **dữ liệu mẫu**.

Có `DATABASE_URL` thì lưu vào PostgreSQL; không có thì chạy bằng dữ liệu mẫu trong bộ nhớ (bản xem thử trên web).

Lệnh thường dùng (chạy trong PowerShell, tại thư mục dự án):

| Lệnh | Tác dụng |
| --- | --- |
| `npm install` | Cài thư viện (chỉ cần lần đầu, hoặc khi có thư viện mới) |
| `npm run dev` | Chạy ứng dụng để dùng thử tại http://localhost:3000 |
| `npm run check` | Kiểm tra lỗi kiểu dữ liệu, lỗi code, chạy kiểm thử tự động và build thử |
| `npm test` | Chỉ chạy kiểm thử tự động |
| `npm run test:db` | Chạy kiểm thử trên PostgreSQL |
| `npm run db:migrate` | Tạo hoặc cập nhật bảng trong database |
