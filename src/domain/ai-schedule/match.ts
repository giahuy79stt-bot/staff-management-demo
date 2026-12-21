/**
 * ĐỐI CHIẾU tên, cửa hàng, vị trí AI đọc được với dữ liệu có sẵn.
 * Nguyên tắc: chỉ tự ghép khi còn ĐÚNG MỘT người phù hợp. Nhiều người trùng hoặc không ai khớp thì để quản lý chọn.
 * Không bao giờ tạo nhân viên mới.
 */
import type { Employee, Position, Store } from "@/domain/types";
import { canWorkAt } from "@/domain/scheduling/constraints";
import type { MatchStatus } from "./types";
import { editDistance, plain, typoAllowance } from "./normalize";

export interface NameMatch {
  status: MatchStatus;
  employeeId?: string;
  /** Người có thể đúng, người làm được ở cửa hàng đứng trước. */
  candidateIds: string[];
}

type Person = Pick<Employee, "id" | "code" | "fullName" | "status" | "primaryStoreId" | "crossStoreIds" | "removal">;

/** Người còn làm việc, chưa bị xóa khỏi danh sách. */
export const isMatchable = (e: Person) => !e.removal && e.status !== "RESIGNED";

/** "T. Linh", "NT Linh", "Linh N." → khớp từng chữ cái đầu theo đúng thứ tự, chữ cuối phải là tên gọi. */
function initialsMatch(read: string[], full: string[]) {
  if (read.length < 2) return false;
  const given = full[full.length - 1];
  const last = read[read.length - 1];
  const tokens = read.slice(0, -1).flatMap((t) => (t.length <= 3 && !full.includes(t) ? t.split("") : [t]));
  const givenFirst = last === given;
  // Dạng "Linh N": tên gọi đứng trước, chữ cái họ đứng sau.
  if (!givenFirst && read[0] === given) {
    const rest = read.slice(1).flatMap((t) => (t.length <= 3 ? t.split("") : [t]));
    return rest.every((t) => full.slice(0, -1).some((f) => f === t || f[0] === t));
  }
  if (!givenFirst) return false;
  let i = 0;
  for (const t of tokens) {
    while (i < full.length - 1 && !(full[i] === t || (t.length === 1 && full[i][0] === t))) i++;
    if (i >= full.length - 1) return false;
    i++;
  }
  return true;
}

/** Mức khớp của một người, càng nhỏ càng chắc. null = không khớp. */
function score(read: string, e: Person): { status: MatchStatus; rank: number } | null {
  const name = plain(e.fullName);
  const full = name.split(" ");
  const given = full[full.length - 1];
  const lastTwo = full.slice(-2).join(" ");
  const tokens = read.split(" ");
  if (read === plain(e.code)) return { status: "code", rank: 0 };
  if (read === name) return { status: "exact", rank: 1 };
  if (read === given || read === lastTwo) return { status: "short", rank: 2 };
  if (initialsMatch(tokens, full)) return { status: "initials", rank: 3 };
  const allowance = typoAllowance(read);
  if (allowance && (editDistance(read, name) <= allowance || editDistance(read, given) <= Math.min(allowance, typoAllowance(given)) || (full.length > 1 && editDistance(read, lastTwo) <= allowance))) {
    return { status: "fuzzy", rank: 4 };
  }
  return null;
}

/**
 * Tìm nhân viên theo tên AI đọc được.
 * `storeId` (nếu đã biết cửa hàng) dùng để loại người không được làm ở đó khi có nhiều người trùng tên.
 */
export function matchEmployee(nameText: string, employees: Person[], storeId?: string): NameMatch {
  const read = plain(nameText);
  if (!read) return { status: "none", candidateIds: [] };
  const hits = employees.filter(isMatchable).flatMap((e) => {
    const s = score(read, e);
    return s ? [{ e, ...s }] : [];
  });
  if (!hits.length) return { status: "none", candidateIds: [] };
  const best = Math.min(...hits.map((h) => h.rank));
  let top = hits.filter((h) => h.rank === best);
  if (top.length > 1 && storeId) {
    const here = top.filter((h) => canWorkAt(h.e, storeId));
    if (here.length) top = here;
  }
  const order = (h: (typeof hits)[number]) => h.rank * 2 + (storeId && canWorkAt(h.e, storeId) ? 0 : 1);
  const candidateIds = [...hits].sort((a, b) => order(a) - order(b)).map((h) => h.e.id).slice(0, 10);
  if (top.length !== 1) return { status: "ambiguous", candidateIds };
  return { status: top[0].status, employeeId: top[0].e.id, candidateIds };
}

/** Cửa hàng: khớp tên, mã hoặc một phần tên rõ ràng ("Chicken" → Chicken Talk). Không chắc thì không chọn. */
export function matchStore(texts: (string | null | undefined)[], stores: Pick<Store, "id" | "code" | "name" | "active">[]): string | undefined {
  for (const raw of texts) {
    const t = plain(raw ?? "");
    if (!t) continue;
    const exact = stores.filter((s) => plain(s.name) === t || plain(s.code) === t);
    if (exact.length === 1) return exact[0].id;
    const said = t.split(" ");
    const partial = stores.filter((s) => {
      const name = plain(s.name);
      if (t.length >= 3 && name.includes(t)) return true;
      return name.split(" ").some((w) => w !== "talk" && w.length >= 3 && said.includes(w));
    });
    if (partial.length === 1) return partial[0].id;
  }
  return undefined;
}

/** Chữ viết tắt của vị trí: "Phục vụ" → "pv", "Thu ngân" → "tn". */
const abbreviation = (name: string) => plain(name).split(" ").map((w) => w[0]).join("");

/**
 * Vị trí (kỹ năng ghi trên ảnh) trong các vị trí của cửa hàng.
 * Ảnh không ghi kỹ năng mà nhân viên chỉ phụ trách đúng một vị trí ở cửa hàng đó thì dùng vị trí ấy (lấy từ hồ sơ, không đoán từ ảnh).
 */
export function matchPosition(skillText: string, positions: Pick<Position, "id" | "name">[], storePositionIds: string[], employee?: Pick<Employee, "positionIds">): { positionId?: string; fromProfile: boolean } {
  const here = positions.filter((p) => storePositionIds.includes(p.id));
  const t = plain(skillText);
  if (t) {
    const found = [
      here.filter((p) => plain(p.name) === t),
      here.filter((p) => abbreviation(p.name) === t.replace(/ /g, "")),
      here.filter((p) => plain(p.name).startsWith(t) || t.startsWith(plain(p.name))),
      // "Photobooth" → "Nhân viên photobooth", "Gaming" → "Nhân viên gaming center"
      here.filter((p) => t.length >= 3 && ` ${plain(p.name)} `.includes(` ${t} `)),
    ].find((list) => list.length === 1);
    return { positionId: found?.[0].id, fromProfile: false };
  }
  const own = here.filter((p) => employee?.positionIds.includes(p.id));
  return own.length === 1 ? { positionId: own[0].id, fromProfile: true } : { fromProfile: false };
}
