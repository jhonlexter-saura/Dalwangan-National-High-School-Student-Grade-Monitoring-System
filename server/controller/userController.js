const bcrypt = require("bcrypt");
const fs = require("fs/promises");
const path = require("path");

const User = require("../models/User");
const Student = require("../models/Student");
const Teacher = require("../models/Teacher");
const { logAudit } = require("../services/auditLogger");
const { notifyUserProfileUpdated } = require("../services/profileNotifications");
const { buildFullProfile } = require("../utils/safeUser");
const {
  EMPLOYMENT_FIELDS,
  composeAddress,
  composeName,
  validateBirthdateForRole,
} = require("../utils/userProfile");

const AVATARS_DIR = path.resolve(__dirname, "../uploads/avatars");
const SAFE_AVATAR_FILENAME = /^[a-f0-9]{24}-\d+\.(jpg|png)$/;

/* ---------- helpers (used only by this controller) ---------- */

async function removeOldAvatarFile(photoUrl) {
  if (!photoUrl || typeof photoUrl !== "string") return;
  const filename = path.basename(photoUrl);
  if (!SAFE_AVATAR_FILENAME.test(filename)) return;
  await fs.unlink(path.join(AVATARS_DIR, filename)).catch(() => {});
}

// Copies profile changes to the linked Teacher/Student record.
// The self-update route does not touch email; the admin route does.
async function syncLinkedProfile(user, { includeEmail, extraFields = {} }) {
  const email = includeEmail ? { email: user.email } : {};
  const shared = {
    name: user.name,
    firstName: user.firstName || "",
    middleName: user.middleName || "",
    lastName: user.lastName || "",
    nameExtension: user.nameExtension || "",
    ...email,
    birthdate: user.birthdate || "",
    sex: user.sex || "",
    contactNumber: user.contactNumber || "",
    address: user.address || "",
    street: user.street || "",
    barangay: user.barangay || "",
    city: user.city || "",
    photoUrl: user.photoUrl || "",
  };

  if (user.role === "teacher") {
    const teacherUpdates = { ...shared };
    for (const field of EMPLOYMENT_FIELDS) {
      if (Object.hasOwn(extraFields, field)) {
        teacherUpdates[field] = extraFields[field];
      }
    }
    if (Object.hasOwn(extraFields, "subjectsTaught")) {
      teacherUpdates.subjectsTaught = extraFields.subjectsTaught;
    }

    await Teacher.updateOne({ user: user._id }, { $set: teacherUpdates });
  }

  if (user.role === "student") {
    const studentUpdates = { ...shared };
    for (const field of ["guardianName", "guardianRelationship", "guardianContact"]) {
      if (Object.hasOwn(extraFields, field)) {
        studentUpdates[field] = extraFields[field];
      }
    }

    await Student.updateOne({ user: user._id }, { $set: studentUpdates });
  }
}

function logAccountUpdated(req, user) {
  logAudit({
    req,
    action: "ACCOUNT_UPDATED",
    category: "accounts",
    target: { entityType: "User", entityId: String(user._id), name: user.name },
    description: `Updated profile for '${user.name}' (${user.role}, ${user.email})`,
    details: { name: user.name, email: user.email, role: user.role },
  });
}

/* ---------- handlers ---------- */

// POST / (admin; body validated by middleware)
async function createAccount(req, res) {
  let createdUser;

  try {
    const { name, email, password, role, studentData } = req.accountData;

    if (studentData) {
      const existingStudent = await Student.findOne({
        $or: [{ studentId: studentData.studentId }, { email }],
      });

      if (existingStudent) {
        return res.status(409).json({ error: "Student ID or email is already registered" });
      }
    }

    if (await User.exists({ email })) {
      return res.status(409).json({ error: "Email is already registered" });
    }

    createdUser = await User.create({
      name,
      email,
      password: await bcrypt.hash(password, 10),
      role,
      status: "active",
    });

    if (role === "student") {
      await Student.create({
        user: createdUser._id,
        ...studentData,
        name,
        email,
      });
    } else if (role === "teacher") {
      await Teacher.create({
        user: createdUser._id,
        name,
        email,
        status: "active",
      });
    }

    logAudit({
      req,
      action: "ACCOUNT_CREATED",
      category: "accounts",
      target: { entityType: "User", entityId: String(createdUser._id), name: createdUser.name },
      description: `Created ${createdUser.role} account for '${createdUser.name}' (${createdUser.email})`,
      details: { name: createdUser.name, email: createdUser.email, role: createdUser.role },
    });

    return res.status(201).json({
      _id: createdUser._id,
      name: createdUser.name,
      email: createdUser.email,
      role: createdUser.role,
      status: createdUser.status,
    });
  } catch (error) {
    console.error("Create user account error:", error);

    // Roll back a half-created account.
    if (createdUser) {
      await Promise.all([
        User.deleteOne({ _id: createdUser._id }),
        Student.deleteOne({ user: createdUser._id }),
        Teacher.deleteOne({ user: createdUser._id }),
      ]).catch((cleanupError) => {
        console.error("Failed to clean up incomplete account:", cleanupError);
      });
    }

    if (error.code === 11000) {
      return res
        .status(409)
        .json({ error: "Email, student ID, or account is already registered" });
    }

    return res.status(500).json({ error: "Failed to create user account" });
  }
}

// GET / (admin)
async function getUsers(req, res) {
  try {
    const filter = {};
    if (req.query.role) filter.role = req.query.role;

    const users = await User.find(filter)
      .select("-password -resetPasswordToken -resetPasswordExpires")
      .sort({ createdAt: -1 });

    return res.json(users);
  } catch (error) {
    console.error("Get users error:", error);
    return res.status(500).json({ error: "Failed to fetch users" });
  }
}

// GET /me
async function getMyProfile(req, res) {
  try {
    const user = await User.findById(req.authenticatedUser._id).select(
      "-password -resetPasswordToken -resetPasswordExpires"
    );

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const profile = await buildFullProfile(user);
    return res.json(profile);
  } catch (error) {
    console.error("Get my profile error:", error);
    return res.status(500).json({ error: "Failed to load profile" });
  }
}

// PATCH /me (fields validated by middleware)
// Locked fields are rejected by middleware.
async function updateMyProfile(req, res) {
  try {
    const user = await User.findById(req.authenticatedUser._id);

    if (!user || user.status !== "active") {
      return res.status(401).json({ error: "Your account is unavailable or inactive" });
    }

    const userSchemaFields = [
      "firstName",
      "middleName",
      "lastName",
      "nameExtension",
      "birthdate",
      "sex",
      "contactNumber",
      "address",
      "street",
      "barangay",
      "city",
    ];

    for (const field of userSchemaFields) {
      if (Object.hasOwn(req.profileUpdates, field)) {
        user[field] = req.profileUpdates[field];
      }
    }

    if (
      Object.hasOwn(req.profileUpdates, "street") ||
      Object.hasOwn(req.profileUpdates, "barangay") ||
      Object.hasOwn(req.profileUpdates, "city")
    ) {
      user.address = composeAddress(user, user.address || "");
    }

    if (user.role !== "student") {
      user.name = composeName(user, user.name || "");
    }

    await user.save();
    await syncLinkedProfile(user, {
      includeEmail: false,
      extraFields: req.profileUpdates,
    });
    logAccountUpdated(req, user);

    const profile = await buildFullProfile(user);
    return res.json(profile);
  } catch (error) {
    console.error("Self profile update error:", error);

    if (error.code === 11000) {
      return res
        .status(409)
        .json({ error: "That email or account detail is already registered" });
    }

    return res.status(500).json({ error: "Failed to update profile" });
  }
}

// PATCH /me/password
async function changeMyPassword(req, res) {
  try {
    const { currentPassword, newPassword } = req.passwordChange;
    const user = await User.findById(req.authenticatedUser._id);

    if (!user || user.status !== "active") {
      return res.status(401).json({ error: "Your account is unavailable or inactive" });
    }

    const matchesCurrent = await bcrypt.compare(currentPassword, user.password);
    if (!matchesCurrent) {
      return res.status(400).json({
        error: "Current password is incorrect.",
        fieldErrors: { currentPassword: "Current password is incorrect." },
      });
    }

    const sameAsOld = await bcrypt.compare(newPassword, user.password);
    if (sameAsOld) {
      return res.status(400).json({
        error: "New password must be different from your current password.",
        fieldErrors: { newPassword: "New password must be different from your current password." },
      });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    logAudit({
      req,
      action: "PASSWORD_CHANGED",
      category: "accounts",
      target: { entityType: "User", entityId: String(user._id), name: user.name },
      description: `Changed account password for '${user.name}' (${user.role})`,
      details: { role: user.role },
    });

    return res.json({ success: true, message: "Password updated successfully." });
  } catch (error) {
    console.error("Change password error:", error);
    return res.status(500).json({ error: "Failed to change password" });
  }
}

// POST /me/photo
async function uploadMyPhoto(req, res) {
  try {
    const user = await User.findById(req.authenticatedUser._id);
    if (!user || user.status !== "active") {
      return res.status(401).json({ error: "Your account is unavailable or inactive" });
    }

    const { buffer, ext } = req.photoUpload;
    await fs.mkdir(AVATARS_DIR, { recursive: true });

    const filename = `${user._id}-${Date.now()}.${ext}`;
    await fs.writeFile(path.join(AVATARS_DIR, filename), buffer);

    const oldPhotoUrl = user.photoUrl;
    user.photoUrl = `/api/v1/users/avatars/${filename}`;
    await user.save();
    await syncLinkedProfile(user, { includeEmail: false });

    if (oldPhotoUrl && oldPhotoUrl !== user.photoUrl) {
      await removeOldAvatarFile(oldPhotoUrl);
    }

    logAccountUpdated(req, user);
    const profile = await buildFullProfile(user);
    return res.json(profile);
  } catch (error) {
    console.error("Upload photo error:", error);
    return res.status(500).json({ error: "Failed to upload profile photo" });
  }
}

// DELETE /me/photo
async function deleteMyPhoto(req, res) {
  try {
    const user = await User.findById(req.authenticatedUser._id);
    if (!user || user.status !== "active") {
      return res.status(401).json({ error: "Your account is unavailable or inactive" });
    }

    const oldPhotoUrl = user.photoUrl;
    user.photoUrl = "";
    await user.save();
    await syncLinkedProfile(user, { includeEmail: false });
    await removeOldAvatarFile(oldPhotoUrl);

    logAccountUpdated(req, user);
    const profile = await buildFullProfile(user);
    return res.json(profile);
  } catch (error) {
    console.error("Delete photo error:", error);
    return res.status(500).json({ error: "Failed to remove profile photo" });
  }
}

// GET /avatars/:filename
async function getAvatarFile(req, res) {
  try {
    const filename = path.basename(req.params.filename || "");
    if (!SAFE_AVATAR_FILENAME.test(filename)) {
      return res.status(404).json({ error: "Photo not found" });
    }

    const fullPath = path.join(AVATARS_DIR, filename);
    await fs.access(fullPath);

    res.setHeader("Cache-Control", "public, max-age=86400");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.sendFile(fullPath);
  } catch {
    return res.status(404).json({ error: "Photo not found" });
  }
}

// GET /:id (admin; ID validated by middleware)
async function getUser(req, res) {
  try {
    const user = await User.findById(req.params.id).select(
      "-password -resetPasswordToken -resetPasswordExpires"
    );

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const profile = await buildFullProfile(user);
    return res.json(profile);
  } catch (error) {
    console.error("Get user error:", error);
    return res.status(500).json({ error: "Failed to fetch user" });
  }
}

// PATCH /:id/status (admin; ID + status validated by middleware)
async function updateTeacherStatus(req, res) {
  try {
    const status = req.accountStatus;

    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    if (user.role !== "teacher") {
      return res.status(400).json({ error: "Only teacher accounts can be changed here" });
    }

    user.status = status;
    await user.save();

    await Teacher.updateOne({ user: user._id }, { $set: { status } });

    logAudit({
      req,
      action: "ACCOUNT_STATUS_CHANGED",
      category: "accounts",
      target: { entityType: "User", entityId: String(user._id), name: user.name },
      description: `Updated account status for '${user.name}' (${user.role}) to '${status}'`,
      details: { name: user.name, email: user.email, role: user.role, newStatus: status },
    });

    return res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
    });
  } catch (error) {
    console.error("Update teacher account status error:", error);
    return res.status(500).json({ error: "Failed to update teacher account status" });
  }
}

// PATCH /:id (admin; ID, email format and fields validated by middleware)
// Administrators may update email, identity, and employment details here.
async function updateUser(req, res) {
  try {
    const { email, fields, touchesName } = req.userUpdates;

    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    let linkedBefore = null;
    if (user.role === "teacher") {
      linkedBefore = await Teacher.findOne({ user: user._id }).lean();
    } else if (user.role === "student") {
      linkedBefore = await Student.findOne({ user: user._id }).lean();
    }

    const beforeSnapshot = user.toObject();
    if (linkedBefore) {
      for (const [key, value] of Object.entries(linkedBefore)) {
        if (!beforeSnapshot[key] && value) {
          beforeSnapshot[key] = value;
        }
      }
    }

    if (Object.hasOwn(fields, "birthdate") && fields.birthdate) {
      const birthError = validateBirthdateForRole(fields.birthdate, user.role);
      if (birthError) {
        return res.status(400).json({
          error: birthError,
          fieldErrors: { birthdate: birthError },
        });
      }
    }

    if (email !== undefined) {
      const duplicate = await User.exists({ email, _id: { $ne: user._id } });

      if (duplicate) {
        return res.status(409).json({ error: "Email is already registered" });
      }

      user.email = email;
    }

    const userFields = [
      "name",
      "firstName",
      "middleName",
      "lastName",
      "nameExtension",
      "birthdate",
      "sex",
      "contactNumber",
      "address",
      "street",
      "barangay",
      "city",
      "employeeId",
      "position",
      "department",
    ];

    for (const field of userFields) {
      if (Object.hasOwn(fields, field)) {
        user[field] = fields[field];
      }
    }

    if (
      Object.hasOwn(fields, "street") ||
      Object.hasOwn(fields, "barangay") ||
      Object.hasOwn(fields, "city")
    ) {
      user.address = composeAddress(user, user.address || "");
    }

    if (touchesName) {
      user.name = composeName(user, user.name || "");
    }

    await user.save();
    await syncLinkedProfile(user, { includeEmail: true, extraFields: fields });
    logAccountUpdated(req, user);

    if (user.role === "student" || user.role === "teacher") {
      const afterSnapshot = {
        ...beforeSnapshot,
        ...fields,
        ...user.toObject(),
      };
      await notifyUserProfileUpdated({
        recipientUserId: user._id,
        role: user.role,
        before: beforeSnapshot,
        after: afterSnapshot,
        actorUserId: req.authenticatedUser?._id,
      });
    }

    const profile = await buildFullProfile(user);
    return res.json(profile);
  } catch (error) {
    console.error("Update user profile error:", error);

    if (error.code === 11000) {
      return res
        .status(409)
        .json({ error: "Email or account detail is already registered" });
    }

    return res.status(500).json({ error: "Failed to update user profile" });
  }
}

module.exports = {
  createAccount,
  getUsers,
  getMyProfile,
  updateMyProfile,
  changeMyPassword,
  uploadMyPhoto,
  deleteMyPhoto,
  getAvatarFile,
  getUser,
  updateTeacherStatus,
  updateUser,
};
