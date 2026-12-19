# Kombee AI PR Reviewer

An automated GitHub pull request reviewer that uses Gemini to analyze diffs and publish structured findings.

## Features

- Fetches pull request metadata and changed-file patches with Octokit.
- Sends only the PR diff and configurable project rules to Gemini.
- Produces Zod-validated JSON findings for bugs, security, code quality, and missing tests.
- Checks finding file paths and changed line numbers.
- Publishes inline comments and a summary review once per head commit SHA.
- Runs automatically through GitHub Actions for same-repository pull requests.

## Requirements

- Node.js 22+
- A Gemini API key
- A GitHub fine-grained personal access token for local CLI use

## Setup

```powershell
npm install
copy .env.example .env
```

Set values in `.env`:

```text
GEMINI_API_KEY=your_gemini_api_key
GITHUB_TOKEN=your_github_token
```

Do not commit `.env` or real credentials.

## Local validation

```powershell
npm run typecheck
npm test
```

## Review a real pull request locally

```powershell
npm run pr-review -- --owner OWNER --repo REPOSITORY --pr PR_NUMBER
```

PR number example:

```text
https://github.com/OWNER/REPOSITORY/pull/12
```

Here, `PR_NUMBER` is `12`.

## Project rules

Edit `review-rules.json` to configure additional review requirements.

## GitHub Actions

The workflow in `.github/workflows/pr-review.yml` runs on pull request open, reopen, and synchronize events.

Add this Actions repository secret:

- `GEMINI_API_KEY`

GitHub provides `GITHUB_TOKEN` automatically. The workflow uses:

- `contents: read`
- `pull-requests: write`

It skips pull requests originating from forks, preventing base-repository secrets from being exposed to fork code.

## Demonstration flow

1. Create `main` with the base sample project.
2. Create `feature/user-service`.
3. Add realistic changes, including insecure or invalid behavior and missing test coverage.
4. Push both branches and open a pull request into `master`.
5. Add `GEMINI_API_KEY` in GitHub Actions secrets.
6. Open [PR #1](https://github.com/avijeetrout160-Dev/ai-pr-reviewer/pull/1) if using this demonstration repository.
7. Verify the automated review comment and inline findings on the PR.

The tool uses comment mode and never approves or merges pull requests.

## Example review output

```text
## Kombee AI PR Review

The change introduces input-validation and search edge-case issues.

- MEDIUM — bug — sample-project/src/user-service.ts:38
  An empty search term returns the entire result set.
  Suggested fix: Trim the query and return an empty array for blank input.
```
