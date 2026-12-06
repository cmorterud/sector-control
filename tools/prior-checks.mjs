// Finds an earlier run of this pipeline that already passed the tests or the
// map renders on this exact source tree, so the current run can skip them
// (ci.yml's "prior" job). checks-passed uploads tested-tree-<tree> or
// rendered-tree-<tree> only after its own checks passed, for jobs that ran.
//
// A record counts only if it is unexpired, from a run of ci.yml or
// production.yml in this repository (not a fork), and not this run itself.
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const pipelineFiles = [".github/workflows/ci.yml", ".github/workflows/production.yml"];

/** The run ID that passed `kind` ("tested" or "rendered") on `tree`, or "". */
export async function findPassedRun({ api, repositoryId, runId, tree, kind }) {
  if (!/^[0-9a-f]{40}$/.test(tree)) throw Error(`Invalid tree ${tree}`);
  const { artifacts = [] } = await api(`actions/artifacts?name=${kind}-tree-${tree}&per_page=20`);
  for (const artifact of artifacts) {
    const run = artifact.workflow_run ?? {};
    if (artifact.name !== `${kind}-tree-${tree}` || artifact.expired) continue;
    if (run.repository_id !== repositoryId || run.head_repository_id !== repositoryId) continue;
    if (String(run.id) === String(runId)) continue;
    const { path } = await api(`actions/runs/${run.id}`);
    if (pipelineFiles.includes(path)) return String(run.id);
  }
  return "";
}

async function main() {
  const { GITHUB_REPOSITORY: repository, GITHUB_SHA: sha, GITHUB_RUN_ID: runId, GH_TOKEN: token,
    GITHUB_API_URL: apiURL = "https://api.github.com", GITHUB_SERVER_URL: server = "https://github.com",
    REPOSITORY_ID, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
  const api = async path => {
    const response = await fetch(`${apiURL}/repos/${repository}/${path}`, {
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" },
    });
    if (!response.ok) throw Error(`GitHub API ${path}: HTTP ${response.status}`);
    return response.json();
  };
  const { tree: { sha: tree } } = await api(`git/commits/${sha}`);
  const repositoryId = Number(REPOSITORY_ID);
  const tests = await findPassedRun({ api, repositoryId, runId, tree, kind: "tested" });
  const renders = await findPassedRun({ api, repositoryId, runId, tree, kind: "rendered" });
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `run=${tests}\nrender-run=${renders}\n`);
  const link = run => `[run ${run}](${server}/${repository}/actions/runs/${run})`;
  const lines = [
    tests && `Source tree \`${tree.slice(0, 7)}\` already passed every test shard in ${link(tests)}; skipping the tests.`,
    renders && `Source tree \`${tree.slice(0, 7)}\` already passed every map render in ${link(renders)}; skipping the renders.`,
    !tests && !renders && `No earlier run passed source tree \`${tree.slice(0, 7)}\`; running every check.`,
  ].filter(Boolean);
  console.log(lines.join("\n"));
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
