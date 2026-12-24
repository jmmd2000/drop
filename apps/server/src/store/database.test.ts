import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { migrate } from "./database";

const first = "CREATE TABLE one (id INTEGER) STRICT";
const second = "CREATE TABLE two (id INTEGER) STRICT";

function tableNames(database: DatabaseSync): unknown[] {
  return database
    .prepare("SELECT name FROM sqlite_schema ORDER BY name")
    .all()
    .map(row => row.name);
}

test("runs only the migrations that are new", () => {
  const database = new DatabaseSync(":memory:");
  migrate(database, [first]);
  migrate(database, [first, second]);
  expect(tableNames(database)).toEqual(["one", "two"]);
});

test("starts with a database from a newer version", () => {
  const database = new DatabaseSync(":memory:");
  migrate(database, [first, second]);
  expect(() => migrate(database, [first])).not.toThrow();
});

test("undoes a migration that fails part way, so it can run again", () => {
  const database = new DatabaseSync(":memory:");
  expect(() => migrate(database, [`${first}; CREATE TABLE broken (`])).toThrow();
  expect(tableNames(database)).toEqual([]);
  migrate(database, [first]);
  expect(tableNames(database)).toEqual(["one"]);
});
