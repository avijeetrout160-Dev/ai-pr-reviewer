import { Octokit } from "@octokit/rest";

export interface PullRequestMetadata {
  owner: string;
  repo: string;
  number: number;
  title: string;
  body: string;
  headSha: string;
  files: Array<{ filename: string; status: string; patch?: string }>;
}

export class GitHubService {
  constructor(private readonly octokit: Octokit) {}

  async getPullRequest(owner: string, repo: string, number: number): Promise<PullRequestMetadata> {
    const [pr, files] = await Promise.all([
      this.octokit.pulls.get({ owner, repo, pull_number: number }),
      this.octokit.paginate(this.octokit.pulls.listFiles, {
        owner,
        repo,
        pull_number: number,
        per_page: 100,
      }),
    ]);

    return {
      owner,
      repo,
      number,
      title: pr.data.title,
      body: pr.data.body ?? "",
      headSha: pr.data.head.sha,
      files: files.map((file) => ({
        filename: file.filename,
        status: file.status,
        patch: file.patch,
      })),
    };
  }

  async listReviewComments(owner: string, repo: string, number: number) {
    return this.octokit.paginate(this.octokit.pulls.listReviewComments, {
      owner,
      repo,
      pull_number: number,
      per_page: 100,
    });
  }

  async listReviews(owner: string, repo: string, number: number) {
    return this.octokit.paginate(this.octokit.pulls.listReviews, {
      owner,
      repo,
      pull_number: number,
      per_page: 100,
    });
  }

  async publishReview(
    owner: string,
    repo: string,
    number: number,
    headSha: string,
    body: string,
    comments: Array<{ path: string; line: number; body: string }>,
  ): Promise<void> {
    await this.octokit.pulls.createReview({
      owner,
      repo,
      pull_number: number,
      commit_id: headSha,
      event: "COMMENT",
      body,
      comments,
    });
  }
}
