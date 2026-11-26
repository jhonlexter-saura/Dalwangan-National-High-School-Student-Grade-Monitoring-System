const express = require("express");

const { requireAuthenticatedUser } = require("../middleware/authorization");
const { validateObjectId } = require("../middleware/validateObjectId");
const { lockGradebookForActivity } = require("../middleware/gradebookLock");
const {
  dataModificationLimiter,
  searchFilterLimiter,
} = require("../middleware/rateLimits");
const {
  validateCreateActivity,
  validateUpdateActivity,
} = require("../middleware/validators/activityValidation");
const controller = require("../controller/activityController");

const router = express.Router();

const validateActivityId = validateObjectId("id", "Invalid activity ID");
const validateClassId = validateObjectId("classId", "Invalid class ID");
const validateAssignmentId = validateObjectId("assignmentId", "Invalid subject assignment ID");
const validateAcademicPeriodId = validateObjectId("academicPeriodId", "Invalid academic period ID");

// Reads (order matters: specific paths before "/:id")
router.get("/", searchFilterLimiter, controller.getActivities);
router.get("/class/:classId", searchFilterLimiter, validateClassId, controller.getClassActivities);
router.get("/assignment/:assignmentId", requireAuthenticatedUser, searchFilterLimiter, validateAssignmentId, controller.getAssignmentActivities);
router.get("/class/:classId/period/:academicPeriodId", searchFilterLimiter, validateClassId, validateAcademicPeriodId, controller.getClassPeriodActivities);
router.get("/:id", searchFilterLimiter, validateActivityId, controller.getActivity);

// Writes
router.post("/", requireAuthenticatedUser, dataModificationLimiter, lockGradebookForActivity, validateCreateActivity, controller.createActivity);
router.put("/:id", requireAuthenticatedUser, dataModificationLimiter, validateActivityId, validateUpdateActivity, controller.updateActivity);
router.delete("/:id", requireAuthenticatedUser, dataModificationLimiter, validateActivityId, controller.deleteActivity);

module.exports = router;