# STAFF MANAGEMENT SYSTEM

Hệ thống quản lý nhân sự tập trung cho **Chicken Talk · Lean Talk · Net Talk**.

- Hướng dẫn chạy trên Windows: [`docs/HUONG-DAN-CHAY.md`](docs/HUONG-DAN-CHAY.md)
- Kiến trúc và cấu trúc thư mục: [`docs/KIEN-TRUC.md`](docs/KIEN-TRUC.md)
- Quy tắc làm việc của dự án: [`CLAUDE.md`](CLAUDE.md)

Giai đoạn 1 chạy hoàn toàn trên máy, bằng **dữ liệu mẫu** (tên và số liệu giả). Chưa kết nối database, chưa đưa lên Internet.

Lệnh thường dùng (chạy trong PowerShell, tại thư mục dự án):

| Lệnh | Tác dụng |
| --- | --- |
| `npm install` | Cài thư viện (chỉ cần lần đầu, hoặc khi có thư viện mới) |
| `npm run dev` | Chạy ứng dụng để dùng thử tại http://localhost:3000 |
| `npm run check` | Kiểm tra lỗi kiểu dữ liệu, lỗi code và build thử |
