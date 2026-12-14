/**
 * Centralized 404 and Error Handling Middleware
 * Ensures every API failure returns a consistent JSON structure.
 */

function notFoundHandler(req, res, next) {
  if (req.path.startsWith("/api")) {
    return res.status(404).json({
      success: false,
      message: `API route not found: ${req.method} ${req.originalUrl}`
    });
  }
  return next();
}

function errorHandler(err, req, res, next) {
  const statusCode = err.statusCode || 500;
  const response = {
    success: false,
    message: err.message || "Internal server error"
  };

  if (process.env.NODE_ENV === "development" && err.stack) {
    response.stack = err.stack;
  }

  console.error(`[Error ${statusCode}] ${req.method} ${req.originalUrl}:`, err.message);
  res.status(statusCode).json(response);
}

module.exports = {
  notFoundHandler,
  errorHandler
};
