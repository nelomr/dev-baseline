import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { scan } from "../rs-domain-purity.ts";

const ZONE_DOMAIN = "crates/core/engine/src/domain/rules.rs";
const VERTICAL_DOMAIN = "verticals/example/crates/signer/src/domain/payload.rs";

const MODULE_ROOT_FILE = "crates/core/engine/src/domain.rs";
const ADAPTER_FILE = "crates/core/engine/src/adapters/store.rs";
const WORD_BOUNDARY_FILE = "crates/core/engine/src/domain/geo.rs";

const FORBIDDEN_LINES: [string, string][] = [
  ["crate::adapters", "use crate::adapters::sqlite::Store;"],
  ["super::adapters", "use super::adapters::sqlite::Store;"],
  ["std::fs", "use std::fs;"],
  ["std::net", "use std::net::TcpStream;"],
  ["std::process", "use std::process::Command;"],
  ["tokio", "use tokio::sync::Mutex;"],
  ["tauri", "use tauri::AppHandle;"],
  ["reqwest", "use reqwest::Client;"],
  ["rusqlite", "use rusqlite::Connection;"],
  ["SystemTime::now", "let now = SystemTime::now();"],
  ["Instant::now", "let now = Instant::now();"],
  ["Utc::now", "let now = Utc::now();"],
  ["Local::now", "let now = Local::now();"],
];

let root = "";

const writeFixture = (relativePath: string, content: string): void => {
  const file = join(root, relativePath);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "rs-domain-purity-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("rs-domain-purity scan", () => {
  it("refuses a forbidden import in a vertical crate domain", () => {
    writeFixture(VERTICAL_DOMAIN, "pub struct Rule;\n\nuse std::fs;\n");

    expect(scan(root)).toEqual([{ file: VERTICAL_DOMAIN, line: 3, forbidden: "std::fs" }]);
  });

  it.each(FORBIDDEN_LINES)("refuses the forbidden name %s", (forbidden, line) => {
    writeFixture(ZONE_DOMAIN, `pub struct Rule;\n\n${line}\n`);

    expect(scan(root)).toEqual([{ file: ZONE_DOMAIN, line: 3, forbidden }]);
  });

  it("refuses every name of a grouped use on the statement line", () => {
    writeFixture(ZONE_DOMAIN, "pub struct Rule;\n\nuse std::{fs, net};\n");

    expect(scan(root)).toEqual([
      { file: ZONE_DOMAIN, line: 3, forbidden: "std::fs" },
      { file: ZONE_DOMAIN, line: 3, forbidden: "std::net" },
    ]);
  });

  it("refuses a multi-line grouped use on its first line", () => {
    writeFixture(ZONE_DOMAIN, "pub struct Rule;\n\nuse std::{\n    process,\n};\n");

    expect(scan(root)).toEqual([{ file: ZONE_DOMAIN, line: 3, forbidden: "std::process" }]);
  });

  it("refuses a forbidden path nested in a group", () => {
    writeFixture(ZONE_DOMAIN, "pub struct Rule;\n\nuse crate::{adapters::db};\n");

    expect(scan(root)).toEqual([{ file: ZONE_DOMAIN, line: 3, forbidden: "crate::adapters" }]);
  });

  it("refuses a crate whose name starts with a forbidden crate name", () => {
    writeFixture(ZONE_DOMAIN, "pub struct Rule;\n\nuse tauri_plugin_store::Store;\n");

    expect(scan(root)).toEqual([{ file: ZONE_DOMAIN, line: 3, forbidden: "tauri" }]);
  });

  it("refuses a forbidden import in the module root file domain.rs", () => {
    writeFixture(MODULE_ROOT_FILE, "pub struct Rule;\n\nuse std::fs;\n");

    expect(scan(root)).toEqual([{ file: MODULE_ROOT_FILE, line: 3, forbidden: "std::fs" }]);
  });

  it("ignores a forbidden import inside a comment", () => {
    writeFixture(
      ZONE_DOMAIN,
      "// use std::fs;\n    // use tokio::sync::Mutex;\npub struct Rule;\n",
    );
    writeFixture(VERTICAL_DOMAIN, "// let now = Utc::now();\npub struct Payload;\n");

    expect(scan(root)).toEqual([]);
  });

  it("passes a clean domain", () => {
    writeFixture(ZONE_DOMAIN, "use std::collections::BTreeMap;\n\npub struct Rule;\n");
    writeFixture(VERTICAL_DOMAIN, "use crate::domain::amount::Amount;\n\npub struct Payload;\n");
    writeFixture(ADAPTER_FILE, "use std::fs;\n");
    writeFixture(WORD_BOUNDARY_FILE, "pub fn at() {\n    let t = GeoLocal::now();\n}\n");

    expect(scan(root)).toEqual([]);
  });

  it("passes an empty set", () => {
    expect(scan(root)).toEqual([]);
  });
});
