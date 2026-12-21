/**
 * ĐỌC ẢNH LỊCH BẰNG AI (Claude, có khả năng phân tích hình ảnh). Chỉ chạy trên máy chủ.
 * Khóa API đọc từ biến môi trường ANTHROPIC_API_KEY, không bao giờ gửi xuống trình duyệt.
 * AI chỉ CHÉP LẠI chữ trên ảnh thành JSON; việc ghép tên với nhân viên do hệ thống làm (domain/ai-schedule/match.ts).
 */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { aiReadingSchema, type AiReading } from "@/domain/ai-schedule/types";

export interface ReaderInput {
  images: { mimeType: string; base64: string }[];
  /** Hôm nay theo giờ Việt Nam, để AI biết năm khi ảnh chỉ ghi ngày/tháng. */
  today: string;
  stores: { name: string; code: string }[];
  positions: string[];
}

export interface ScheduleReader {
  read(input: ReaderInput): Promise<{ reading: AiReading; model: string }>;
}

/** Lỗi khi đọc ảnh – thông báo tiếng Việt hiển thị thẳng cho người dùng. */
export class ReaderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReaderError";
  }
}

export const MODEL = process.env.AI_SCHEDULE_MODEL || "claude-opus-5-5";

/** Lời dặn cố định (đặt trước để tận dụng bộ nhớ đệm của API). */
const SYSTEM = `Bạn là trợ lý chép lại lịch làm việc của nhân viên từ ảnh chụp (ứng dụng Notes trên iPhone, ảnh chụp màn hình, giấy viết tay, bảng lịch).

Nhiệm vụ: CHÉP LẠI đúng những gì có trên ảnh thành JSON theo lược đồ đã cho. Không suy đoán.

Quy tắc bắt buộc:
1. Mỗi nhóm (groups) là một NGÀY tại một CỬA HÀNG. Một ảnh có thể có nhiều ngày và nhiều cửa hàng; tách đúng theo tiêu đề hoặc cách chia mục trên ảnh. Nếu nhiều ảnh cùng một ngày và cửa hàng thì vẫn tạo nhóm riêng cho từng ảnh.
2. employee_name: chép đúng tên như trên ảnh (giữ dấu, viết tắt, chính tả). Không sửa, không ghép với ai, không bịa tên.
3. skill: kỹ năng/vị trí đúng như ảnh ghi ("Bếp", "PV", "Thu ngân"...). Ảnh không ghi thì null.
4. shifts: mỗi khung giờ là một phần tử. Một người có thể có 2, 3 khung giờ trong ngày (ví dụ "10-13, 16-21" là hai khung). Không gộp các khung giờ lại. Không tính giờ nghỉ giữa các khung.
5. start_at / end_at theo dạng 24 giờ "HH:mm". Chỉ đổi sang 24 giờ khi ảnh cho biết rõ sáng/chiều/tối hoặc khi giờ kết thúc nhỏ hơn giờ bắt đầu trong cùng một ca làm ban ngày (ví dụ "10-2" ở quán ăn: ghi end_at "14:00" và đặt needs_review = true, nêu lý do). Không đọc được hoặc ảnh không ghi thì để null (ví dụ chỉ ghi "từ 10h" thì end_at = null). raw_text luôn chép nguyên văn.
6. work_date dạng "YYYY-MM-DD" chỉ khi đọc được ngày và tháng. Ảnh không ghi năm thì chọn năm sao cho ngày đó gần ngày tham chiếu nhất. Chỉ có thứ (ví dụ "Thứ 4") mà không có ngày/tháng thì work_date = null và chép chữ vào date_text.
7. store_name chỉ được là một trong các tên cửa hàng được liệt kê, và chỉ khi ảnh ghi rõ (tên, mã hoặc cách gọi tắt rõ ràng). Không chắc thì null. store_text chép đúng chữ trên ảnh.
8. confidence từ 0 đến 1 cho cả dòng. Chữ mờ, viết tay khó đọc, giờ mơ hồ, có thể lẫn số (1/7, 0/6, 3/8) thì hạ confidence và đặt needs_review = true, ghi lý do tiếng Việt vào review_reasons.
9. location mô tả chỗ trên ảnh để người duyệt tìm lại, ví dụ "dòng 4, mục Chicken Talk".
10. Chữ có trên ảnh mà không đọc được hoặc không hiểu thì đưa vào unreadable, kèm số ảnh và vị trí. Không bỏ qua im lặng.
11. image_quality: đánh giá từng ảnh (good, fair, poor) và ghi chú ngắn tiếng Việt nếu mờ, nghiêng, thiếu sáng, bị cắt.
12. Bỏ qua chữ không phải lịch làm việc (giờ trên thanh trạng thái điện thoại, tiêu đề ứng dụng...).`;

let client: Anthropic | undefined;
const api = () => (client ??= new Anthropic({ timeout: 240_000, maxRetries: 2 }));

/** Có khóa API trên máy chủ chưa. */
export const aiConfigured = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

export const claudeReader: ScheduleReader = {
  async read(input) {
    if (!aiConfigured()) throw new ReaderError("Chưa cấu hình AI trên máy chủ. Hãy đặt ANTHROPIC_API_KEY trong file .env (xem hướng dẫn Lịch từ ảnh).");
    const content: Anthropic.Beta.BetaContentBlockParam[] = input.images.flatMap((img, i): Anthropic.Beta.BetaContentBlockParam[] => [
      { type: "text", text: `Ảnh ${i + 1}:` },
      { type: "image", source: { type: "base64", media_type: img.mimeType as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: img.base64 } },
    ]);
    content.push({
      type: "text",
      text: [
        `Ngày tham chiếu (hôm nay): ${input.today}.`,
        `Các cửa hàng: ${input.stores.map((s) => `${s.name} (mã ${s.code})`).join("; ")}.`,
        `Các vị trí đang có trong hệ thống (chỉ để tham khảo cách gọi, vẫn chép đúng chữ trên ảnh): ${input.positions.join(", ")}.`,
        `Hãy chép lại lịch trong ${input.images.length} ảnh trên.`,
      ].join("\n"),
    });
    try {
      const response = await api().beta.messages.parse({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "high", format: betaZodOutputFormat(aiReadingSchema) },
        system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content }],
      });
      if (response.stop_reason === "refusal") throw new ReaderError("AI từ chối đọc ảnh này. Hãy thử ảnh khác hoặc nhập tay.");
      if (response.stop_reason === "max_tokens") throw new ReaderError("Ảnh có quá nhiều nội dung để đọc một lần. Hãy tải ít ảnh hơn mỗi lần.");
      if (!response.parsed_output) throw new ReaderError("AI trả về kết quả không đúng định dạng. Hãy thử lại.");
      return { reading: response.parsed_output, model: response.model };
    } catch (e) {
      if (e instanceof ReaderError) throw e;
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new ReaderError("Khóa AI không hợp lệ hoặc đã hết hạn. Hãy kiểm tra ANTHROPIC_API_KEY.");
      if (e instanceof Anthropic.RateLimitError) throw new ReaderError("AI đang quá tải. Hãy thử lại sau ít phút.");
      if (e instanceof Anthropic.BadRequestError) {
        console.error("AI từ chối yêu cầu", e.message);
        throw new ReaderError(/credit balance/i.test(e.message) ? "Tài khoản AI đã hết tín dụng. Hãy nạp thêm trong Claude Console." : "AI không nhận được ảnh này. Hãy chụp lại rõ hơn hoặc dùng ảnh JPG/PNG.");
      }
      if (e instanceof Anthropic.APIConnectionError) throw new ReaderError("Không kết nối được tới AI. Hãy kiểm tra mạng của máy chủ rồi thử lại.");
      if (e instanceof Anthropic.APIError) {
        console.error("Lỗi AI", e.status, e.message);
        throw new ReaderError("AI đang gặp sự cố. Hãy thử lại sau.");
      }
      throw e;
    }
  },
};

/* Bộ đọc đang dùng. Kiểm thử thay bằng bộ đọc giả để không gọi AI thật. */
let current: ScheduleReader = claudeReader;
export const scheduleReader = () => current;
export function setScheduleReader(reader: ScheduleReader) {
  current = reader;
}
