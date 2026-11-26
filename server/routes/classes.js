const express = require("express");

const { validateObjectId } = require("../middleware/validateObjectId");
const {
  dataModificationLimiter,
  searchFilterLimiter,
} = require("../middleware/rateLimits");
const {
  validateTeacherClassBody,
  validateClassBody,
  validateClassUpdateBody,
} = require("../middleware/validators/classValidation");
const controller = require("../controller/classController");

const router = express.Router();

const validateClassId = validateObjectId("id", "Invalid class ID");
const validateTeacherUserId = validateObjectId("userId", "Invalid teacher user ID");

// Reads (specific paths before "/:id")
router.get("/", searchFilterLimiter, controller.getClasses);
router.get("/teacher/:userId", searchFilterLimiter, validateTeacherUserId, controller.getTeacherClasses);
router.get("/:id", searchFilterLimiter, validateClassId, controller.getClass);

// Writes
router.post("/teacher/:userId", dataModificationLimiter, validateTeacherUserId, validateTeacherClassBody, controller.createTeacherClass);
router.post("/", dataModificationLimiter, validateClassBody, controller.createClass);
router.put("/:id", dataModificationLimiter, validateClassId, validateClassUpdateBody, controller.updateClass);
router.delete("/:id", dataModificationLimiter, validateClassId, controller.deleteClass);

module.exports = router;