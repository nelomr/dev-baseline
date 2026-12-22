#!/bin/sh
# Render the workspace crate graph as Mermaid text from `cargo metadata`, for review and CI artifacts.
set -eu
metadata=$(cargo metadata --format-version 1 --no-deps)
graph=$(printf '%s' "$metadata" | jq -er '
  .packages as $packages
  | [.workspace_members[] as $id | $packages[] | select(.id == $id) | .name] as $names
  | [$packages[] | select(.name | IN($names[])) | .name as $from
      | .dependencies[] | select(.kind != "dev" and (.name | IN($names[]))) | [$from, .name]]
  | ["graph LR"] + ($names | map("  " + .)) + (unique | map("  \(.[0]) --> \(.[1])"))
  | join("\n")
')
mkdir -p reports
printf '%s\n' "$graph" > reports/crate-graph.mmd
