// Everything that must be true before a release may change files or leave this computer.
import { execSync } from 'node:child_process';

const git = (args, cwd) => execSync(`git ${args}`, { cwd, encoding: 'utf8' }).trim();

/** Returns why the repository is not ready to be released, or null when it is. */
export function findReleaseProblem({ branch, status, behind }) {
  if (branch !== 'main') {
    return `Yayın yalnızca main dalından yapılır, şu an "${branch}" dalındasın.`;
  }
  if (status) return `Commit edilmemiş değişiklikler var:\n${status}`;
  if (behind > 0) return `GitHub'daki main ${behind} commit ileride. Önce "git pull" çalıştır.`;
  return null;
}

export function readRepository(rootDir) {
  execSync('git fetch origin main', { cwd: rootDir, stdio: 'ignore' });
  return {
    branch: git('branch --show-current', rootDir),
    // Notes in docs are neither built nor committed by a release
    status: git('status --porcelain -- . ":(exclude)docs"', rootDir),
    behind: Number(git('rev-list --count HEAD..origin/main', rootDir)),
  };
}

export function runQualityChecks(rootDir) {
  for (const script of ['typecheck', 'lint', 'test']) {
    console.log(`\n🔎 pnpm ${script}`);
    execSync(`pnpm ${script}`, { cwd: rootDir, stdio: 'inherit' });
  }
}
