import express from "express";
import checkAuth from "../middleware/check-auth.js";
import * as pushController from "../controllers/push-controller.js";

const router = express.Router();

router.use(checkAuth); // every push route requires a valid login

router.get("/public-key", pushController.publicKey);
router.post("/subscribe", pushController.subscribe);
router.post("/unsubscribe", pushController.unsubscribe);

export default router;
