# AI DevTask Assistant + Kombee PR Reviewer

This workspace contains the existing Next.js/Express DevTask AI assistant and a modular GitHub PR reviewer.

## DevTask AI

Start the backend:

```powershell
npm run dev
```

Start the frontend:

```powershell
cd frontend
npm run dev
```

Validate:

```powershell
npm run typecheck
npm test
cd frontend
npm run build
npm run test:api
```

The API integration tests require the Express server at `http://localhost:4000`.

## Kombee AI PR Reviewer

The reviewer:

- fetches PR metadata and diffs through Octokit;
- sends only the diff and configurable project rules to Gemini;
- validates JSON findings with Zod;
- checks file names and changed-line references;
- publishes one comment review per head SHA;
- avoids duplicate review comments; and
- supports critical, high, medium, and low findings across bugs, security, code quality, and missing tests.

Copy `.env.example` to `.env` and provide secrets locally:

```powershell
copy .env.example .env
```

Run manually:

```powershell
npm run pr-review -- --owner <owner> --repo <repo> --pr <number>
```

Rules are configurable in `review-rules.json`.

## GitHub Actions

`.github/workflows/pr-review.yml` runs on opened, reopened, and synchronized pull requests. It requests read access to repository contents and write access to pull requests. It skips forked PRs, so secrets from the base repository are not exposed to fork code.

Required GitHub Actions secret:

- `GEMINI_API_KEY`

`GITHUB_TOKEN` is provided automatically by GitHub Actions. The workflow never approves or merges PRs.

## Remote operations requiring approval

No remote repository, push, pull request, or review comment has been created. Before live submission, you must provide or approve:

1. GitHub remote URL and authentication;
2. base branch and feature branch names;
3. creation of the feature branch and PR;
4. publication of the AI review comment; and
5. addition of `GEMINI_API_KEY` in GitHub Actions secrets.
