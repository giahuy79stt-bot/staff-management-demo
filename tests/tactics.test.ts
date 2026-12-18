import { test } from "node:test";
import assert from "node:assert/strict";
import { ARENAS, zoneOf } from "@/domain/tactics/arenas";
import { honeycomb } from "@/domain/tactics/board";
import { synergies, traitsFor } from "@/domain/tactics/traits";
import { canCustomizeChibi, chibiSchema, defaultChibi } from "@/domain/chibi";
import { createSeedDatabase } from "@/server/data/seed";

test("tổ ong chứa đủ mọi ô, kể cả ca rất đông", () => {
  for (let n = 0; n <= 40; n++) {
    const rows = honeycomb(n);
    assert.equal(rows.reduce((a, b) => a + b, 0), n);
    assert.ok(rows.length <= 5, `${n}: ${rows}`);
  }
});

test("mọi vị trí của mỗi cửa hàng đều có khu trên bản đồ và nhóm năng lực", () => {
  const d = createSeedDatabase();
  assert.deepEqual(ARENAS.map((a) => a.storeId).sort(), d.stores.map((s) => s.id).sort());
  for (const a of ARENAS) {
    for (const id of d.stores.find((s) => s.id === a.storeId)!.positionIds) {
      assert.ok(a.zones.some((z) => z.id === zoneOf(a, id)), `${a.id} ${id}`);
      assert.equal(traitsFor(id).length, 2, id);
    }
    assert.equal(zoneOf(a, "vị trí mới"), a.zones[0].id);
  }
});

test("cộng hưởng: đếm người có nhóm năng lực so với nhu cầu của ca", () => {
  const rows = [{ positionId: "pos-kitchen", positionName: "Bếp", headcount: 2 }, { positionId: "pos-cashier", positionName: "Thu ngân", headcount: 1 }];
  const list = synergies(rows, [{ id: "a", name: "An", traits: ["CHEF", "SPEED"] }, { id: "a", name: "An", traits: ["CHEF", "SPEED"] }]);
  const of = (t: string) => list.find((x) => x.trait === t)!;
  assert.deepEqual([of("CHEF").have, of("CHEF").need, of("SPEED").have, of("SPEED").need, of("CASHIER").have], [1, 2, 1, 1, 0]);
});

test("Chibi mặc định cố định theo người, hợp lệ; chỉ hạng B trở lên được chỉnh", () => {
  const ids = createSeedDatabase().employees.map((e) => e.id);
  for (const id of ids) {
    assert.deepEqual(defaultChibi(id), defaultChibi(id));
    assert.ok(chibiSchema.safeParse(defaultChibi(id)).success);
  }
  assert.ok(new Set(ids.map((id) => JSON.stringify(defaultChibi(id)))).size > ids.length * 0.9);
  assert.equal(chibiSchema.safeParse({ ...defaultChibi("x"), hair: "<script>" }).success, false);
  assert.deepEqual([null, 1, 2, 3, 5].map(canCustomizeChibi), [false, false, false, true, true]);
});
