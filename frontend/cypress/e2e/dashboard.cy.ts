
describe("DevTask AI Dashboard", () => {
  beforeEach(() => {
    cy.visit("/");
  });

  it("should load the dashboard successfully", () => {
    cy.contains("AI Development Task Assistant").should("be.visible");
    cy.contains("Start a development task").should("be.visible");
  });

  it("should allow the user to enter a ticket ID", () => {
    cy.get('input[placeholder="Example: TASK-101"]')
      .clear()
      .type("TASK-102")
      .should("have.value", "TASK-102");
  });

  it("should display the Analyse button", () => {
    cy.contains("button", "Analyse Development Task")
      .should("be.visible")
      .and("be.enabled");
  });
});
