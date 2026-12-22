// Builds the GitHub workflow from its skeleton, one job per ecosystem and the release jobs.

export interface CiEcosystem {
  name: string;
  job: string;
  // Paths that need this job (extended regular expressions for grep), and paths to leave out first.
  match: string;
  ignore?: string;
}

export interface CiInput {
  skeleton: string;
  ecosystems: readonly CiEcosystem[];
  release?: string;
}

export function renderCi({ skeleton, ecosystems, release }: CiInput): string {
  // With one ecosystem a path filter saves almost nothing and could hide a failure.
  const filtered = ecosystems.length > 1;
  const jobs = ecosystems.map((e) => withGate(e, filtered) + '\n').join('');
  const needs = [...(filtered ? ['changes'] : []), ...ecosystems.map((e) => e.name), 'leaks', 'baseline'].join(', ');
  return skeleton
    .replace('{{CI_CHANGES}}', () => (filtered ? `${changesJob(ecosystems)}\n` : ''))
    .replace('{{CI_JOBS}}', () => jobs)
    .replace('{{CI_RELEASE}}', () => (release === undefined ? '' : `\n${release.replaceAll('{{CI_NEEDS}}', needs)}`));
}

function withGate({ name, job }: CiEcosystem, filtered: boolean): string {
  const gate = `    needs: [changes]\n    if: \${{ !cancelled() && needs.changes.outputs.${name} != 'false' }}\n`;
  return job.replace('    {{CI_GATE}}\n', () => (filtered ? gate : ''));
}

function changesJob(ecosystems: readonly CiEcosystem[]): string {
  const each = (line: (e: CiEcosystem) => string): string => ecosystems.map(line).join('\n');
  return `  # Which jobs the changed paths need. A base that is missing from the history (new branch, force push) or a
  # failure here runs every job: any doubt verifies in full.
  changes:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
    outputs:
${each((e) => `      ${e.name}: \${{ steps.paths.outputs.${e.name} }}`)}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 0
          persist-credentials: false
      - id: paths
        name: Decide which jobs the changed paths need
        env:
          BASE_SHA: \${{ github.event.pull_request.base.sha || github.event.before }}
        run: |
${each((e) => `          ${e.name}=true`)}
          if git cat-file -e "$BASE_SHA^{commit}" 2>/dev/null; then
            files=$(git diff --name-only --no-renames "$BASE_SHA" "$GITHUB_SHA")
${each((e) => `            ${filterOf(e)} || ${e.name}=false`)}
            # A file that no job claims could affect any of them.
            if printf '%s\\n' "$files" | grep -Evq '${ecosystems.map((e) => e.match).join('|')}'; then
${each((e) => `              ${e.name}=true`)}
            fi
          fi
${each((e) => `          echo "${e.name}=$${e.name}" >> "$GITHUB_OUTPUT"`)}
`;
}

function filterOf({ match, ignore }: CiEcosystem): string {
  const left = ignore === undefined ? '' : `grep -Ev '${ignore}' | `;
  return `printf '%s\\n' "$files" | ${left}grep -Eq '${match}'`;
}
