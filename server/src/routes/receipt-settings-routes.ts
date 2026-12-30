import express from "express";
import checkAuth from "../middleware/check-auth.js";
import * as controller from "../controllers/receipt-settings-controller.js";

const router = express.Router();

router.use(checkAuth);

router.get("/", controller.getReceiptSettings);
router.patch("/", controller.setReceiptSettings); // PATCH: the server's CORS allows GET, POST, PATCH, DELETE

export default router;
