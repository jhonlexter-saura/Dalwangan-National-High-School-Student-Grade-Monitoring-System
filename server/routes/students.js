const express = require("express");

const { requireAdmin } = require("../middleware/authorization");
const { validateObjectId } = require("../middleware/validateObjectId");
const {
  accountManagementLimiter,
  dataModificationLimiter,
  searchFilterLimiter,
} = require("../middleware/rateLimits");
const {
  validateStudentStatusBody,
  validateProfileUpdateShape,
  validateCreateStudentBody,
  validateStudentIdsBody,
  validateEnrollmentIds,
} = require("../middleware/validators/studentValidation");
const controller = require("../controller/studentController");

const router = express.Router();

const validateStudentId = validateObjectId("id", "Invalid student ID");
const validateClassId = validateObjectId("classId", "Invalid class ID");
const validateTeacherUserId = validateObjectId("userId", "Invalid teacher user ID");

// Reads
router.get("/", searchFilterLimiter, controller.getStudents);
router.get("/:id", searchFilterLimiter, validateStudentId, controller.getStudent);

// Student records
router.patch("/:id/status", requireAdmin, dataModificationLimiter, validateStudentId, validateStudentStatusBody, controller.updateStudentStatus);
router.patch("/:id", requireAdmin, dataModificationLimiter, validateProfileUpdateShape, validateStudentId, controller.updateStudentProfile);
router.post("/", accountManagementLimiter, validateCreateStudentBody, controller.createStudent);

// Class enrollment.
// The "/batch/..." routes MUST stay above "/:studentId/classes/:classId",
// otherwise "batch" would be treated as a student ID.
router.post("/batch/classes/:classId/teacher/:userId", dataModificationLimiter, validateClassId, validateTeacherUserId, validateStudentIdsBody, controller.batchAddToClassByTeacher);
router.post("/batch/classes/:classId", dataModificationLimiter, validateClassId, validateStudentIdsBody, controller.batchAddToClass);
router.post("/:studentId/classes/:classId", dataModificationLimiter, validateEnrollmentIds, controller.addStudentToClass);
router.post("/:studentId/classes/:classId/teacher/:userId", dataModificationLimiter, validateEnrollmentIds, validateTeacherUserId, controller.teacherAddStudentToClass);
router.delete("/:studentId/classes/:classId", requireAdmin, dataModificationLimiter, validateEnrollmentIds, controller.removeStudentFromClass);

module.exports = router;