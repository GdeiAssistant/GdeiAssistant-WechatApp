/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Prevent new circular dependencies across mini-program modules; freeze 3 legacy auth.js <-> social-* cycles.",
      from: {},
      to: {
        circular: true,
        viaNot: "^services/(?:auth|social-realtime|social-chat-image|social-avatar)\\.js$",
      },
    },
    {
      name: "services-utils-no-ui",
      severity: "error",
      comment: "Services and shared utilities must not import pages, subpackages, or UI components.",
      from: {
        path: "^(?:services|utils)/",
      },
      to: {
        path: "^(?:pages|subpackages|components)/",
      },
    },
  ],
  options: {
    doNotFollow: {
      path: "node_modules",
    },
    exclude: {
      path: "(?:node_modules|location-regions\\.js$)",
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "default"],
    },
  },
};
