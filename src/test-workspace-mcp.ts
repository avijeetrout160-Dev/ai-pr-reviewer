
import { connectToWorkspaceServer } from "./services/workspace-mcp-client.service.js";

async function main() {
  const client = await connectToWorkspaceServer();

  try {
    console.log("\n========== TEST 1: LIST PROJECT FILES ==========");

    const listResult = await client.callTool({
      name: "list_project_files",
      arguments: {},
    });

    console.log(JSON.stringify(listResult, null, 2));

    if (listResult.isError) {
      throw new Error("Project file listing failed.");
    }

    console.log("\n========== TEST 2: READ A SOURCE FILE ==========");

    const readResult = await client.callTool({
      name: "read_project_file",
      arguments: {
        filePath: "src/server/api-server.ts",
      },
    });

    console.log(JSON.stringify(readResult, null, 2));

    if (readResult.isError) {
      throw new Error("Reading the API server file failed.");
    }

    console.log("\n========== TEST 3: BLOCK ENV FILE ==========");

    const envResult = await client.callTool({
      name: "read_project_file",
      arguments: {
        filePath: ".env",
      },
    });

    console.log(JSON.stringify(envResult, null, 2));

    if (!envResult.isError) {
      throw new Error("Security test failed: .env access was not blocked.");
    }

    console.log("\n========== TEST 4: BLOCK OUTSIDE PATH ==========");

    const outsideResult = await client.callTool({
      name: "read_project_file",
      arguments: {
        filePath: "../package.json",
      },
    });

    console.log(JSON.stringify(outsideResult, null, 2));

    if (!outsideResult.isError) {
      throw new Error("Security test failed: outside path was not blocked.");
    }

    console.log("\n========== ALL WORKSPACE TESTS PASSED ==========");
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error("\nWORKSPACE MCP TEST FAILED:");
  console.error(error);
  process.exitCode = 1;
});
