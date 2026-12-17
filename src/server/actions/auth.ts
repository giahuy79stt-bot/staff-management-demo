"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { repo } from "@/server/repositories";
import { SESSION_COOKIE } from "@/server/auth/session";

export async function signInDemo(formData: FormData) {
  const id = String(formData.get("userId") ?? "");
  const user = await repo.users.get(id);
  if (!user || !user.active) redirect("/dang-nhap?loi=1");
  (await cookies()).set(SESSION_COOKIE, user.id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 8 });
  redirect("/");
}

export async function signOut() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/dang-nhap");
}
