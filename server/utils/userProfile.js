const NAME_FIELDS = ["firstName", "middleName", "lastName", "nameExtension"];
const ADDRESS_FIELDS = ["street", "barangay", "city"];
const GUARDIAN_FIELDS = ["guardianName", "guardianRelationship", "guardianContact"];
const EMPLOYMENT_FIELDS = ["employeeId", "position", "department", "dateHired", "advisorySection"];

const PROFILE_FIELDS = [
  ...NAME_FIELDS,
  "birthdate",
  "sex",
  "contactNumber",
  "address",
  ...ADDRESS_FIELDS,
];

const STUDENT_SELF_EDITABLE_FIELDS = [
  "contactNumber",
  "address",
  ...ADDRESS_FIELDS,
  ...GUARDIAN_FIELDS,
];

const STAFF_SELF_EDITABLE_FIELDS = [
  ...NAME_FIELDS,
  "birthdate",
  "sex",
  "contactNumber",
  "address",
  ...ADDRESS_FIELDS,
];

const NAME_EXTENSIONS = ["", "Jr.", "Sr.", "II", "III", "IV", "V"];
const SEX_OPTIONS = ["", "Male", "Female"];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_REGEX = /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]{1,49}$/;
const MIDDLE_NAME_REGEX = /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]{0,49}$/;
const PH_MOBILE_REGEX = /^09\d{9}$/;
const LRN_REGEX = /^\d{12}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function cleanString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function collapseSpaces(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function normalizeMobile(value) {
  return typeof value === "string" ? value.replace(/[\s-]/g, "").trim() : "";
}

function isValidName(value) {
  const cleaned = collapseSpaces(value);
  return NAME_REGEX.test(cleaned);
}

function isValidMiddleName(value) {
  const cleaned = collapseSpaces(value);
  return cleaned === "" || MIDDLE_NAME_REGEX.test(cleaned);
}

function isValidMobile(value) {
  return PH_MOBILE_REGEX.test(normalizeMobile(value));
}

function parseIsoDate(iso) {
  if (!ISO_DATE_REGEX.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    return null;
  }
  return parsed;
}

function calculateAge(birthDate, refDate = new Date()) {
  let age = refDate.getUTCFullYear() - birthDate.getUTCFullYear();
  const monthDiff = refDate.getUTCMonth() - birthDate.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && refDate.getUTCDate() < birthDate.getUTCDate())) {
    age -= 1;
  }
  return age;
}

function validateBirthdateForRole(iso, role) {
  const cleaned = cleanString(iso);
  if (!cleaned) return null;

  const parsed = parseIsoDate(cleaned);
  if (!parsed) {
    return "Enter a valid birth date (YYYY-MM-DD).";
  }

  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  if (parsed > todayUtc) {
    return "Birth date cannot be in the future.";
  }

  const age = calculateAge(parsed, todayUtc);
  if (role === "student") {
    if (age < 10 || age > 25) {
      return "Student age must be between 10 and 25 years.";
    }
  } else if (role === "teacher" || role === "admin") {
    if (age < 18 || age > 100) {
      return "Age must be at least 18 years.";
    }
  }

  return null;
}

function composeAddress(source, fallback = "") {
  const parts = ADDRESS_FIELDS.map((field) => collapseSpaces(source?.[field])).filter(Boolean);
  if (parts.length) return parts.join(", ");
  return collapseSpaces(fallback);
}

// Builds the display name from the separate name parts.
function composeName(profile, fallback = "") {
  const first = collapseSpaces(profile?.firstName);
  const middle = collapseSpaces(profile?.middleName);
  const last = collapseSpaces(profile?.lastName);
  const ext = cleanString(profile?.nameExtension);
  const parts = [first, middle, last, ext].filter(Boolean);
  return parts.length ? parts.join(" ") : collapseSpaces(fallback);
}

module.exports = {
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
  NAME_REGEX,
  MIDDLE_NAME_REGEX,
  PH_MOBILE_REGEX,
  LRN_REGEX,
  ISO_DATE_REGEX,
  cleanString,
  collapseSpaces,
  normalizeMobile,
  isValidName,
  isValidMiddleName,
  isValidMobile,
  parseIsoDate,
  validateBirthdateForRole,
  composeAddress,
  composeName,
};
