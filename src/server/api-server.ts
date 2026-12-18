
import "dotenv/config";
import express from "express";
import cors from "cors";
import { randomUUID } from "node:crypto";

import { orchestrateDeveloperRequest } from "../agent/agent-orchestrator.service.js";

import {
  prepareTaskPlan,
  executeApprovedActions,
  executeApprovedMultiTicketActions,
  type TaskPlan,
  type MultiTicketPlan,
  type AgentActivityEvent,
} from "../agent/agent.service.js";

import { inspectWorkspace } from "../agent/workspace-inspection.service.js";

import {
  generateCodeChangeProposal,
  type CodeChangeProposal,
} from "../agent/code-change-proposal.service.js";

import {
  applyApprovedCodeProposal,
  rollbackAppliedCodeProposal,
} from "../agent/code-application.service.js";

import {
  analyseValidationFailures,
} from "../agent/self-correction.service.js";

import {
  runValidationSuite,
  type ValidationReport,
} from "../agent/validation-runner.service.js";

const app = express();
const PORT = 4000;

const pendingPlans = new Map<string, TaskPlan | MultiTicketPlan>();
const activityLogs = new Map<string, AgentActivityEvent[]>();

const pendingCodeProposals = new Map<string, CodeChangeProposal>();
const applyingCodeProposals = new Set<string>();

let isValidationRunning = false;
let latestValidationReport: ValidationReport | null = null;

app.use(
  cors({
    origin: "http://localhost:3000",
  }),
);

app.use(express.json({ limit: "2mb" }));

function recordActivity(
  planId: string,
  activity: AgentActivityEvent,
) {
  const existing = activityLogs.get(planId) ?? [];
  existing.push(activity);
  activityLogs.set(planId, existing);

  console.log(`[Agent Activity] ${activity.message}`);
}

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    status: "online",
    service: "AI Development Task Assistant",
  });
});

// Retrieve activity events
app.get("/api/activity/:planId", (req, res) => {
  const { planId } = req.params;
  const activities = activityLogs.get(planId);

  if (!activities) {
    res.status(404).json({
      success: false,
      error: "Activity log not found.",
    });
    return;
  }

  res.json({
    success: true,
    planId,
    activities,
  });
});

// Prepare a single-ticket implementation plan
app.post("/api/plan", async (req, res) => {
  const { ticketId, request } = req.body;

  if (
    typeof ticketId !== "string" ||
    typeof request !== "string" ||
    !ticketId.trim() ||
    !request.trim()
  ) {
    res.status(400).json({
      success: false,
      error: "Ticket ID and request are required.",
    });
    return;
  }

  const planId = randomUUID();
  activityLogs.set(planId, []);

  const onActivity = (activity: AgentActivityEvent) => {
    recordActivity(planId, activity);
  };

  try {
    const plan = await prepareTaskPlan(
      ticketId.trim(),
      request.trim(),
      onActivity,
    );

    pendingPlans.set(planId, plan);

    res.json({
      success: true,
      planId,
      plan,
      approvalRequired: true,
    });
  } catch (error) {
    console.error("Plan preparation failed:", error);

    res.status(500).json({
      success: false,
      planId,
      error: "Unable to prepare the implementation plan.",
    });
  }
});

// Intelligent Agent Orchestration
app.post("/api/agent/execute", async (req, res) => {
  const { request } = req.body;

  if (typeof request !== "string" || !request.trim()) {
    res.status(400).json({
      success: false,
      error: "A developer request is required.",
    });
    return;
  }

  try {
    console.log("[API] Starting intelligent agent orchestration.");

    const orchestration = await orchestrateDeveloperRequest(
      request.trim(),
    );

    let pendingPlanId: string | null = null;
    let pendingProposalId: string | null = null;

    if (
      orchestration.decision.intent === "ticket" ||
      orchestration.decision.intent === "ticket_automation"
    ) {
      const planId = randomUUID();
      pendingPlanId = planId;

      pendingPlans.set(
        planId,
        orchestration.result as TaskPlan | MultiTicketPlan,
      );

      activityLogs.set(planId, []);
    }

    if (orchestration.decision.intent === "code_proposal") {
      const proposal = orchestration.result as CodeChangeProposal;

      pendingCodeProposals.set(
        proposal.proposalId,
        proposal,
      );

      pendingProposalId = proposal.proposalId;
    }

    res.json({
      success: true,
      message: "Agent orchestration completed.",
      decision: orchestration.decision,
      result: orchestration.result,
      approvalRequired: orchestration.approvalRequired,
      pendingPlanId,
      pendingProposalId,
    });
  } catch (error) {
    console.error("[API] Agent orchestration failed:", error);

    res.status(500).json({
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Agent orchestration failed.",
    });
  }
});

// Execute a single-ticket or multi-ticket plan after approval
app.post("/api/approve", async (req, res) => {
  const { planId } = req.body;

  if (typeof planId !== "string" || !planId.trim()) {
    res.status(400).json({
      success: false,
      error: "A valid plan ID is required.",
    });
    return;
  }

  const plan = pendingPlans.get(planId);

  if (!plan) {
    res.status(404).json({
      success: false,
      error: "Plan not found, expired, or already processed.",
    });
    return;
  }

  // Consume the pending plan to prevent duplicate approval.
  pendingPlans.delete(planId);

  const onActivity = (activity: AgentActivityEvent) => {
    recordActivity(planId, activity);
  };

  try {
    // TypeScript-safe single-ticket detection
    if ("subtasks" in plan) {
      const result = await executeApprovedActions(
        plan.subtasks,
        onActivity,
      );

      res.json({
        success: true,
        message: "Approved subtasks executed successfully.",
        ticketId: plan.ticketId,
        result,
      });

      return;
    }

    // Multi-ticket execution
    const result = await executeApprovedMultiTicketActions(
      plan.plans,
      onActivity,
    );

    res.json({
      success: true,
      message: "All approved parent ticket plans executed successfully.",
      totalMatchingTickets: plan.totalMatchingTickets,
      result,
    });
  } catch (error) {
    console.error("Approved execution failed:", error);

    res.status(500).json({
      success: false,
      error: "Unable to execute the approved actions.",
    });
  }
});

// Reject a pending ticket plan
app.post("/api/reject", (req, res) => {
  const { planId } = req.body;

  if (typeof planId !== "string" || !planId.trim()) {
    res.status(400).json({
      success: false,
      error: "A valid plan ID is required.",
    });
    return;
  }

  if (!pendingPlans.has(planId)) {
    res.status(404).json({
      success: false,
      error: "Plan not found or already processed.",
    });
    return;
  }

  pendingPlans.delete(planId);

  res.json({
    success: true,
    message: "Plan rejected. No tickets were created.",
  });
});

// Inspect the project using Workspace MCP and Gemini
app.post("/api/workspace/inspect", async (_req, res) => {
  try {
    console.log("Starting AI workspace inspection...");

    const result = await inspectWorkspace();

    res.json({
      success: true,
      message: "Project inspection completed successfully.",
      result,
    });
  } catch (error) {
    console.error("Workspace inspection failed:", error);

    res.status(500).json({
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to inspect the project workspace.",
    });
  }
});

// Generate a code change proposal without modifying files
app.post("/api/code/propose", async (req, res) => {
  const { request } = req.body;

  if (
    typeof request !== "string" ||
    !request.trim()
  ) {
    res.status(400).json({
      success: false,
      error: "A development request is required.",
    });
    return;
  }

  try {
    console.log("Starting AI code change proposal...");

    const proposal = await generateCodeChangeProposal(
      request.trim(),
    );

    pendingCodeProposals.set(
      proposal.proposalId,
      proposal,
    );

    console.log(
      `Code proposal generated: ${proposal.proposalId}`,
    );

    res.json({
      success: true,
      message: "Code change proposal generated successfully.",
      proposal,
      approvalRequired: true,
      filesModified: false,
    });
  } catch (error) {
    console.error("Code proposal generation failed:", error);

    res.status(500).json({
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to generate a code change proposal.",
    });
  }
});

// Retrieve a pending code proposal
app.get("/api/code/proposal/:proposalId", (req, res) => {
  const { proposalId } = req.params;

  const proposal = pendingCodeProposals.get(proposalId);

  if (!proposal) {
    res.status(404).json({
      success: false,
      error: "Code proposal not found or already processed.",
    });
    return;
  }

  res.json({
    success: true,
    proposal,
    approvalRequired: true,
    filesModified: false,
  });
});

// Apply a code proposal after explicit human approval
app.post("/api/code/apply", async (req, res) => {
  const { proposalId, approvalConfirmed } = req.body;

  if (
    typeof proposalId !== "string" ||
    !proposalId.trim()
  ) {
    res.status(400).json({
      success: false,
      error: "A valid proposal ID is required.",
    });
    return;
  }

  if (approvalConfirmed !== true) {
    res.status(400).json({
      success: false,
      error: "Explicit approval is required before applying code changes.",
    });
    return;
  }

  const proposal = pendingCodeProposals.get(proposalId);

  if (!proposal) {
    res.status(404).json({
      success: false,
      error: "Code proposal not found or already processed.",
    });
    return;
  }

  if (applyingCodeProposals.has(proposalId)) {
    res.status(409).json({
      success: false,
      error: "This proposal is already being applied.",
    });
    return;
  }

  applyingCodeProposals.add(proposalId);

  try {
    console.log(`Applying approved code proposal: ${proposalId}`);

    const result = await applyApprovedCodeProposal(proposal);

    pendingCodeProposals.delete(proposalId);

    console.log(
      `Code proposal applied successfully: ${proposalId}`,
    );

    res.json({
      success: true,
      message: "Approved code changes applied successfully.",
      result,
      filesModified: true,
    });
  } catch (error) {
    console.error("Code application failed:", error);

    res.status(500).json({
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to apply the approved code changes.",
      filesModified: false,
    });
  } finally {
    applyingCodeProposals.delete(proposalId);
  }
});

// Roll back a previously applied code proposal after explicit user action
app.post("/api/code/rollback", async (req, res) => {
  const { proposalId } = req.body;

  if (
    typeof proposalId !== "string" ||
    !proposalId.trim()
  ) {
    res.status(400).json({
      success: false,
      error: "A valid proposal ID is required.",
    });
    return;
  }

  if (applyingCodeProposals.has(proposalId)) {
    res.status(409).json({
      success: false,
      error: "This proposal is currently being processed.",
    });
    return;
  }

  applyingCodeProposals.add(proposalId);

  try {
    console.log(`Rolling back code proposal: ${proposalId}`);

    const result = await rollbackAppliedCodeProposal(proposalId);

    console.log(`Code proposal rolled back: ${proposalId}`);

    res.json({
      success: true,
      message: result.message,
      result,
      filesModified: true,
    });
  } catch (error) {
    console.error("Code rollback failed:", error);

    res.status(500).json({
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to roll back the code proposal.",
    });
  } finally {
    applyingCodeProposals.delete(proposalId);
  }
});

// Reject a code proposal
app.post("/api/code/reject", (req, res) => {
  const { proposalId } = req.body;

  if (
    typeof proposalId !== "string" ||
    !proposalId.trim()
  ) {
    res.status(400).json({
      success: false,
      error: "A valid proposal ID is required.",
    });
    return;
  }

  if (applyingCodeProposals.has(proposalId)) {
    res.status(409).json({
      success: false,
      error: "This proposal is currently being applied.",
    });
    return;
  }

  if (!pendingCodeProposals.has(proposalId)) {
    res.status(404).json({
      success: false,
      error: "Code proposal not found or already processed.",
    });
    return;
  }

  pendingCodeProposals.delete(proposalId);

  res.json({
    success: true,
    message: "Code proposal rejected. No project files were modified.",
    filesModified: false,
  });
});

// Run the predefined automated validation pipeline
app.post("/api/validation/run", async (_req, res) => {
  if (isValidationRunning) {
    res.status(409).json({
      success: false,
      error: "A validation pipeline is already running.",
    });
    return;
  }

  isValidationRunning = true;

  console.log("Starting automated validation pipeline...");

  try {
    const report = await runValidationSuite((result) => {
      console.log(
        `[Validation] ${result.name}: ${result.status} (${result.durationMs}ms)`,
      );
    });

    latestValidationReport = report;

    console.log(
      `Validation completed. Passed: ${report.summary.passed}, Failed: ${report.summary.failed}, Skipped: ${report.summary.skipped}, Timed out: ${report.summary.timedOut}`,
    );

    res.status(report.success ? 200 : 422).json({
      success: report.success,
      message: report.success
        ? "All validation checks passed."
        : "Validation completed with failures or skipped checks.",
      report,
    });
  } catch (error) {
    console.error("Validation pipeline failed:", error);

    res.status(500).json({
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to execute the validation pipeline.",
    });
  } finally {
    isValidationRunning = false;
  }
});

// Analyse validation failures and generate a corrective proposal
app.post("/api/validation/analyse", async (_req, res) => {
  if (isValidationRunning) {
    res.status(409).json({
      success: false,
      error: "Validation is currently running. Please wait.",
    });
    return;
  }

  if (!latestValidationReport) {
    res.status(400).json({
      success: false,
      error: "Run validation before requesting AI failure analysis.",
    });
    return;
  }

  if (latestValidationReport.success) {
    res.status(400).json({
      success: false,
      error: "All validation checks passed. No correction is required.",
    });
    return;
  }

  try {
    console.log("Starting AI validation failure analysis...");

    const result = await analyseValidationFailures(
      latestValidationReport,
    );

    pendingCodeProposals.set(
      result.proposal.proposalId,
      result.proposal,
    );

    console.log(
      `AI corrective proposal generated: ${result.proposal.proposalId}`,
    );

    res.json({
      success: true,
      message: "AI failure analysis and corrective proposal generated.",
      analysis: result.analysis,
      proposal: result.proposal,
      approvalRequired: true,
      filesModified: false,
    });
  } catch (error) {
    console.error("AI failure analysis failed:", error);

    res.status(500).json({
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to analyse validation failures.",
      filesModified: false,
    });
  }
});

// Start backend server
app.listen(PORT, () => {
  console.log(`Backend API running at http://localhost:${PORT}`);
});
