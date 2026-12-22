
import { Router } from "express";
import { createEvalActors } from "../controllers/eval.controller.js";

const router = Router();

router.post("/actors", createEvalActors);

export default router;
