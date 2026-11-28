const {
  NAME_FIELDS,
  ADDRESS_FIELDS,
  GUARDIAN_FIELDS,
  EMPLOYMENT_FIELDS,
  PROFILE_FIELDS,
  STUDENT_SELF_EDITABLE_FIELDS,
  STAFF_SELF_EDITABLE_FIELDS,
  NAME_EXTENSIONS,
  SEX_OPTIONS,
  EMAIL_REGEX,
  LRN_REGEX,
  ISO_DATE_REGEX,
  cleanString,
  collapseSpaces,
  normalizeMobile,
  isValidName,
  isValidMiddleName,
  isValidMobile,
  validateBirthdateForRole,
  composeAddress,
} = require("../../utils/userProfile");

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALWAYS_LOCKED_SELF_FIELDS = [
  "userId",
  "_id",
  "email",
  "role",
  "status",
  "password",
  "photoUrl",
  "employeeId",
  "position",
  "department",
  "dateHired",
  "subjectsTaught",
  "advisorySection",
  "studentId",
  "lrn",
  "gradeLevel",
  "section",
  "adviser",
  "schoolYear",
];
const STUDENT_LOCKED_SELF_FIELDS = [
  "firstName",
  "middleName",
  "lastName",
  "nameExtension",
  "name",
  "birthdate",
  "sex",
];

/* ---------- shared helper ---------- */

function readValidatedProfileFields(body, fields, role, { requireNames = false } = {}) {
  const updates = {};
  const fieldErrors = {};

  for (const field of fields) {
    if (!Object.hasOwn(body, field)) continue;

    if (field === "subjectsTaught") {
      if (!Array.isArray(body[field]) || body[field].some((item) => typeof item !== "string")) {
        fieldErrors.subjectsTaught = "Subjects taught must be a list of strings.";
        continue;
      }
      updates.subjectsTaught = body[field].map(collapseSpaces).filter(Boolean).slice(0, 30);
      continue;
    }

    if (typeof body[field] !== "string") {
      fieldErrors[field] = `${field} must be a string.`;
      continue;
    }

    const raw = body[field];

    if (field === "firstName" || field === "lastName") {
      const cleaned = collapseSpaces(raw);
      if (!cleaned) {
        if (requireNames) {
          fieldErrors[field] = `${field === "firstName" ? "First name" : "Last name"} is required.`;
        } else {
          updates[field] = "";
        }
      } else if (!isValidName(cleaned)) {
        fieldErrors[field] =
          "Must be 2–50 characters using letters, spaces, hyphens, apostrophes, or periods only.";
      } else {
        updates[field] = cleaned;
      }
      continue;
    }

    if (field === "middleName") {
      const cleaned = collapseSpaces(raw);
      if (cleaned && !isValidMiddleName(cleaned)) {
        fieldErrors.middleName =
          "Must be up to 50 characters using letters, spaces, hyphens, apostrophes, or periods only.";
      } else {
        updates.middleName = cleaned;
      }
      continue;
    }

    if (field === "nameExtension") {
      const cleaned = cleanString(raw);
      if (!NAME_EXTENSIONS.includes(cleaned)) {
        fieldErrors.nameExtension = "Select a valid name extension.";
      } else {
        updates.nameExtension = cleaned;
      }
      continue;
    }

    if (field === "sex") {
      const cleaned = cleanString(raw);
      if (!SEX_OPTIONS.includes(cleaned)) {
        fieldErrors.sex = "Select Male or Female.";
      } else {
        updates.sex = cleaned;
      }
      continue;
    }

    if (field === "birthdate") {
      const cleaned = cleanString(raw);
      if (cleaned) {
        const msg = validateBirthdateForRole(cleaned, role);
        if (msg) {
          fieldErrors.birthdate = msg;
          continue;
        }
      }
      updates.birthdate = cleaned;
      continue;
    }

    if (field === "contactNumber" || field === "guardianContact") {
      const normalized = normalizeMobile(raw);
      if (normalized && !isValidMobile(normalized)) {
        fieldErrors[field] = "Must be an 11-digit mobile number starting with 09.";
      } else {
        updates[field] = normalized;
      }
      continue;
    }

    if (field === "guardianName") {
      const cleaned = collapseSpaces(raw);
      if (cleaned && !isValidName(cleaned)) {
        fieldErrors.guardianName =
          "Must be 2–50 characters using letters, spaces, hyphens, apostrophes, or periods only.";
      } else {
        updates.guardianName = cleaned;
      }
      continue;
    }

    if (field === "guardianRelationship") {
      const cleaned = collapseSpaces(raw);
      if (cleaned && (cleaned.length < 2 || cleaned.length > 50 || !/^[A-Za-zÀ-ÿ .'-]+$/.test(cleaned))) {
        fieldErrors.guardianRelationship = "Enter a valid relationship (2–50 letters).";
      } else {
        updates.guardianRelationship = cleaned;
      }
      continue;
    }

    if (field === "address") {
      const cleaned = collapseSpaces(raw);
      if (cleaned.length > 200) {
        fieldErrors.address = "Address cannot exceed 200 characters.";
      } else {
        updates.address = cleaned;
      }
      continue;
    }

    if (ADDRESS_FIELDS.includes(field)) {
      const cleaned = collapseSpaces(raw);
      if (cleaned.length > 80) {
        fieldErrors[field] = "Cannot exceed 80 characters.";
      } else {
        updates[field] = cleaned;
      }
      continue;
    }

    if (field === "dateHired") {
      const cleaned = cleanString(raw);
      if (cleaned && !ISO_DATE_REGEX.test(cleaned)) {
        fieldErrors.dateHired = "Enter a valid date (YYYY-MM-DD).";
      } else {
        updates.dateHired = cleaned;
      }
      continue;
    }

    if (field === "name") {
      const cleaned = collapseSpaces(raw);
      if (!cleaned || !/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]{1,99}$/.test(cleaned)) {
        fieldErrors.name = "Name must be 2–100 letters (spaces, hyphens, apostrophes, periods only).";
      } else {
        updates.name = cleaned;
      }
      continue;
    }

    const cleaned = collapseSpaces(raw);
    if (cleaned.length > 100) {
      fieldErrors[field] = "Cannot exceed 100 characters.";
    } else {
      updates[field] = cleaned;
    }
  }

  // Check combined address length if structured address fields were sent
  if (ADDRESS_FIELDS.some((f) => Object.hasOwn(updates, f))) {
    const composed = composeAddress(updates, updates.address || "");
    if (composed.length > 200) {
      fieldErrors.address = "Combined address cannot exceed 200 characters.";
    } else if (composed || Object.hasOwn(body, "street") || Object.hasOwn(body, "barangay") || Object.hasOwn(body, "city")) {
      updates.address = composed;
    }
  }

  const firstError = Object.values(fieldErrors)[0] || null;
  return { updates, fieldErrors, error: firstError };
}

/* ---------- middleware ---------- */

/** PATCH /me and PATCH /:id: the body must be a plain object. */
function validateProfileBodyObject(req, res, next) {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({ error: "A profile update is required" });
  }
  next();
}

/** POST / -> req.accountData = { name, email, password, role, studentData? } */
function validateCreateAccountBody(req, res, next) {
  const { name, email, password, role, studentId, gradeLevel, section, schoolYear } =
    req.body || {};

  const normalizedName = collapseSpaces(name);
  const normalizedEmail = cleanString(email).toLowerCase();

  if (
    !normalizedName ||
    !normalizedEmail ||
    typeof password !== "string" ||
    !["student", "teacher", "admin"].includes(role)
  ) {
    return res.status(400).json({
      error: "Name, email, password, and a valid role are required",
    });
  }

  if (!/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]{1,99}$/.test(normalizedName)) {
    return res.status(400).json({
      error: "Name must be 2–100 characters using letters, spaces, hyphens, apostrophes, or periods only",
    });
  }

  if (!EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({ error: "Enter a valid email address" });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters" });
  }

  let studentData;

  if (role === "student") {
    const normalizedStudentId = cleanString(studentId);
    const hasGradeLevel = gradeLevel !== undefined && gradeLevel !== null && gradeLevel !== "";
    const normalizedGradeLevel = hasGradeLevel ? Number(gradeLevel) : null;

    if (
      !LRN_REGEX.test(normalizedStudentId) ||
      (hasGradeLevel &&
        (!Number.isInteger(normalizedGradeLevel) ||
          normalizedGradeLevel < 7 ||
          normalizedGradeLevel > 12))
    ) {
      return res.status(400).json({
        error:
          "A 12-digit student LRN is required. If grade level is provided, it must be between 7 and 12.",
      });
    }

    studentData = {
      studentId: normalizedStudentId,
      lrn: normalizedStudentId,
      gradeLevel: normalizedGradeLevel,
      section: cleanString(section) || "",
      schoolYear: cleanString(schoolYear) || "",
    };
  }

  req.accountData = {
    name: normalizedName,
    email: normalizedEmail,
    password,
    role,
    studentData,
  };
  next();
}

/** PATCH /me -> req.profileUpdates (own profile; locked fields are rejected) */
function validateSelfProfileUpdate(req, res, next) {
  const body = req.body;
  const role = req.authenticatedUser.role;

  const lockedFields =
    role === "student"
      ? [...ALWAYS_LOCKED_SELF_FIELDS, ...STUDENT_LOCKED_SELF_FIELDS]
      : ALWAYS_LOCKED_SELF_FIELDS;

  const attemptedLocked = lockedFields.filter((field) => Object.hasOwn(body, field));
  if (attemptedLocked.length) {
    return res.status(403).json({
      error: `Locked field(s) cannot be modified here (${attemptedLocked.join(", ")}). Contact your administrator to change them.`,
    });
  }

  const allowedFields = new Set(
    role === "student" ? STUDENT_SELF_EDITABLE_FIELDS : STAFF_SELF_EDITABLE_FIELDS
  );

  const unsupportedFields = Object.keys(body).filter((field) => !allowedFields.has(field));
  if (unsupportedFields.length) {
    return res.status(400).json({
      error: `Unsupported profile field(s): ${unsupportedFields.join(", ")}`,
    });
  }

  const result = readValidatedProfileFields(body, allowedFields, role, {
    requireNames: role === "teacher" || role === "admin",
  });

  if (result.error) {
    return res.status(400).json({
      error: result.error,
      fieldErrors: result.fieldErrors,
    });
  }

  req.profileUpdates = result.updates;
  next();
}

/** PATCH /:id (admin) -> req.userUpdates = { email?, fields, touchesName } */
function validateAdminUserUpdate(req, res, next) {
  const body = req.body;
  const fieldErrors = {};
  let email;

  if (Object.hasOwn(body, "email")) {
    email = cleanString(body.email).toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      fieldErrors.email = "Enter a valid email address.";
    }
  }

  const allowedAdminFields = [
    ...PROFILE_FIELDS,
    ...GUARDIAN_FIELDS,
    ...EMPLOYMENT_FIELDS,
    "subjectsTaught",
    "name",
  ];

  // Role-specific birthdate bounds will also be re-checked against the target user's role in controller
  const result = readValidatedProfileFields(body, allowedAdminFields, null, {
    requireNames: false,
  });

  const mergedFieldErrors = { ...result.fieldErrors, ...fieldErrors };
  const firstError = Object.values(mergedFieldErrors)[0];
  if (firstError) {
    return res.status(400).json({
      error: firstError,
      fieldErrors: mergedFieldErrors,
    });
  }

  req.userUpdates = {
    email,
    fields: result.updates,
    touchesName: NAME_FIELDS.some((field) => Object.hasOwn(body, field)),
  };
  next();
}

/** PATCH /:id/status -> req.accountStatus */
function validateTeacherStatusBody(req, res, next) {
  const { status } = req.body || {};
  if (!["active", "inactive"].includes(status)) {
    return res.status(400).json({ error: "Status must be active or inactive" });
  }
  req.accountStatus = status;
  next();
}

/** PATCH /me/password -> req.passwordChange = { currentPassword, newPassword } */
function validateChangePasswordBody(req, res, next) {
  const { currentPassword, newPassword, confirmPassword } = req.body || {};
  const fieldErrors = {};

  if (typeof currentPassword !== "string" || !currentPassword) {
    fieldErrors.currentPassword = "Current password is required.";
  }

  if (typeof newPassword !== "string" || newPassword.length < 8) {
    fieldErrors.newPassword = "New password must be at least 8 characters.";
  } else if (newPassword.length > 128) {
    fieldErrors.newPassword = "New password cannot exceed 128 characters.";
  } else if (currentPassword && newPassword === currentPassword) {
    fieldErrors.newPassword = "New password must be different from your current password.";
  }

  if (typeof confirmPassword !== "string" || confirmPassword !== newPassword) {
    fieldErrors.confirmPassword = "Password confirmation does not match.";
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return res.status(400).json({ error: firstError, fieldErrors });
  }

  req.passwordChange = { currentPassword, newPassword };
  next();
}

/** POST /me/photo -> req.photoUpload = { buffer, ext } */
function validatePhotoUploadBody(req, res, next) {
  const { photoData } = req.body || {};

  if (typeof photoData !== "string" || !photoData) {
    return res.status(400).json({ error: "Please select a JPG or PNG image to upload." });
  }

  const match = photoData.match(/^data:(image\/(?:jpeg|jpg|png));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    return res.status(400).json({ error: "Only JPG and PNG images are allowed." });
  }

  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > MAX_PHOTO_BYTES) {
    return res.status(400).json({ error: "Profile photo must be 2 MB or smaller." });
  }

  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  if (!isJpeg && !isPng) {
    return res.status(400).json({ error: "Invalid image file. Only JPG and PNG files are supported." });
  }

  req.photoUpload = { buffer, ext: isPng ? "png" : "jpg" };
  next();
}

module.exports = {
  validateProfileBodyObject,
  validateCreateAccountBody,
  validateSelfProfileUpdate,
  validateAdminUserUpdate,
  validateTeacherStatusBody,
  validateChangePasswordBody,
  validatePhotoUploadBody,
};
