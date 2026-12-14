import express from "express";
import checkAuth from "../middleware/check-auth.js";
import * as roomsController from "../controllers/rooms-controller.js";

const router = express.Router();

router.use(checkAuth); // every room route requires a valid login

router.get("/", roomsController.getRooms);
router.post("/", roomsController.createRoom);
router.delete("/:id", roomsController.deleteRoom);

export default router;
