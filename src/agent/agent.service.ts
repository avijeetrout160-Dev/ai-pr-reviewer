
import "dotenv/config";
import { connectToTicketServer } from "../services/mcp-client.service.js";
import { generateAIResponse } from "../services/gemini.service.js";

export interface ProposedSubtask {
  title: string;
  description: string;
  priority: "Low" | "Medium" | "High";
  acceptanceCriteria: string[];
}

export interface TaskPlan {
  ticketId: string;
  summary: string;
  subtasks: ProposedSubtask[];
}

export interface MultiTicketPlan {
  totalMatchingTickets: number;
  plans: TaskPlan[];
}

export interface AgentActivityEvent {
  event: string;
  message: string;
  status: "in_progress" | "completed" | "waiting" | "failed";
  timestamp: string;
}

export type ActivityCallback = (
  activity: AgentActivityEvent
) => void;

function publishActivity(
  callback: ActivityCallback | undefined,
  event: string,
  message: string,
  status: AgentActivityEvent["status"]
): void {
  if (!callback) return;

  try {
    callback({
      event,
      message,
      status,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.warn("Unable to publish agent activity:", error);
  }
}

const validPriorities = ["Low", "Medium", "High"] as const;

function validateTaskPlan(
  value: unknown,
  ticketId: string
): TaskPlan {
  if (!value || typeof value !== "object") {
    throw new Error("AI returned an invalid task plan.");
  }

  const data = value as Record<string, unknown>;

  if (
    typeof data.summary !== "string" ||
    !Array.isArray(data.subtasks) ||
    data.subtasks.length === 0 ||
    data.subtasks.length > 5
  ) {
    throw new Error("AI returned an incomplete task plan.");
  }

  const subtasks = data.subtasks.map((item): ProposedSubtask => {
    if (!item || typeof item !== "object") {
      throw new Error("AI returned an invalid subtask.");
    }

    const task = item as Record<string, unknown>;

    if (
      typeof task.title !== "string" ||
      task.title.trim().length < 3 ||
      typeof task.description !== "string" ||
      task.description.trim().length < 5 ||
      !validPriorities.includes(
        task.priority as (typeof validPriorities)[number]
      ) ||
      !Array.isArray(task.acceptanceCriteria) ||
      task.acceptanceCriteria.length === 0 ||
      !task.acceptanceCriteria.every(
        (criterion) =>
          typeof criterion === "string" &&
          criterion.trim().length > 0
      )
    ) {
      throw new Error("AI returned an invalid subtask structure.");
    }

    return {
      title: task.title.trim(),
      description: `Parent ticket: ${ticketId}\n${task.description.trim()}`,
      priority: task.priority as ProposedSubtask["priority"],
      acceptanceCriteria: task.acceptanceCriteria.map(
        (criterion) => criterion.trim()
      ),
    };
  });

  return {
    ticketId,
    summary: data.summary,
    subtasks,
  };
}

export interface AutomationTicket {
  id: string;
  title: string;
  description: string;
  priority: "Low" | "Medium" | "High";
  status: "Open" | "In Progress" | "Completed";
}

export async function listOpenHighPriorityTickets(): Promise<AutomationTicket[]> {
  const mcpClient = await connectToTicketServer();

  try {
    const result = await mcpClient.callTool({
      name: "list_tickets",
      arguments: {
        status: "Open",
        priority: "High",
      },
    });

    if (result.isError) {
      throw new Error("Unable to retrieve filtered tickets from MCP.");
    }

    const content = result.content.find(
      (item) => item.type === "text"
    );

    if (!content || content.type !== "text") {
      throw new Error("MCP returned an invalid ticket-list response.");
    }

    const parsed: unknown = JSON.parse(content.text);

    if (
      !parsed ||
      typeof parsed !== "object" ||
      !("tickets" in parsed) ||
      !Array.isArray(parsed.tickets)
    ) {
      throw new Error("MCP returned an invalid ticket list.");
    }

    return parsed.tickets as AutomationTicket[];
  } finally {
    await mcpClient.close();
  }
}

// Phase 1: Retrieve ticket and prepare a plan.
export async function prepareTaskPlan(
  ticketId: string,
  developerRequest: string,
  onActivity?: ActivityCallback
): Promise<TaskPlan> {
  publishActivity(
    onActivity,
    "agent_started",
    `Agent started analysing ${ticketId}.`,
    "in_progress"
  );

  let mcpClient;

  try {
    publishActivity(
      onActivity,
      "mcp_connecting",
      "Connecting to the development ticket MCP server.",
      "in_progress"
    );

    mcpClient = await connectToTicketServer();

    publishActivity(
      onActivity,
      "mcp_connected",
      "Connected to the development ticket MCP server.",
      "completed"
    );

    publishActivity(
      onActivity,
      "ticket_retrieval",
      `Retrieving ticket ${ticketId} using the get_ticket MCP tool.`,
      "in_progress"
    );

    const result = await mcpClient.callTool({
      name: "get_ticket",
      arguments: { ticketId },
    });

    if (result.isError) {
      throw new Error("Unable to retrieve the requested ticket.");
    }

    const ticketContent = result.content.find(
      (item) => item.type === "text"
    );

    if (!ticketContent || ticketContent.type !== "text") {
      throw new Error("Ticket server returned an invalid response.");
    }

    const ticket = JSON.parse(ticketContent.text);

    publishActivity(
      onActivity,
      "ticket_retrieved",
      `Successfully retrieved ticket ${ticketId} through MCP.`,
      "completed"
    );

    publishActivity(
      onActivity,
      "requirements_analysis",
      "Sending the ticket requirements to Gemini for analysis.",
      "in_progress"
    );

    const prompt = `
You are an experienced senior software engineer.

Analyse the following development ticket and prepare a practical
implementation plan containing subtasks.

ACTUAL TICKET:
${JSON.stringify(ticket, null, 2)}

DEVELOPER REQUEST:
${developerRequest}

RULES:
1. Use only the supplied ticket information.
2. Create between 1 and 5 practical subtasks.
3. Each subtask must have a clear title.
4. Each subtask must have a useful technical description.
5. Assign Low, Medium, or High priority.
6. Include at least one acceptance criterion per subtask.
7. Do not claim that any subtask has been created.
8. Do not invent completed work.

Return only valid JSON using this exact structure:

{
  "summary": "Short implementation summary",
  "subtasks": [
    {
      "title": "Subtask title",
      "description": "Technical implementation details",
      "priority": "High",
      "acceptanceCriteria": [
        "First acceptance criterion"
      ]
    }
  ]
}
`;

    const responseText = await generateAIResponse(prompt, {
      model: "gemini-3.5-flash-lite",
      responseMimeType: "application/json",
    });

    const parsedPlan = JSON.parse(responseText);
    const plan = validateTaskPlan(parsedPlan, ticketId);

    publishActivity(
      onActivity,
      "requirements_analysed",
      "Gemini completed the requirements analysis.",
      "completed"
    );

    publishActivity(
      onActivity,
      "plan_generated",
      `Generated ${plan.subtasks.length} proposed implementation subtasks.`,
      "completed"
    );

    publishActivity(
      onActivity,
      "approval_waiting",
      "Implementation plan is ready. Waiting for your approval.",
      "waiting"
    );

    console.log(
      `Task plan prepared with ${plan.subtasks.length} proposed subtasks.`
    );

    return plan;
  } catch (error) {
    publishActivity(
      onActivity,
      "planning_failed",
      error instanceof Error
        ? error.message
        : "Task planning failed.",
      "failed"
    );

    throw error;
  } finally {
    if (mcpClient) {
      await mcpClient.close();
      console.log("Planning MCP connection closed.");
    }
  }
}

// Prepare implementation plans for multiple matching parent tickets.
export async function prepareMultipleTaskPlans(
  tickets: AutomationTicket[],
  developerRequest: string,
  onActivity?: ActivityCallback
): Promise<MultiTicketPlan> {
  if (!Array.isArray(tickets) || tickets.length === 0) {
    throw new Error("No matching tickets were provided for planning.");
  }

  const totalMatchingTickets = tickets.length;
  const ticketsToProcess = tickets.slice(0, 5);
  const plans: TaskPlan[] = [];

  publishActivity(
    onActivity,
    "multi_ticket_planning_started",
    `Preparing plans for ${ticketsToProcess.length} matching tickets.`,
    "in_progress"
  );

  for (const ticket of ticketsToProcess) {
    if (
      !ticket ||
      typeof ticket.id !== "string" ||
      !ticket.id.trim()
    ) {
      throw new Error("A matching ticket has an invalid ID.");
    }

    publishActivity(
      onActivity,
      "parent_ticket_planning_started",
      `Preparing implementation plan for ${ticket.id}.`,
      "in_progress"
    );

    const plan = await prepareTaskPlan(
      ticket.id,
      developerRequest,
      onActivity
    );

    plans.push(plan);

    publishActivity(
      onActivity,
      "parent_ticket_planning_completed",
      `Implementation plan prepared for ${ticket.id}.`,
      "completed"
    );
  }

  publishActivity(
    onActivity,
    "multi_ticket_planning_completed",
    `Prepared ${plans.length} parent ticket plans.`,
    "completed"
  );

  return {
    totalMatchingTickets,
    plans,
  };
}

function validateApprovedSubtask(
  subtask: ProposedSubtask | undefined
): asserts subtask is ProposedSubtask {
  if (
    !subtask ||
    typeof subtask.title !== "string" ||
    subtask.title.trim().length < 3 ||
    typeof subtask.description !== "string" ||
    subtask.description.trim().length < 5 ||
    !validPriorities.includes(
      subtask.priority as (typeof validPriorities)[number]
    ) ||
    !Array.isArray(subtask.acceptanceCriteria) ||
    subtask.acceptanceCriteria.length === 0 ||
    !subtask.acceptanceCriteria.every(
      (criterion) =>
        typeof criterion === "string" &&
        criterion.trim().length > 0
    )
  ) {
    throw new Error("An approved subtask has invalid data.");
  }
}

// Single-ticket execution.
export async function executeApprovedActions(
  subtasks: ProposedSubtask[],
  onActivity?: ActivityCallback
) {
  if (
    !Array.isArray(subtasks) ||
    subtasks.length === 0 ||
    subtasks.length > 5
  ) {
    throw new Error("Invalid approved subtask list.");
  }

  publishActivity(
    onActivity,
    "approval_received",
    "Human approval received. Starting approved ticket creation.",
    "completed"
  );

  let mcpClient;

  try {
    publishActivity(
      onActivity,
      "execution_connecting",
      "Connecting to MCP to execute approved actions.",
      "in_progress"
    );

    mcpClient = await connectToTicketServer();

    publishActivity(
      onActivity,
      "execution_connected",
      "MCP execution connection established.",
      "completed"
    );

    const createdTickets = [];

    for (const [index, subtask] of subtasks.entries()) {
      validateApprovedSubtask(subtask);

      publishActivity(
        onActivity,
        "ticket_creation_started",
        `Creating ticket ${index + 1} of ${subtasks.length}: ${subtask.title}`,
        "in_progress"
      );

      const result = await mcpClient.callTool({
        name: "create_ticket",
        arguments: {
          title: subtask.title,
          description: subtask.description,
          priority: subtask.priority,
          acceptanceCriteria: subtask.acceptanceCriteria,
        },
      });

      if (result.isError) {
        throw new Error(
          `Failed to create approved subtask: ${subtask.title}`
        );
      }

      createdTickets.push(result);

      publishActivity(
        onActivity,
        "ticket_created",
        `Successfully created ticket: ${subtask.title}.`,
        "completed"
      );

      console.log(`Created approved subtask: ${subtask.title}`);
    }

    publishActivity(
      onActivity,
      "execution_completed",
      `Successfully created ${createdTickets.length} approved tickets.`,
      "completed"
    );

    return {
      success: true,
      totalCreated: createdTickets.length,
      results: createdTickets,
    };
  } catch (error) {
    publishActivity(
      onActivity,
      "execution_failed",
      error instanceof Error
        ? error.message
        : "Approved ticket execution failed.",
      "failed"
    );

    throw error;
  } finally {
    if (mcpClient) {
      await mcpClient.close();
      console.log("Execution MCP connection closed.");
    }
  }
}

// Multi-ticket execution using ONE shared MCP connection.
export async function executeApprovedMultiTicketActions(
  plans: TaskPlan[],
  onActivity?: ActivityCallback
) {
  if (
    !Array.isArray(plans) ||
    plans.length === 0 ||
    plans.length > 5
  ) {
    throw new Error("Invalid multi-ticket plan list.");
  }

  for (const plan of plans) {
    if (
      !plan ||
      typeof plan.ticketId !== "string" ||
      !plan.ticketId.trim() ||
      typeof plan.summary !== "string" ||
      !Array.isArray(plan.subtasks) ||
      plan.subtasks.length === 0 ||
      plan.subtasks.length > 5
    ) {
      throw new Error("An approved parent ticket plan is invalid.");
    }

    for (const subtask of plan.subtasks) {
      validateApprovedSubtask(subtask);
    }
  }

  const executionResults: {
    parentTicketId: string;
    summary: string;
    totalCreated: number;
    results: unknown[];
  }[] = [];

  let totalCreated = 0;
  let mcpClient;

  publishActivity(
    onActivity,
    "multi_ticket_execution_started",
    `Starting approved execution for ${plans.length} parent tickets.`,
    "in_progress"
  );

  try {
    publishActivity(
      onActivity,
      "execution_connecting",
      "Opening one MCP connection for all approved parent tickets.",
      "in_progress"
    );

    mcpClient = await connectToTicketServer();

    publishActivity(
      onActivity,
      "execution_connected",
      "Shared MCP execution connection established.",
      "completed"
    );

    for (const plan of plans) {
      publishActivity(
        onActivity,
        "parent_ticket_execution_started",
        `Executing approved subtasks for parent ticket ${plan.ticketId}.`,
        "in_progress"
      );

      const parentResults = [];

      for (const [index, subtask] of plan.subtasks.entries()) {
        validateApprovedSubtask(subtask);

        publishActivity(
          onActivity,
          "ticket_creation_started",
          `Creating subtask ${index + 1} of ${plan.subtasks.length} for ${plan.ticketId}: ${subtask.title}`,
          "in_progress"
        );

        const result = await mcpClient.callTool({
          name: "create_ticket",
          arguments: {
            title: subtask.title,
            description: subtask.description,
            priority: subtask.priority,
            acceptanceCriteria: subtask.acceptanceCriteria,
          },
        });

        if (result.isError) {
          throw new Error(
            `Failed to create approved subtask "${subtask.title}" for parent ${plan.ticketId}.`
          );
        }

        parentResults.push(result);
        totalCreated++;

        publishActivity(
          onActivity,
          "ticket_created",
          `Successfully created ticket "${subtask.title}" for parent ${plan.ticketId}.`,
          "completed"
        );

        console.log(
          `Created approved subtask for ${plan.ticketId}: ${subtask.title}`
        );
      }

      executionResults.push({
        parentTicketId: plan.ticketId,
        summary: plan.summary,
        totalCreated: parentResults.length,
        results: parentResults,
      });

      publishActivity(
        onActivity,
        "parent_ticket_execution_completed",
        `Completed ${parentResults.length} subtasks for parent ticket ${plan.ticketId}.`,
        "completed"
      );
    }

    publishActivity(
      onActivity,
      "multi_ticket_execution_completed",
      `Successfully created ${totalCreated} subtasks across ${plans.length} parent tickets.`,
      "completed"
    );

    return {
      success: true,
      totalParentTickets: plans.length,
      totalCreated,
      results: executionResults,
    };
  } catch (error) {
    publishActivity(
      onActivity,
      "multi_ticket_execution_failed",
      error instanceof Error
        ? error.message
        : "Multi-ticket execution failed.",
      "failed"
    );

    throw error;
  } finally {
    if (mcpClient) {
      await mcpClient.close();
      console.log("Shared multi-ticket MCP connection closed.");
    }
  }
}
