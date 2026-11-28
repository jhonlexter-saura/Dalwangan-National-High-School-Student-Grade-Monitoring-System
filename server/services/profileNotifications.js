const Notification = require("../models/Notification");

const PROFILE_FIELD_LABELS = {
  name: "full name",
  firstName: "first name",
  middleName: "middle name",
  lastName: "last name",
  nameExtension: "name extension",
  email: "email address",
  birthdate: "birth date",
  sex: "sex",
  contactNumber: "contact number",
  address: "address",
  street: "purok / street",
  barangay: "barangay",
  city: "city / municipality",
  studentId: "student ID",
  lrn: "LRN",
  gradeLevel: "grade level",
  section: "section",
  adviser: "adviser",
  schoolYear: "school year",
  guardianName: "guardian name",
  guardianRelationship: "guardian relationship",
  guardianContact: "guardian contact number",
  employeeId: "employee ID",
  position: "position / designation",
  department: "department",
  advisorySection: "advisory section",
  dateHired: "date hired",
};

const SPLIT_NAME_FIELDS = ["firstName", "middleName", "lastName", "nameExtension"];
const SPLIT_ADDRESS_FIELDS = ["street", "barangay", "city"];

function normalizeComparableValue(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\s+/g, " ").trim();
}

function getChangedProfileFields(before = {}, after = {}) {
  const changed = [];

  for (const field of Object.keys(PROFILE_FIELD_LABELS)) {
    const prev = normalizeComparableValue(before[field]);
    const next = normalizeComparableValue(after[field]);
    if (prev !== next) {
      changed.push(field);
    }
  }

  // Avoid duplicate labels when composed name/address changed solely due to split parts.
  const hasSplitNameChange = SPLIT_NAME_FIELDS.some((field) => changed.includes(field));
  const hasSplitAddressChange = SPLIT_ADDRESS_FIELDS.some((field) => changed.includes(field));

  return changed.filter((field) => {
    if (field === "name" && hasSplitNameChange) return false;
    if (field === "address" && hasSplitAddressChange) return false;
    return true;
  });
}

function formatChangedFieldsSummary(changedFields) {
  const labels = changedFields.map((field) => PROFILE_FIELD_LABELS[field] || field);
  if (labels.length <= 4) {
    return labels.join(", ");
  }
  const visible = labels.slice(0, 3).join(", ");
  const remaining = labels.length - 3;
  return `${visible}, and ${remaining} more ${remaining === 1 ? "field" : "fields"}`;
}

async function notifyUserProfileUpdated({
  recipientUserId,
  role,
  before,
  after,
  actorUserId,
}) {
  if (!recipientUserId) return null;
  if (role !== "student" && role !== "teacher") return null;
  if (actorUserId && String(recipientUserId) === String(actorUserId)) return null;

  const changedFields = getChangedProfileFields(before, after);
  if (changedFields.length === 0) return null;

  const summary = formatChangedFieldsSummary(changedFields);
  const link = role === "student" ? "/student/profile" : "/teacher/profile";

  try {
    return await Notification.create({
      recipient: recipientUserId,
      type: "profile_updated",
      title: "Your profile was updated",
      message: `An administrator updated your profile (${summary}).`,
      link,
    });
  } catch (error) {
    // Profile updates must succeed even if notification delivery fails.
    console.error("Failed to create profile update notification:", error.message);
    return null;
  }
}

module.exports = {
  getChangedProfileFields,
  formatChangedFieldsSummary,
  notifyUserProfileUpdated,
};
