"use client";
import { useEffect, useState } from "react";
import { candidatesAction } from "@/server/actions/scheduling";
import { NETWORK_ERROR } from "./ui";

export type Candidates = NonNullable<Awaited<ReturnType<typeof candidatesAction>>["data"]>;
export type Candidate = Candidates["eligible"][number];

/** Ứng viên mới nhất từ máy chủ cho một vị trí. Đổi `stamp` để lấy lại; component dùng nó nên có key theo cả hai. */
export function useCandidates(shiftId: string, stamp: string | number = "") {
  const [data, setData] = useState<Candidates | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    candidatesAction({ id: shiftId })
      .then((r) => {
        if (!alive) return;
        if (r.ok && r.data) setData(r.data);
        else setError(r.message);
      })
      .catch(() => alive && setError(NETWORK_ERROR));
    return () => {
      alive = false;
    };
  }, [shiftId, stamp]);
  return { data, error };
}
