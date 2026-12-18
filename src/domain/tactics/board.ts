/** Cách bày ô nhân sự trên bàn đấu. Mọi quy tắc xếp người nằm ở máy chủ (checkHard). */

/** Trên mức này ô phải nhỏ lại để không tràn khu vực. */
export const MAX_ZONE_SEATS = 10;

/** Chia n ô thành các hàng tổ ong; hàng lẻ lệch nửa ô. */
export function honeycomb(n: number): number[] {
  const perRow = n > MAX_ZONE_SEATS ? Math.max(5, Math.ceil(n / 4)) : [0, 1, 2, 3, 2, 3, 3, 4, 3, 4, 4][n];
  const even = n === 4 || n === 6 || n === 10;
  const rows: number[] = [];
  for (let left = n; left > 0; ) {
    const size = Math.min(left, rows.length % 2 && !even ? perRow - 1 : perRow);
    rows.push(size);
    left -= size;
  }
  return rows;
}
