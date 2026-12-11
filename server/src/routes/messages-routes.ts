import express from "express";
import checkAuth from "../middleware/check-auth.js";
import * as messagesController from "../controllers/messages-controller.js";

const router = express.Router();

router.use(checkAuth); // every message route requires a valid login

router.get("/search", messagesController.searchMessages);

export default router;
