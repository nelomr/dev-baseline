import { describe, expect, it } from "vite-plus/test";

import { toMermaid } from "../rs-crate-graph.ts";

type Dependency = { name: string; kind: "dev" | "build" | null };
type Package = { id: string; name: string; dependencies: Dependency[] };
type Metadata = { packages: Package[]; workspace_members: string[] };

const id = (name: string): string => `path+file:///work/crates/${name}#${name}@0.0.0`;

const member = (name: string, dependencies: Dependency[] = []): Package => ({
  id: id(name),
  name,
  dependencies,
});

const thirdParty = (name: string): Package => ({
  id: `registry+https://github.com/rust-lang/crates.io-index#${name}@1.0.0`,
  name,
  dependencies: [],
});

const normal = (name: string): Dependency => ({ name, kind: null });
const build = (name: string): Dependency => ({ name, kind: "build" });
const dev = (name: string): Dependency => ({ name, kind: "dev" });

const workspace = (packages: Package[], members: string[]): Metadata => ({
  packages,
  workspace_members: members.map(id),
});

describe("rs-crate-graph toMermaid", () => {
  it("writes a header-only graph for an empty workspace", () => {
    expect(toMermaid(workspace([thirdParty("serde")], []))).toBe("graph LR\n");
  });

  it("lists every member by package name in workspace_members order and no third-party package", () => {
    const metadata = workspace(
      [member("alpha"), thirdParty("serde"), member("gamma"), member("beta")],
      ["gamma", "alpha", "beta"],
    );

    expect(toMermaid(metadata)).toBe("graph LR\n  gamma\n  alpha\n  beta\n");
  });

  it("draws normal and build edges between members and leaves out dev-dependencies and third-party crates", () => {
    const metadata = workspace(
      [
        member("app", [normal("engine"), build("codegen"), dev("fixtures"), normal("serde")]),
        member("engine"),
        member("codegen"),
        member("fixtures"),
        thirdParty("serde"),
      ],
      ["app", "engine", "codegen", "fixtures"],
    );

    expect(toMermaid(metadata)).toBe(
      "graph LR\n  app\n  engine\n  codegen\n  fixtures\n  app --> codegen\n  app --> engine\n",
    );
  });

  it("sorts edges by source then target and draws a repeated edge once", () => {
    const metadata = workspace(
      [
        member("zeta", [normal("alpha")]),
        member("beta", [normal("zeta"), build("alpha"), normal("alpha")]),
        member("alpha"),
      ],
      ["zeta", "beta", "alpha"],
    );

    expect(toMermaid(metadata)).toBe(
      "graph LR\n  zeta\n  beta\n  alpha\n  beta --> alpha\n  beta --> zeta\n  zeta --> alpha\n",
    );
  });
});
