
describe("DevTask AI - API Integration", () => {
  const API_URL = "http://localhost:4000";

  it("should verify the backend health endpoint", () => {
    cy.request({
      method: "GET",
      url: `${API_URL}/api/health`,
      timeout: 10000,
    }).then((response) => {
      expect(response.status).to.equal(200);
      expect(response.body !== undefined).to.equal(true);
    });
  });

  it("should reject approval when plan ID is missing", () => {
    cy.request({
      method: "POST",
      url: `${API_URL}/api/approve`,
      body: {},
      failOnStatusCode: false,
    }).then((response) => {
      expect(response.status).to.be.oneOf([400, 404, 422]);
    });
  });
});
