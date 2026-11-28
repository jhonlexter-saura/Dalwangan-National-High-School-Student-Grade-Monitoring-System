const mongoose = require("mongoose");
const {
  NAME_EXTENSIONS,
  SEX_OPTIONS,
  EMAIL_REGEX,
  LRN_REGEX,
  cleanString,
  collapseSpaces,
  normalizeMobile,
  isValidName,
  isValidMiddleName,
  isValidMobile,
  validateBirthdateForRole,
  composeAddress,
} = require("../../utils/userProfile");

/** PATCH /:id/status */
function validateStudentStatusBody(req, res, next) {
  const { status } = req.body || {};
  if (!["active", "inactive"].includes(status)) {
    return res.status(400).json({ error: "Status must be active or inactive" });
  }
  req.studentStatus = status;
  next();
}

/**
 * PATCH /:id (step 1): structure + per-field format validation.
 */
function validateProfileUpdateShape(req, res, next) {
  const body = req.body;

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({ error: "A profile update is required" });
  }

  if (["role", "password", "status", "user"].some((field) => Object.hasOwn(body, field))) {
    return res.status(400).json({
      error: "Role, status, password, and account links cannot be changed here",
    });
  }

  const fieldErrors = {};

  const firstName = typeof body.firstName === "string" ? collapseSpaces(body.firstName) : undefined;
  const middleName = typeof body.middleName === "string" ? collapseSpaces(body.middleName) : undefined;
  const lastName = typeof body.lastName === "string" ? collapseSpaces(body.lastName) : undefined;
  const nameExtension = typeof body.nameExtension === "string" ? cleanString(body.nameExtension) : undefined;
  const sex = typeof body.sex === "string" ? cleanString(body.sex) : undefined;
  const birthdate = typeof body.birthdate === "string" ? cleanString(body.birthdate) : undefined;
  const contactNumber = typeof body.contactNumber === "string" ? normalizeMobile(body.contactNumber) : undefined;
  const street = typeof body.street === "string" ? collapseSpaces(body.street) : undefined;
  const barangay = typeof body.barangay === "string" ? collapseSpaces(body.barangay) : undefined;
  const city = typeof body.city === "string" ? collapseSpaces(body.city) : undefined;
  const address = typeof body.address === "string" ? collapseSpaces(body.address) : undefined;
  const lrn = typeof body.lrn === "string" ? cleanString(body.lrn) : undefined;
  const adviser = typeof body.adviser === "string" ? collapseSpaces(body.adviser) : undefined;
  const guardianName = typeof body.guardianName === "string" ? collapseSpaces(body.guardianName) : undefined;
  const guardianRelationship = typeof body.guardianRelationship === "string" ? collapseSpaces(body.guardianRelationship) : undefined;
  const guardianContact = typeof body.guardianContact === "string" ? normalizeMobile(body.guardianContact) : undefined;

  if (firstName !== undefined && firstName !== "" && !isValidName(firstName)) {
    fieldErrors.firstName = "First name must be 2–50 letters (spaces, hyphens, apostrophes, periods only).";
  }
  if (middleName !== undefined && !isValidMiddleName(middleName)) {
    fieldErrors.middleName = "Middle name must be up to 50 letters (spaces, hyphens, apostrophes, periods only).";
  }
  if (lastName !== undefined && lastName !== "" && !isValidName(lastName)) {
    fieldErrors.lastName = "Last name must be 2–50 letters (spaces, hyphens, apostrophes, periods only).";
  }
  if (nameExtension !== undefined && !NAME_EXTENSIONS.includes(nameExtension)) {
    fieldErrors.nameExtension = "Select a valid name extension.";
  }
  if (sex !== undefined && !SEX_OPTIONS.includes(sex)) {
    fieldErrors.sex = "Select Male or Female.";
  }
  if (birthdate !== undefined && birthdate !== "") {
    const birthMsg = validateBirthdateForRole(birthdate, "student");
    if (birthMsg) fieldErrors.birthdate = birthMsg;
  }
  if (contactNumber !== undefined && contactNumber !== "" && !isValidMobile(contactNumber)) {
    fieldErrors.contactNumber = "Contact number must be 11 digits starting with 09.";
  }
  if (lrn !== undefined && lrn !== "" && !LRN_REGEX.test(lrn)) {
    fieldErrors.lrn = "LRN must be strictly 12 digits.";
  }
  if (guardianName !== undefined && guardianName !== "" && !isValidName(guardianName)) {
    fieldErrors.guardianName = "Guardian name must be 2–50 letters.";
  }
  if (guardianContact !== undefined && guardianContact !== "" && !isValidMobile(guardianContact)) {
    fieldErrors.guardianContact = "Guardian contact must be 11 digits starting with 09.";
  }

  const resolvedAddress =
    street !== undefined || barangay !== undefined || city !== undefined
      ? composeAddress({ street, barangay, city }, address || "")
      : address;

  if (resolvedAddress !== undefined && resolvedAddress.length > 200) {
    fieldErrors.address = "Address cannot exceed 200 characters.";
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return res.status(400).json({ error: firstError, fieldErrors });
  }

  req.profileUpdates = {
    studentId: typeof body.studentId === "string" ? body.studentId.trim() : undefined,
    lrn,
    name: typeof body.name === "string" ? collapseSpaces(body.name) : undefined,
    firstName,
    middleName,
    lastName,
    nameExtension,
    email: typeof body.email === "string" ? body.email.trim().toLowerCase() : undefined,
    section: typeof body.section === "string" ? body.section.trim() : undefined,
    adviser,
    schoolYear: typeof body.schoolYear === "string" ? body.schoolYear.trim() : undefined,
    gradeLevel:
      body.gradeLevel === undefined || body.gradeLevel === ""
        ? undefined
        : Number(body.gradeLevel),
    birthdate,
    sex,
    contactNumber,
    street,
    barangay,
    city,
    address: resolvedAddress,
    guardianName,
    guardianRelationship,
    guardianContact,
  };
  next();
}

/**
 * PATCH /:id (step 2): pure validator for the FINAL merged profile.
 */
function validateStudentProfile(profile) {
  const { studentId, name, email, gradeLevel, section, schoolYear } = profile;

  if (!studentId || !name || !email || !section || !schoolYear) {
    return "Student ID, name, email, grade level, section, and school year are required";
  }
  if (!/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]{1,99}$/.test(collapseSpaces(name))) {
    return "Student name must be 2–100 letters (spaces, hyphens, apostrophes, periods only)";
  }
  if (!EMAIL_REGEX.test(email)) {
    return "Enter a valid email address";
  }
  if (!Number.isInteger(gradeLevel) || gradeLevel < 7 || gradeLevel > 12) {
    return "Grade level must be between 7 and 12";
  }
  return null;
}

/** POST / -> req.studentData */
function validateCreateStudentBody(req, res, next) {
  const { studentId, name, email, gradeLevel, section, schoolYear } = req.body || {};

  const normalized = {
    studentId: typeof studentId === "string" ? studentId.trim() : "",
    name: typeof name === "string" ? collapseSpaces(name) : "",
    email: typeof email === "string" ? email.trim().toLowerCase() : "",
    gradeLevel:
      gradeLevel === undefined || gradeLevel === null || gradeLevel === ""
        ? Number.NaN
        : Number(gradeLevel),
    section: typeof section === "string" ? section.trim() : "",
    schoolYear: typeof schoolYear === "string" ? schoolYear.trim() : "",
  };

  if (
    !normalized.studentId ||
    !normalized.name ||
    !normalized.email ||
    Number.isNaN(normalized.gradeLevel) ||
    !normalized.section ||
    !normalized.schoolYear
  ) {
    return res.status(400).json({ error: "All student fields are required" });
  }

  const validationMessage = validateStudentProfile(normalized);
  if (validationMessage) {
    return res.status(400).json({ error: validationMessage });
  }

  req.studentData = normalized;
  next();
}

/** POST /batch/... -> req.studentIds */
function validateStudentIdsBody(req, res, next) {
  const { studentIds } = req.body || {};
  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    return res.status(400).json({ error: "studentIds array is required" });
  }
  if (!studentIds.every((id) => mongoose.isValidObjectId(id))) {
    return res.status(400).json({ error: "All studentIds must be valid student IDs" });
  }
  req.studentIds = studentIds;
  next();
}

/** DELETE /:studentId/classes/:classId */
function validateEnrollmentIds(req, res, next) {
  const { studentId, classId } = req.params;
  if (!mongoose.isValidObjectId(studentId) || !mongoose.isValidObjectId(classId)) {
    return res.status(400).json({ error: "Invalid student or class ID" });
  }
  next();
}

module.exports = {
  validateStudentStatusBody,
  validateProfileUpdateShape,
  validateStudentProfile,
  validateCreateStudentBody,
  validateStudentIdsBody,
  validateEnrollmentIds,
};
