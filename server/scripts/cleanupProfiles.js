/**
 * One-time profile data audit & cleanup script.
 * Usage:
 *   node server/scripts/cleanupProfiles.js          # dry-run (reports issues only)
 *   node server/scripts/cleanupProfiles.js --apply  # clears/normalizes invalid fields
 */

const path = require("path");
const dotenv = require("dotenv");
const mongoose = require("mongoose");

dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const User = require("../models/User");
const Teacher = require("../models/Teacher");
const Student = require("../models/Student");
const {
  collapseSpaces,
  normalizeMobile,
  isValidName,
  isValidMiddleName,
  isValidMobile,
  validateBirthdateForRole,
  composeName,
} = require("../utils/userProfile");

const APPLY = process.argv.includes("--apply");

function sanitizeNamePart(value) {
  return collapseSpaces(String(value || "").replace(/[^A-Za-zÀ-ÿ .'-]/g, ""));
}

async function run() {
  const uri = process.env.CUSTOM_DATABASE_URI?.trim() || process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not configured.");
  }

  await mongoose.connect(uri);
  console.log(`Connected to MongoDB (${APPLY ? "APPLY MODE" : "DRY RUN"})`);

  const users = await User.find();
  let issues = 0;
  let updated = 0;

  for (const user of users) {
    const changes = {};
    const notes = [];

    if (user.firstName && !isValidName(user.firstName)) {
      notes.push(`invalid firstName "${user.firstName}"`);
      const cleaned = sanitizeNamePart(user.firstName);
      if (isValidName(cleaned)) changes.firstName = cleaned;
    }

    if (user.middleName && !isValidMiddleName(user.middleName)) {
      notes.push(`invalid middleName "${user.middleName}"`);
      const cleaned = sanitizeNamePart(user.middleName);
      changes.middleName = isValidMiddleName(cleaned) ? cleaned : "";
    }

    if (user.lastName && !isValidName(user.lastName)) {
      notes.push(`invalid lastName "${user.lastName}"`);
      const cleaned = sanitizeNamePart(user.lastName);
      if (isValidName(cleaned)) changes.lastName = cleaned;
    }

    if (user.name && /\d/.test(user.name)) {
      notes.push(`name contains digits "${user.name}"`);
      const cleaned = sanitizeNamePart(user.name);
      if (cleaned.length >= 2) changes.name = cleaned;
    }

    if (user.contactNumber) {
      const normalized = normalizeMobile(user.contactNumber);
      if (!isValidMobile(normalized)) {
        notes.push(`invalid contactNumber "${user.contactNumber}"`);
        changes.contactNumber = "";
      } else if (normalized !== user.contactNumber) {
        changes.contactNumber = normalized;
      }
    }

    if (user.birthdate) {
      const birthError = validateBirthdateForRole(user.birthdate, user.role);
      if (birthError) {
        notes.push(`invalid birthdate "${user.birthdate}" (${birthError})`);
        changes.birthdate = "";
      }
    }

    if (notes.length) {
      issues += 1;
      console.log(`[${user.role}] ${user.email}: ${notes.join("; ")}`);

      if (APPLY && Object.keys(changes).length) {
        Object.assign(user, changes);
        if (changes.firstName || changes.middleName !== undefined || changes.lastName) {
          user.name = composeName(user, changes.name || user.name);
        }
        await user.save();

        if (user.role === "teacher") {
          await Teacher.updateOne({ user: user._id }, { $set: changes });
        } else if (user.role === "student") {
          await Student.updateOne({ user: user._id }, { $set: changes });
        }
        updated += 1;
      }
    }
  }

  console.log(`Audit complete. Found ${issues} record(s) with issues; updated ${updated}.`);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error("Profile cleanup failed:", err);
  process.exit(1);
});
