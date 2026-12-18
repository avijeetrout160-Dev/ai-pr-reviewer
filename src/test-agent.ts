
import { prepareTaskPlan } from "./agent/agent.service.js";

async function main(): Promise<void> {
  try {
    console.log("======================================");
    console.log("AI DEVELOPMENT TASK ASSISTANT");
    console.log("======================================\n");

    const plan = await prepareTaskPlan(
      "TASK-101",
      "Analyse this ticket and prepare practical implementation subtasks."
    );

    console.log("\nPROPOSED IMPLEMENTATION PLAN");
    console.log(JSON.stringify(plan, null, 2));

    console.log("\nNo tickets were created. Awaiting approval.");

  } catch (error) {
    console.error("\nAgent execution failed:", error);
    process.exitCode = 1;
  }
}

main();
