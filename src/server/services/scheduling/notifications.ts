/** Thông báo trong ứng dụng. Lời nhắc được tính lại mỗi lần tải, nên không cần máy chủ hẹn giờ. */
import "server-only";
import { repo } from "@/server/repositories";
import { PermissionError } from "@/domain/permissions";
import type { UserAccount } from "@/domain/types";
import { dueReminders, reminderWindow, type Clock } from "@/domain/scheduling/reminders";
import { vnNow } from "@/domain/scheduling/time";
import { isEditable } from "@/domain/scheduling/workflow";
import { inScope, isWorking } from "./core";

const s = repo.scheduling;
const running = new Map<string, Promise<void>>();

/** Đồng bộ lời nhắc của một người: thêm lời nhắc mới, tự đóng lời nhắc đã làm xong. */
export async function syncReminders(user: UserAccount, now: Clock = vnNow()) {
  // Trang và chuông thông báo có thể gọi cùng lúc → xếp hàng để không tạo trùng.
  const task = (running.get(user.id) ?? Promise.resolve()).then(() => doSync(user, now));
  running.set(user.id, task.catch(() => undefined));
  return task;
}

async function doSync(user: UserAccount, now: Clock) {
  const { reminders: settings } = await s.rules.get();
  const week = reminderWindow(now, settings).targetWeek;
  const [employees, submissions] = await Promise.all([repo.employees.list(), s.submissions.list({ weekStart: week })]);
  const declared = new Set(submissions.map((x) => x.employeeId));
  const me = employees.find((e) => e.id === user.employeeId);
  let manager;
  if (user.role === "MANAGER") {
    const [stores, schedules] = await Promise.all([repo.stores.list(), s.schedules.list({ weekStart: week })]);
    manager = {
      missing: employees.filter((e) => isWorking(e) && e.id !== user.employeeId && inScope(user, e.primaryStoreId) && !declared.has(e.id)).length,
      unsentStores: stores
        .filter((x) => x.active && inScope(user, x.id))
        .filter((x) => { const sc = schedules.find((y) => y.storeId === x.id); return !sc || isEditable(sc.status); })
        .map((x) => ({ id: x.id, name: x.name })),
    };
  }
  const due = dueReminders({ now, settings, mustDeclare: !!me && isWorking(me), hasDeclared: !!me && declared.has(me.id), manager });
  const existing = await s.notifications.list({ userId: user.id, kind: "REMINDER" });
  for (const r of due) {
    const old = existing.find((x) => x.dedupeKey === r.key);
    const content = { title: r.title, body: r.body, href: r.href };
    if (!old) await s.notifications.create({ userId: user.id, kind: "REMINDER", dedupeKey: r.key, createdAt: new Date().toISOString(), ...content });
    else if (old.title !== r.title || old.body !== r.body) await s.notifications.update(old.id, content);
  }
  for (const old of existing) if (!due.some((r) => r.key === old.dedupeKey)) await s.notifications.remove(old.id);
}

export async function getNotifications(user: UserAccount) {
  await syncReminders(user);
  const all = (await s.notifications.list({ userId: user.id })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    unread: all.filter((n) => !n.readAt).length,
    items: all.slice(0, 50).map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, href: n.href, createdAt: n.createdAt, read: !!n.readAt })),
  };
}
export type NotificationFeed = Awaited<ReturnType<typeof getNotifications>>;

/** Lời nhắc còn hiệu lực – hiện thành dải nổi bật ở trang chủ kể cả khi đã đọc. */
export async function getActiveReminders(user: UserAccount) {
  await syncReminders(user);
  return (await s.notifications.list({ userId: user.id, kind: "REMINDER" })).map((n) => ({ id: n.id, title: n.title, body: n.body, href: n.href }));
}

export async function markRead(user: UserAccount, id?: string) {
  const readAt = new Date().toISOString();
  if (id) {
    const n = await s.notifications.get(id);
    if (!n || n.userId !== user.id) throw new PermissionError();
    await s.notifications.update(id, { readAt });
    return;
  }
  for (const n of await s.notifications.list({ userId: user.id })) if (!n.readAt) await s.notifications.update(n.id, { readAt });
}
