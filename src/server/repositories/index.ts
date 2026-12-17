import "server-only";
import { memoryRepository } from "./memory";
import type { Repository } from "./types";

/**
 * Điểm chọn nguồn dữ liệu duy nhất.
 * Giai đoạn 1: dữ liệu mẫu trong bộ nhớ.
 * Khi được duyệt kết nối PostgreSQL: thay bằng prismaRepository tại đây.
 */
export const repo: Repository = memoryRepository;
