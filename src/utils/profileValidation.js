export const API_ORIGIN = "http://localhost:5000";

export const NAME_EXTENSIONS = ["", "Jr.", "Sr.", "II", "III", "IV", "V"];
export const SEX_OPTIONS = ["", "Male", "Female"];
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png"];

export const NAME_REGEX = /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]{1,49}$/;
export const MIDDLE_NAME_REGEX = /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]{0,49}$/;
export const PH_MOBILE_REGEX = /^09\d{9}$/;
export const LRN_REGEX = /^\d{12}$/;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function collapseSpaces(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function sanitizeMobileInput(value) {
  return String(value || "").replace(/\D/g, "").slice(0, 11);
}

export function isValidName(value) {
  return NAME_REGEX.test(collapseSpaces(value));
}

export function isValidMiddleName(value) {
  const cleaned = collapseSpaces(value);
  return cleaned === "" || MIDDLE_NAME_REGEX.test(cleaned);
}

export function isValidMobile(value) {
  return PH_MOBILE_REGEX.test(String(value || "").replace(/[\s-]/g, "").trim());
}

export function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isNotFuture(iso) {
  if (!ISO_DATE_REGEX.test(String(iso || ""))) return false;
  return String(iso) <= getTodayIso();
}

export function validateBirthdate(iso, role) {
  const value = String(iso || "").trim();
  if (!value) return "";

  if (!ISO_DATE_REGEX.test(value)) {
    return "Enter a valid birth date.";
  }

  const [y, m, d] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    return "Enter a valid calendar date.";
  }

  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  if (parsed > todayUtc) {
    return "Birth date cannot be in the future.";
  }

  let age = todayUtc.getUTCFullYear() - parsed.getUTCFullYear();
  const monthDiff = todayUtc.getUTCMonth() - parsed.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && todayUtc.getUTCDate() < parsed.getUTCDate())) {
    age -= 1;
  }

  if (role === "student" && (age < 10 || age > 25)) {
    return "Student age must be between 10 and 25 years.";
  }
  if ((role === "teacher" || role === "admin") && (age < 18 || age > 100)) {
    return "Age must be at least 18 years.";
  }

  return "";
}

export function composeAddress(street, barangay, city, fallback = "") {
  const parts = [street, barangay, city].map(collapseSpaces).filter(Boolean);
  return parts.length ? parts.join(", ") : collapseSpaces(fallback);
}

export function formatFullName(profile) {
  if (!profile) return "User";
  const parts = [
    collapseSpaces(profile.firstName),
    collapseSpaces(profile.middleName),
    collapseSpaces(profile.lastName),
    String(profile.nameExtension || "").trim(),
  ].filter(Boolean);

  if (parts.length) return parts.join(" ");
  return collapseSpaces(profile.name || profile.legacyName || profile.username || "User");
}

export function getAvatarUrl(photoUrl) {
  if (!photoUrl) return "";
  if (/^(https?:|data:|blob:)/i.test(photoUrl)) return photoUrl;
  return `${API_ORIGIN}${photoUrl.startsWith("/") ? "" : "/"}${photoUrl}`;
}

export function formatRoleSummary(profile, role) {
  if (!profile) return "";
  if (role === "student") {
    const gradeSection =
      profile.gradeLevel && profile.section
        ? `Grade ${profile.gradeLevel} - ${profile.section}`
        : profile.gradeLevel
          ? `Grade ${profile.gradeLevel}`
          : "Grade & section pending";
    const idPart = profile.studentId ? `Student ID: ${profile.studentId}` : "Student ID pending";
    return `${gradeSection} | ${idPart}`;
  }

  if (role === "teacher") {
    const parts = [
      profile.position || "Faculty Member",
      profile.department || "",
      profile.employeeId ? `Employee ID: ${profile.employeeId}` : "",
    ].filter(Boolean);
    return parts.join(" | ");
  }

  const parts = [
    profile.position || "System Administrator",
    profile.department || "",
    profile.employeeId ? `Employee ID: ${profile.employeeId}` : "",
  ].filter(Boolean);
  return parts.join(" | ");
}

export function formatHeaderSubtitle(user) {
  if (!user) return "User";
  if (user.role === "student") {
    if (user.gradeLevel && user.section) {
      return `Student · Grade ${user.gradeLevel} - ${user.section}`;
    }
    return "Student";
  }
  if (user.role === "teacher") {
    return user.position ? `Teacher · ${user.position}` : "Teacher";
  }
  if (user.role === "admin") {
    return user.position ? `Admin · ${user.position}` : "Administrator";
  }
  return "User";
}

export function validateProfileForm(form, role) {
  const errors = {};

  if (role === "teacher" || role === "admin") {
    const first = collapseSpaces(form.firstName);
    const last = collapseSpaces(form.lastName);
    const middle = collapseSpaces(form.middleName);

    if (!first) {
      errors.firstName = "First name is required.";
    } else if (!isValidName(first)) {
      errors.firstName =
        "Must be 2–50 characters using letters, spaces, hyphens, apostrophes, or periods only.";
    }

    if (middle && !isValidMiddleName(middle)) {
      errors.middleName =
        "Must be up to 50 characters using letters, spaces, hyphens, apostrophes, or periods only.";
    }

    if (!last) {
      errors.lastName = "Last name is required.";
    } else if (!isValidName(last)) {
      errors.lastName =
        "Must be 2–50 characters using letters, spaces, hyphens, apostrophes, or periods only.";
    }

    if (form.nameExtension && !NAME_EXTENSIONS.includes(form.nameExtension)) {
      errors.nameExtension = "Select a valid name extension.";
    }

    if (form.sex && !SEX_OPTIONS.includes(form.sex)) {
      errors.sex = "Select Male or Female.";
    }

    if (form.birthdate) {
      const birthError = validateBirthdate(form.birthdate, role);
      if (birthError) errors.birthdate = birthError;
    }
  }

  if (form.contactNumber) {
    if (!isValidMobile(form.contactNumber)) {
      errors.contactNumber = "Contact number must be 11 digits starting with 09.";
    }
  }

  const combinedAddress = composeAddress(form.street, form.barangay, form.city, form.address);
  if (combinedAddress.length > 200) {
    errors.address = "Address cannot exceed 200 characters.";
  }

  if (role === "student") {
    const guardianName = collapseSpaces(form.guardianName);
    const guardianRel = collapseSpaces(form.guardianRelationship);
    if (guardianName && !isValidName(guardianName)) {
      errors.guardianName =
        "Must be 2–50 characters using letters, spaces, hyphens, apostrophes, or periods only.";
    }
    if (
      guardianRel &&
      (guardianRel.length < 2 || guardianRel.length > 50 || !/^[A-Za-zÀ-ÿ .'-]+$/.test(guardianRel))
    ) {
      errors.guardianRelationship = "Enter a valid relationship (2–50 letters).";
    }
    if (form.guardianContact && !isValidMobile(form.guardianContact)) {
      errors.guardianContact = "Guardian contact must be 11 digits starting with 09.";
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validatePasswordForm({ currentPassword, newPassword, confirmPassword }) {
  const errors = {};

  if (!currentPassword) {
    errors.currentPassword = "Current password is required.";
  }
  if (!newPassword || newPassword.length < 8) {
    errors.newPassword = "New password must be at least 8 characters.";
  } else if (newPassword.length > 128) {
    errors.newPassword = "New password cannot exceed 128 characters.";
  } else if (currentPassword && newPassword === currentPassword) {
    errors.newPassword = "New password must be different from your current password.";
  }
  if (confirmPassword !== newPassword) {
    errors.confirmPassword = "Password confirmation does not match.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validatePhotoFile(file) {
  if (!file) return "Please select an image file.";
  if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
    return "Only JPG and PNG images are allowed.";
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return "Profile photo must be 2 MB or smaller.";
  }
  return "";
}
