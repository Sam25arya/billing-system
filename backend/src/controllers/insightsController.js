const {
  getRuleBasedAnalytics,
  generateAiRecommendations
} = require("../services/insightsService");
const { getClientIp, logAudit } = require("../utils/auditLogger");

/**
 * GET /api/insights/analytics (Admin only)
 * Returns deterministic SQL rule-based retail metrics.
 */
async function getAnalytics(req, res, next) {
  try {
    const analytics = await getRuleBasedAnalytics();
    return res.status(200).json({
      success: true,
      analytics
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/insights/ai-recommendations (Admin only)
 * Calls Gemini API (when configured) to synthesize AI recommendations.
 */
async function createAiRecommendations(req, res, next) {
  try {
    const result = await generateAiRecommendations();

    if (result.isAiGenerated) {
      await logAudit({
        userId: req.user.id,
        actorEmail: req.user.email,
        action: "AI_INSIGHTS_GENERATED",
        entityType: "insights",
        details: {
          model: result.model,
          recommendationCount: result.recommendations.length
        },
        ipAddress: getClientIp(req),
        status: "success"
      });
    }

    return res.status(200).json({
      success: true,
      result
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAnalytics,
  createAiRecommendations
};
