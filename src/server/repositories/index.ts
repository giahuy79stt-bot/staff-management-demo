import "server-only";
import { memoryRepository } from "./memory";
import { postgresRepository } from "./postgres";
import type { Repository } from "./types";

/**
 * Điểm chọn nguồn dữ liệu duy nhất.
 * Có DATABASE_URL: lưu vào PostgreSQL. Không có: dữ liệu mẫu trong bộ nhớ, tắt ứng dụng là mất.
 */
export const repo: Repository = process.env.DATABASE_URL ? postgresRepository : memoryRepository;
