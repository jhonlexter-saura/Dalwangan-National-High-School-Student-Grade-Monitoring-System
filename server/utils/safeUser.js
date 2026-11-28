const Student = require("../models/Student");
const Teacher = require("../models/Teacher");
const Class = require("../models/Class");
const SubjectAssignment = require("../models/SubjectAssignment");

/** Returns a plain user object with password and reset-token fields removed. */
function safeUser(user) {
  const result = typeof user.toObject === "function" ? user.toObject() : { ...user };

  delete result.password;
  delete result.resetPasswordToken;
  delete result.resetPasswordExpires;

  return result;
}

/**
 * Hydrates role-specific summary fields onto safeUser so both /users/me and
 * auth responses carry header/profile metadata (gradeLevel, section, position, etc.).
 */
async function buildFullProfile(user) {
  const base = safeUser(user);
  if (!base.firstName && !base.middleName && !base.lastName) {
    base.legacyName = base.name || "";
  }

  if (base.role === "student") {
    const student = await Student.findOne({ user: user._id }).lean();
    if (student) {
      const enrolledClass = await Class.findOne({ students: student._id })
        .populate("teacher", "name")
        .lean();

      const resolvedGrade = student.gradeLevel ?? enrolledClass?.gradeLevel ?? null;
      const resolvedSection = student.section || enrolledClass?.section || "";
      const resolvedSchoolYear = student.schoolYear || enrolledClass?.schoolYear || "";
      const resolvedAdviser = student.adviser || enrolledClass?.teacher?.name || "";
      const resolvedLrn =
        student.lrn || (/^\d{12}$/.test(student.studentId || "") ? student.studentId : "");

      Object.assign(base, {
        firstName: base.firstName || student.firstName || "",
        middleName: base.middleName || student.middleName || "",
        lastName: base.lastName || student.lastName || "",
        nameExtension: base.nameExtension || student.nameExtension || "",
        birthdate: base.birthdate || student.birthdate || "",
        sex: base.sex || student.sex || "",
        contactNumber: base.contactNumber || student.contactNumber || "",
        address: base.address || student.address || "",
        street: base.street || student.street || "",
        barangay: base.barangay || student.barangay || "",
        city: base.city || student.city || "",
        photoUrl: base.photoUrl || student.photoUrl || "",
        studentRecordId: student._id,
        studentId: student.studentId || "",
        lrn: resolvedLrn,
        gradeLevel: resolvedGrade,
        section: resolvedSection,
        schoolYear: resolvedSchoolYear,
        adviser: resolvedAdviser,
        guardianName: student.guardianName || "",
        guardianRelationship: student.guardianRelationship || "",
        guardianContact: student.guardianContact || "",
      });
    }
  } else if (base.role === "teacher") {
    const teacher = await Teacher.findOne({ user: user._id }).lean();
    if (teacher) {
      const [assignments, advisoryClasses] = await Promise.all([
        SubjectAssignment.find({ teacher: teacher._id, active: true })
          .select("subject")
          .lean(),
        Class.find({ teacher: teacher._id })
          .select("name section gradeLevel schoolYear")
          .lean(),
      ]);

      const assignedSubjects = [
        ...new Set(assignments.map((a) => a.subject).filter(Boolean)),
      ];
      const storedSubjects = Array.isArray(teacher.subjectsTaught) ? teacher.subjectsTaught : [];
      const mergedSubjects = storedSubjects.length ? storedSubjects : assignedSubjects;

      const derivedAdvisory = advisoryClasses
        .map((c) => (c.gradeLevel ? `Grade ${c.gradeLevel} - ${c.section}` : c.name))
        .filter(Boolean)
        .join(", ");

      Object.assign(base, {
        teacherRecordId: teacher._id,
        employeeId: teacher.employeeId || base.employeeId || "",
        position: teacher.position || base.position || "",
        department: teacher.department || base.department || "",
        dateHired: teacher.dateHired || "",
        subjectsTaught: mergedSubjects,
        advisorySection: teacher.advisorySection || derivedAdvisory,
        sex: base.sex || teacher.sex || "",
        street: base.street || teacher.street || "",
        barangay: base.barangay || teacher.barangay || "",
        city: base.city || teacher.city || "",
        photoUrl: base.photoUrl || teacher.photoUrl || "",
      });
    }
  } else if (base.role === "admin") {
    Object.assign(base, {
      employeeId: base.employeeId || "",
      position: base.position || "",
      department: base.department || "",
    });
  }

  return base;
}

module.exports = { safeUser, buildFullProfile };
