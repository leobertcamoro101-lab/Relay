import express from "express";
import checkAuth from "../middleware/check-auth.js";
import * as mutesController from "../controllers/mutes-controller.js";

const router = express.Router();

router.use(checkAuth);

router.get("/", mutesController.getMutes);
router.patch("/:room", mutesController.setMute);

export default router;
