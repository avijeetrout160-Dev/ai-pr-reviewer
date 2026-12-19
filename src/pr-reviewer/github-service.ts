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
  constructor(
    private readonly octokit: Octokit,
    private readonly timeoutMs = 30_000,
  ) {}

  private async withTimeout<T>(
    operation: Promise<T>,
    operationName: string,
    controller?: AbortController,
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller?.abort();
        const error = new Error(`GitHub ${operationName} timed out after ${this.timeoutMs}ms.`);
        error.name = "TimeoutError";
        reject(error);
      }, this.timeoutMs);
    });

    try {
      return await Promise.race([operation, timeout]);
    } catch (error) {
      if (
        error instanceof Object &&
        "status" in error &&
        (error.status === 429 || error.status === 403)
      ) {
        throw new Error(`GitHub API rate limit or permission failure while ${operationName}.`);
      }
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async getPullRequest(owner: string, repo: string, number: number): Promise<PullRequestMetadata> {
    const metadataController = new AbortController();
    const filesController = new AbortController();
    const [pr, files] = await Promise.all([
      this.withTimeout(
        this.octokit.pulls.get({
          owner,
          repo,
          pull_number: number,
          request: { signal: metadataController.signal },
        }),
        "pull request metadata",
        metadataController,
      ),
      this.withTimeout(
        this.octokit.paginate(this.octokit.pulls.listFiles, {
          owner,
          repo,
          pull_number: number,
          per_page: 100,
          request: { signal: filesController.signal },
        }),
        "pull request files",
        filesController,
      ),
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
    const controller = new AbortController();
    return this.withTimeout(
      this.octokit.paginate(this.octokit.pulls.listReviewComments, {
        owner,
        repo,
        pull_number: number,
        per_page: 100,
        request: { signal: controller.signal },
      }),
      "review comments",
      controller,
    );
  }

  async listReviews(owner: string, repo: string, number: number) {
    const controller = new AbortController();
    return this.withTimeout(
      this.octokit.paginate(this.octokit.pulls.listReviews, {
        owner,
        repo,
        pull_number: number,
        per_page: 100,
        request: { signal: controller.signal },
      }),
      "reviews",
      controller,
    );
  }

  async publishReview(
    owner: string,
    repo: string,
    number: number,
    headSha: string,
    body: string,
    comments: Array<{ path: string; line: number; body: string }>,
  ): Promise<void> {
    const controller = new AbortController();
    try {
      await this.withTimeout(
        this.octokit.pulls.createReview({
          owner,
          repo,
          pull_number: number,
          commit_id: headSha,
          event: "COMMENT",
          body,
          comments,
          request: { signal: controller.signal },
        }),
        "review publication",
        controller,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(
          "GitHub review publication timed out. The review may already have been accepted; rerun will use the SHA marker to avoid duplicates.",
        );
      }
      throw error;
    }
  }
}
