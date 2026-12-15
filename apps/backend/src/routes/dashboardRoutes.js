import { Router } from "express";
import { loadDashboard } from "../services/dashboardSummary.js";

export const dashboardRouter = Router();

dashboardRouter.get("/summary", async (req, res) => {
  const result = await loadDashboard(req.user, req.query);
  if (!result.ok) {
    return res.status(result.status).json({ message: result.message });
  }

  return res.json(result.body);
});
