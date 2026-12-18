import "../scripts/alias.mjs";

// Cố định "hôm nay" của bộ kiểm thử (10:00 ngày 18/12/2026, giờ Việt Nam). Dữ liệu mẫu tính theo ngày hiện tại,
// nên nếu không cố định thì kết quả thay đổi theo ngày chạy. Đồng hồ vẫn chạy tiếp bình thường.
const RealDate = Date;
const offset = RealDate.parse("2026-12-18T10:00:00+07:00") - RealDate.now();
globalThis.Date = class extends RealDate {
  constructor(...args) {
    if (args.length) super(...args);
    else super(RealDate.now() + offset);
  }
  static now() {
    return RealDate.now() + offset;
  }
};
