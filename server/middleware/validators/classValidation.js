const isText = (value) => typeof value === "string" && value.trim() !== "";
const VALID_COMPONENT_KEYS = new Set(["written_work", "performance_task", "assessment"]);
const isValidGradeLevel = (value) => {
  const num = Number(value);
  return Number.isInteger(num) && num >= 7 && num <= 12;
};

// Pure helper (unchanged logic): returns null when percentages don't total 100.
function normalizeGradingSystem(gradingSystem) {
  const normalizedGradingSystem = gradingSystem?.enabled
    ? {
        enabled: true,
        components: Array.isArray(gradingSystem.components)
          ? gradingSystem.components
          : [],
      }
    : {
        enabled: false,
        components: [],
      };

  if (normalizedGradingSystem.enabled) {
    const validComponents = normalizedGradingSystem.components.every(
      (component) =>
        VALID_COMPONENT_KEYS.has(component?.key) &&
        isText(component?.name) &&
        Number.isFinite(Number(component?.percentage)) &&
        Number(component.percentage) >= 0 &&
        Number(component.percentage) <= 100
    );
    if (!validComponents) {
      return null;
    }

    const totalPercentage = normalizedGradingSystem.components.reduce(
      (sum, component) => sum + Number(component?.percentage || 0),
      0
    );

    if (totalPercentage !== 100) {
      return null;
    }
  }

  return normalizedGradingSystem;
}

// Shared by both create routes. Returns cleaned fields, or null if something is missing.
function readClassFields(body) {
  const { name, section, gradeLevel, schoolYear } = body || {};
  if (!isText(name) || !isText(section) || gradeLevel === undefined || gradeLevel === null || gradeLevel === "" || !isText(schoolYear)) {
    return null;
  }
  return {
    name: name.trim(),
    section: section.trim(),
    gradeLevel: Number(gradeLevel),
    schoolYear: schoolYear.trim(),
  };
}

/** POST /teacher/:userId -> req.classData */
function validateTeacherClassBody(req, res, next) {
  const fields = readClassFields(req.body);
  if (!fields) {
    return res.status(400).json({
      error: "Name, section, grade level, and school year are required",
    });
  }
  if (!isValidGradeLevel(fields.gradeLevel)) {
    return res.status(400).json({ error: "Grade level must be between 7 and 12" });
  }

  const gradingSystem = normalizeGradingSystem(req.body.gradingSystem);
  if (!gradingSystem) {
    return res.status(400).json({ error: "Grading percentages must total 100%" });
  }

  req.classData = { ...fields, gradingSystem };
  next();
}

/** POST / -> req.classData (includes optional teacherUserId) */
function validateClassBody(req, res, next) {
  const fields = readClassFields(req.body);
  if (!fields) {
    return res.status(400).json({
      error: "Class name, section, grade level, and school year are required",
    });
  }
  if (!isValidGradeLevel(fields.gradeLevel)) {
    return res.status(400).json({ error: "Grade level must be between 7 and 12" });
  }

  const teacherId = req.body.teacher;
  if (teacherId && !/^[a-f\d]{24}$/i.test(String(teacherId))) {
    return res.status(400).json({ error: "Invalid teacher" });
  }

  const gradingSystem = normalizeGradingSystem(req.body.gradingSystem);
  if (!gradingSystem) {
    return res.status(400).json({ error: "Grading percentages must total 100%" });
  }

  req.classData = { ...fields, gradingSystem, teacherUserId: teacherId || null };
  next();
}

/** PUT /:id -> req.classUpdates (only the fields that were sent) */
function validateClassUpdateBody(req, res, next) {
  const { name, section, gradeLevel, schoolYear } = req.body || {};
  const updates = {};

  for (const [key, value] of Object.entries({ name, section, schoolYear })) {
    if (value === undefined) continue;
    if (typeof value !== "string") {
      return res
        .status(400)
        .json({ error: "Name, section, and school year must be text" });
    }
    if (!value.trim()) continue;
    updates[key] = value.trim();
  }
  if (gradeLevel !== undefined && gradeLevel !== null && gradeLevel !== "") {
    if (!isValidGradeLevel(gradeLevel)) {
      return res.status(400).json({ error: "Grade level must be between 7 and 12" });
    }
    updates.gradeLevel = Number(gradeLevel);
  }

  req.classUpdates = updates;
  next();
}

module.exports = {
  normalizeGradingSystem,
  validateTeacherClassBody,
  validateClassBody,
  validateClassUpdateBody,
};