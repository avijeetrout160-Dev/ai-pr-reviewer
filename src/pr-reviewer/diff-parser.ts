export interface ParsedDiff {
  filename: string;
  status: string;
  patch?: string;
  changedLines: Set<number>;
}

export function parsePullDiff(files: Array<{
  filename: string;
  status: string;
  patch?: string;
}>): ParsedDiff[] {
  return files.map((file) => {
    const changedLines = new Set<number>();
    let newLine = 0;

    for (const rawLine of file.patch?.split("\n") ?? []) {
      const hunk = rawLine.match(/^@@ -\d+(?:,\d+)? \+(?<start>\d+)(?:,\d+)? @@/);
      if (hunk?.groups?.start) {
        newLine = Number(hunk.groups.start);
        continue;
      }
      if (rawLine.startsWith("+") && !rawLine.startsWith("+++")) {
        changedLines.add(newLine);
        newLine++;
      } else if (rawLine.startsWith("-") && !rawLine.startsWith("---")) {
        continue;
      } else if (rawLine.startsWith(" ")) {
        newLine++;
      }
    }

    return { filename: file.filename, status: file.status, patch: file.patch, changedLines };
  });
}

export function isValidChangedLine(diff: ParsedDiff, line: number | null): boolean {
  return line !== null && diff.changedLines.has(line);
}
