/** CẢNH BÁO CHÊNH LỆCH GIỜ LÀM – chỉ để Quản lý xem xét, không chặn và không loại ai. */
import { hoursText } from "./time";

/** Chênh dưới mức này thì bỏ qua: chưa tới một ca, thường chỉ do lịch lẻ. */
const MIN_GAP_HOURS = 8;

export interface HoursGap {
  id: string;
  message: string;
}

/**
 * Ai có số giờ trong tuần cao hơn đáng kể so với đồng nghiệp cùng cửa hàng?
 * So với MỨC GIỮA (trung vị) của những người khác đang có ca, để một người rất ít hoặc rất nhiều giờ không làm lệch phép so.
 * Bỏ qua người chưa vượt số giờ chính họ mong muốn. Cần ít nhất hai đồng nghiệp để so.
 */
export function hoursGaps(people: { id: string; hours: number; target?: number }[], percent: number): HoursGap[] {
  const working = people.filter((p) => p.hours > 0);
  // Nhiều giờ nhất đứng đầu.
  return working.sort((a, b) => b.hours - a.hours || a.id.localeCompare(b.id)).flatMap((p) => {
    const others = working.filter((x) => x.id !== p.id).map((x) => x.hours).sort((a, b) => a - b);
    if (others.length < 2 || p.hours <= (p.target ?? 0)) return [];
    const mid = others.length / 2;
    const typical = (others[Math.ceil(mid) - 1] + others[Math.floor(mid)]) / 2;
    if (p.hours - typical < MIN_GAP_HOURS || p.hours < typical * (1 + percent / 100)) return [];
    return [{ id: p.id, message: `${hoursText(p.hours)} trong tuần, cao hơn đáng kể so với mức giữa ${hoursText(typical)} của đồng nghiệp cùng cửa hàng` }];
  });
}
