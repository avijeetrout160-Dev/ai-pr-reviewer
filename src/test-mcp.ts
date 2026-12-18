
import { connectToTicketServer } from "./services/mcp-client.service.js";

async function testMcp(): Promise<void> {
  let client;

  try {
    console.log("Connecting to MCP server...\n");

    client = await connectToTicketServer();

    // Test 1: Get ticket
    console.log("\n========== TEST 1: GET TICKET ==========");

    const ticket = await client.callTool({
      name: "get_ticket",
      arguments: { ticketId: "TASK-101" },
    });

    console.log(JSON.stringify(ticket, null, 2));

    // Test 2: List tickets
    console.log("\n========== TEST 2: LIST TICKETS ==========");

    const list = await client.callTool({
      name: "list_tickets",
      arguments: { status: "Open" },
    });

    console.log(JSON.stringify(list, null, 2));

    // Test 3: Search tickets
    console.log("\n========== TEST 3: SEARCH TICKETS ==========");

    const search = await client.callTool({
      name: "search_tickets",
      arguments: { keyword: "login" },
    });

    console.log(JSON.stringify(search, null, 2));

    // Test 4: Create ticket
    console.log("\n========== TEST 4: CREATE TICKET ==========");

    const created = await client.callTool({
      name: "create_ticket",
      arguments: {
        title: "Add password reset",
        description: "Allow users to reset forgotten passwords.",
        priority: "High",
        acceptanceCriteria: [
          "User can request a password reset",
          "Reset link is generated",
        ],
      },
    });

    console.log(JSON.stringify(created, null, 2));

    // Test 5: Update ticket status
    console.log("\n========== TEST 5: UPDATE STATUS ==========");

    const updated = await client.callTool({
      name: "update_ticket_status",
      arguments: {
        ticketId: "TASK-101",
        status: "In Progress",
      },
    });

    console.log(JSON.stringify(updated, null, 2));

    console.log("\nAll five MCP tool execution tests completed.");

  } catch (error) {
    console.error("\nMCP test failed:", error);
    process.exitCode = 1;
  } finally {
    await client?.close();
  }
}

testMcp();
