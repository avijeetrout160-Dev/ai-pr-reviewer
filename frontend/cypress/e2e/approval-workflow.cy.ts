
describe("DevTask AI - Approval Workflow", () => {
  const API_URL = "http://localhost:4000";

  const mockPlan = {
    ticketId: "TASK-101",
    summary: "Implement the user login feature.",
    subtasks: [
      {
        title: "Create Login Page UI",
        description: "Build the login page with email and password fields.",
        priority: "High",
        acceptanceCriteria: ["User can enter email and password"],
      },
      {
        title: "Implement Form Validation",
        description: "Validate required login fields.",
        priority: "Medium",
        acceptanceCriteria: ["Validate required fields"],
      },
    ],
  };

  const mockApprovalResponse = {
    success: true,
    message: "Approved subtasks executed successfully.",
    result: {
      results: [
        {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                ticket: {
                  id: "TASK-201",
                  title: "Create Login Page UI",
                  description: "Build the login page.",
                  priority: "High",
                  status: "Open",
                },
              }),
            },
          ],
        },
        {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                ticket: {
                  id: "TASK-202",
                  title: "Implement Form Validation",
                  description: "Validate login fields.",
                  priority: "Medium",
                  status: "Open",
                },
              }),
            },
          ],
        },
      ],
    },
  };

  function enterDashboard() {
    cy.visit("/");
    cy.get("#ticket-id").should("have.value", "TASK-101");
    cy.get("#ticket-request").should("be.visible");

    // Temporary diagnostic: allow Next.js React hydration to finish.
    cy.wait(2000);
  }

  function clickAnalyseButton() {
    cy.contains("button", "Analyse Development Task")
      .scrollIntoView()
      .should("be.visible")
      .and("be.enabled")
      .click();
  }

  it("should generate and display an AI implementation plan", () => {
    cy.intercept("POST", `${API_URL}/api/plan`, {
      statusCode: 200,
      body: {
        success: true,
        planId: "test-plan-101",
        plan: mockPlan,
        approvalRequired: true,
      },
    }).as("generatePlan");

    enterDashboard();
    clickAnalyseButton();

    cy.wait("@generatePlan").then((interception) => {
      expect(interception.request.body.ticketId).to.equal("TASK-101");
    });

    cy.contains("Proposed Implementation Plan").should("be.visible");
    cy.contains("Create Login Page UI").should("be.visible");
    cy.contains("Implement Form Validation").should("be.visible");
    cy.contains("Waiting for sign-off").should("be.visible");
  });

  it("should create tickets after user approval", () => {
    cy.intercept("POST", `${API_URL}/api/plan`, {
      statusCode: 200,
      body: {
        success: true,
        planId: "test-plan-102",
        plan: mockPlan,
        approvalRequired: true,
      },
    }).as("generatePlan");

    cy.intercept("POST", `${API_URL}/api/approve`, {
      statusCode: 200,
      body: mockApprovalResponse,
    }).as("approvePlan");

    enterDashboard();
    clickAnalyseButton();

    cy.wait("@generatePlan");

    cy.contains("button", "Approve & Create Tickets")
      .should("be.visible")
      .click();

    cy.wait("@approvePlan").then((interception) => {
      expect(interception.request.body.planId).to.equal("test-plan-102");
    });

    cy.contains("Successfully Created Tickets (2)").should("be.visible");
    cy.contains("TASK-201").should("be.visible");
    cy.contains("TASK-202").should("be.visible");
    cy.contains("Approved subtasks executed successfully.").should(
      "be.visible"
    );
  });

  it("should reject the plan without creating tickets", () => {
    cy.intercept("POST", `${API_URL}/api/plan`, {
      statusCode: 200,
      body: {
        success: true,
        planId: "test-plan-103",
        plan: mockPlan,
        approvalRequired: true,
      },
    }).as("generatePlan");

    cy.intercept("POST", `${API_URL}/api/reject`, {
      statusCode: 200,
      body: {
        success: true,
        message: "Plan rejected. No tickets were created.",
      },
    }).as("rejectPlan");

    enterDashboard();
    clickAnalyseButton();

    cy.wait("@generatePlan");

    cy.contains("button", "Reject Plan")
      .should("be.visible")
      .click();

    cy.wait("@rejectPlan").then((interception) => {
      expect(interception.request.body.planId).to.equal("test-plan-103");
    });

    cy.contains("Plan rejected. No tickets were created.").should(
      "be.visible"
    );
    cy.contains("Proposed Implementation Plan").should("not.exist");
  });

  it("should display an error when AI planning fails", () => {
    cy.intercept("POST", `${API_URL}/api/plan`, {
      statusCode: 500,
      body: {
        success: false,
        error: "Unable to prepare the implementation plan.",
      },
    }).as("planError");

    enterDashboard();
    clickAnalyseButton();

    cy.wait("@planError");

    cy.contains(
      "Error: Unable to prepare the implementation plan."
    ).should("be.visible");
  });
});
