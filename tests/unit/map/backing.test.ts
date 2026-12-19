// Rules review I8: a box's name comes from a record on file, or there is no box.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { putRecords } from "@/lib/records/cache";
import { recordBacking } from "@/lib/map/backing";
import { load } from "@/lib/sources/legislators";
import type { LdaFiling } from "@/lib/sources/lda";
import { asRecord } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await putRecords(db, [asRecord(JSON.parse(readFileSync("tests/fixtures/lda/filings/00378105-c9a7-4056-9518-092b71a301a1.json", "utf8")) as LdaFiling)]);
}, 60_000);

describe("recordBacking", () => {
  it("names a client, a firm and a lobbyist from a cached filing", async () => {
    const name = recordBacking(db);
    expect(await name("client:155665")).toBe("RECORDING INDUSTRY ASSOCIATION OF AMERICA INC");
    expect(await name("registrant:48827")).toBe("OGR");
    expect(await name("lobbyist:27097")).toBe("GORDON TAYLOR");
  });

  it("names a member from the roster", async () => {
    const [first] = (await load()).all;
    if (!first) throw new Error("empty roster");
    expect(await recordBacking(db)(`member:${first.bioguide}`)).toBe(first.name);
  });

  it("a bill is named from its id, never the model's words; an id no record backs is null", async () => {
    const name = recordBacking(db);
    expect(await name("bill:s99999-119")).toBe("S. 99999");
    expect(await name("client:999999")).toBeNull();
    expect(await name("member:Z999999")).toBeNull();
  });

  it("a committee box is kept only when the Senate roster names its code, under the roster's name", async () => {
    const name = recordBacking(db);
    expect(await name("committee:SSBK")).toBe("Senate Committee on Banking, Housing, and Urban Affairs");
    expect(await name("committee:XXXX")).toBeNull(); // a code the roster does not hold
    expect(await name("committee:SSBK01")).toBeNull(); // a subcommittee is not a committee the board draws
    expect(await name("committee:HSAG")).toBeNull(); // House: on the roster, but not a Senate committee
    expect(await name("committee:JSTX")).toBeNull(); // joint
    expect(await name("committee:")).toBeNull();
    expect(await name("committee:ssbk")).toBeNull(); // codes are upper case as the roster holds them
  });
});
