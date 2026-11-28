import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  getStudent,
  getUser,
  updateStudentProfile,
  updateUserProfile,
} from "../../services/schoolDataService";
import { useToast } from "../../context/ToastContext";
import {
  NAME_EXTENSIONS,
  SEX_OPTIONS,
  collapseSpaces,
  composeAddress,
  getTodayIso,
  isValidMiddleName,
  isValidMobile,
  isValidName,
  sanitizeMobileInput,
  validateBirthdate,
} from "../../utils/profileValidation";

const roleAliases = {
  student: "student",
  students: "student",
  teacher: "teacher",
  teachers: "teacher",
  admin: "admin",
  admins: "admin",
};

const roleLabels = {
  student: "Student",
  teacher: "Teacher",
  admin: "Administrator",
};

const STUDENT_ID_MAX_LENGTH = 12;

const emptyProfile = {
  name: "",
  firstName: "",
  middleName: "",
  lastName: "",
  nameExtension: "",
  email: "",
  birthdate: "",
  sex: "",
  contactNumber: "",
  street: "",
  barangay: "",
  city: "",
  studentId: "",
  lrn: "",
  gradeLevel: "",
  section: "",
  adviser: "",
  schoolYear: "",
  employeeId: "",
  position: "",
  department: "",
  advisorySection: "",
  dateHired: "",
};

const inputClassName =
  "w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-50";

export default function AdminUserEdit() {
  const { role: roleParam, id } = useParams();
  const role = roleAliases[roleParam];
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [formData, setFormData] = useState(emptyProfile);
  const [loading, setLoading] = useState(true);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      if (!Object.hasOwn(roleLabels, role)) {
        setError("This account type cannot be edited.");
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError("");

        const profile =
          role === "student" ? await getStudent(id) : await getUser(id);

        if (role !== "student" && profile.role !== role) {
          throw new Error("The selected account does not match this account type.");
        }

        if (active) {
          setFormData({
            name: profile.name || "",
            firstName: profile.firstName || "",
            middleName: profile.middleName || "",
            lastName: profile.lastName || "",
            nameExtension: profile.nameExtension || "",
            email: profile.email || "",
            birthdate: profile.birthdate || "",
            sex: profile.sex || "",
            contactNumber: profile.contactNumber || "",
            street: profile.street || (!profile.barangay && !profile.city ? profile.address || "" : ""),
            barangay: profile.barangay || "",
            city: profile.city || "",
            studentId: profile.studentId || "",
            lrn: profile.lrn || (/^\d{12}$/.test(profile.studentId || "") ? profile.studentId : ""),
            gradeLevel: profile.gradeLevel ? String(profile.gradeLevel) : "",
            section: profile.section || "",
            adviser: profile.adviser || "",
            schoolYear: profile.schoolYear || "",
            employeeId: profile.employeeId || "",
            position: profile.position || "",
            department: profile.department || "",
            advisorySection: profile.advisorySection || "",
            dateHired: profile.dateHired || "",
          });
          setProfileLoaded(true);
        }
      } catch (loadError) {
        if (active) {
          setError(loadError.message || "Failed to load this profile.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadProfile();

    return () => {
      active = false;
    };
  }, [id, role]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    let nextValue = value;
    if (name === "studentId" || name === "lrn") {
      nextValue = value.replace(/\D/g, "").slice(0, STUDENT_ID_MAX_LENGTH);
    } else if (name === "contactNumber") {
      nextValue = sanitizeMobileInput(value);
    }

    setFormData((current) => ({
      ...current,
      [name]: nextValue,
    }));
  };

  const handleCancel = () => {
    navigate(`/admin/accounts/${role === "admin" ? "admins" : `${role}s`}`);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    const hasSplitNames = Boolean(formData.firstName.trim() || formData.lastName.trim());
    if (hasSplitNames) {
      if (!isValidName(formData.firstName) || !isValidName(formData.lastName)) {
        setError("First and last name must be 2–50 letters (spaces, hyphens, apostrophes, periods only).");
        return;
      }
      if (!isValidMiddleName(formData.middleName)) {
        setError("Middle name must be up to 50 letters (spaces, hyphens, apostrophes, periods only).");
        return;
      }
    } else if (!formData.name.trim()) {
      setError("Name is required.");
      return;
    }

    if (!formData.email.trim()) {
      setError("Email is required.");
      return;
    }

    if (formData.birthdate) {
      const birthMsg = validateBirthdate(formData.birthdate, role);
      if (birthMsg) {
        setError(birthMsg);
        return;
      }
    }

    if (formData.contactNumber && !isValidMobile(formData.contactNumber)) {
      setError("Contact number must be 11 digits starting with 09.");
      return;
    }

    const composedAddress = composeAddress(formData.street, formData.barangay, formData.city);
    if (composedAddress.length > 200) {
      setError("Combined address cannot exceed 200 characters.");
      return;
    }

    if (role === "student") {
      if (formData.studentId.trim().length !== STUDENT_ID_MAX_LENGTH) {
        setError(`Student ID / LRN must be exactly ${STUDENT_ID_MAX_LENGTH} digits.`);
        return;
      }
      if (formData.lrn.trim() && formData.lrn.trim().length !== STUDENT_ID_MAX_LENGTH) {
        setError(`LRN must be exactly ${STUDENT_ID_MAX_LENGTH} digits.`);
        return;
      }
      if (
        !formData.studentId.trim() ||
        !formData.gradeLevel ||
        !formData.section.trim() ||
        !formData.schoolYear.trim()
      ) {
        setError("Please complete all student enrollment fields.");
        return;
      }

      const gradeLevel = Number(formData.gradeLevel);
      if (!Number.isInteger(gradeLevel) || gradeLevel < 7 || gradeLevel > 12) {
        setError("Grade level must be between 7 and 12.");
        return;
      }
    }

    const composedFullName = hasSplitNames
      ? [
          collapseSpaces(formData.firstName),
          collapseSpaces(formData.middleName),
          collapseSpaces(formData.lastName),
          formData.nameExtension,
        ]
          .filter(Boolean)
          .join(" ")
      : collapseSpaces(formData.name);

    const commonPayload = {
      name: composedFullName,
      firstName: collapseSpaces(formData.firstName),
      middleName: collapseSpaces(formData.middleName),
      lastName: collapseSpaces(formData.lastName),
      nameExtension: formData.nameExtension,
      email: formData.email.trim(),
      birthdate: formData.birthdate,
      sex: formData.sex,
      contactNumber: formData.contactNumber.trim(),
      street: collapseSpaces(formData.street),
      barangay: collapseSpaces(formData.barangay),
      city: collapseSpaces(formData.city),
      address: composedAddress,
    };

    try {
      setSaving(true);

      if (role === "student") {
        await updateStudentProfile(id, {
          ...commonPayload,
          studentId: formData.studentId.trim(),
          lrn: formData.lrn.trim() || formData.studentId.trim(),
          gradeLevel: Number(formData.gradeLevel),
          section: formData.section.trim(),
          adviser: collapseSpaces(formData.adviser),
          schoolYear: formData.schoolYear.trim(),
        });
      } else {
        await updateUserProfile(id, {
          ...commonPayload,
          employeeId: collapseSpaces(formData.employeeId),
          position: collapseSpaces(formData.position),
          department: collapseSpaces(formData.department),
          ...(role === "teacher"
            ? {
                advisorySection: collapseSpaces(formData.advisorySection),
                dateHired: formData.dateHired,
              }
            : {}),
        });
      }

      showToast(`${roleLabels[role]} profile updated successfully.`, "success");
      navigate(`/admin/accounts/${role === "admin" ? "admins" : `${role}s`}`);
    } catch (saveError) {
      setError(saveError.message || "Failed to save profile changes.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border bg-white p-8 text-center text-sm text-gray-500 shadow-sm">
        Loading profile...
      </div>
    );
  }

  if (!profileLoaded) {
    return (
      <div className="max-w-2xl space-y-4 rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-gray-900">
          Edit {roleLabels[role] || "Account"} Profile
        </h1>
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error || "Failed to load this profile."}
        </div>
        <button
          type="button"
          onClick={handleCancel}
          className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Back to Accounts
        </button>
      </div>
    );
  }

  const todayIso = getTodayIso();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          Edit {roleLabels[role] || "Account"} Profile
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Update identity, contact, and school/employment details. Password and account status are managed separately.
        </p>
      </div>

      <div className="max-w-3xl rounded-xl border bg-white p-6 shadow-sm">
        {error && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Name & Personal */}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First Name">
              <input
                className={inputClassName}
                type="text"
                name="firstName"
                value={formData.firstName}
                onChange={handleChange}
                maxLength={50}
                disabled={saving}
                placeholder="First name"
              />
            </Field>

            <Field label="Middle Name">
              <input
                className={inputClassName}
                type="text"
                name="middleName"
                value={formData.middleName}
                onChange={handleChange}
                maxLength={50}
                disabled={saving}
                placeholder="Optional"
              />
            </Field>

            <Field label="Last Name">
              <input
                className={inputClassName}
                type="text"
                name="lastName"
                value={formData.lastName}
                onChange={handleChange}
                maxLength={50}
                disabled={saving}
                placeholder="Last name"
              />
            </Field>

            <Field label="Name Extension">
              <select
                className={`${inputClassName} bg-white`}
                name="nameExtension"
                value={formData.nameExtension}
                onChange={handleChange}
                disabled={saving}
              >
                {NAME_EXTENSIONS.map((ext) => (
                  <option key={ext || "none"} value={ext}>
                    {ext || "None"}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Birth Date">
              <input
                className={inputClassName}
                type="date"
                name="birthdate"
                max={todayIso}
                value={formData.birthdate}
                onChange={handleChange}
                disabled={saving}
              />
            </Field>

            <Field label="Sex">
              <select
                className={`${inputClassName} bg-white`}
                name="sex"
                value={formData.sex}
                onChange={handleChange}
                disabled={saving}
              >
                {SEX_OPTIONS.map((opt) => (
                  <option key={opt || "unspecified"} value={opt}>
                    {opt || "Not specified"}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email *">
              <input
                className={inputClassName}
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                minLength={5}
                maxLength={100}
                required
                disabled={saving}
                autoComplete="email"
              />
            </Field>

            <Field label="Contact Number (09XXXXXXXXX)">
              <input
                className={inputClassName}
                type="tel"
                inputMode="numeric"
                name="contactNumber"
                value={formData.contactNumber}
                onChange={handleChange}
                maxLength={11}
                placeholder="09123456789"
                disabled={saving}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Purok / Street">
              <input
                className={inputClassName}
                type="text"
                name="street"
                value={formData.street}
                onChange={handleChange}
                maxLength={80}
                disabled={saving}
              />
            </Field>
            <Field label="Barangay">
              <input
                className={inputClassName}
                type="text"
                name="barangay"
                value={formData.barangay}
                onChange={handleChange}
                maxLength={80}
                disabled={saving}
              />
            </Field>
            <Field label="City / Municipality">
              <input
                className={inputClassName}
                type="text"
                name="city"
                value={formData.city}
                onChange={handleChange}
                maxLength={80}
                disabled={saving}
              />
            </Field>
          </div>

          {role === "student" && (
            <div className="space-y-4 border-t pt-5">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
                School Information
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Student ID (12 digits) *">
                  <input
                    className={inputClassName}
                    type="text"
                    name="studentId"
                    value={formData.studentId}
                    onChange={handleChange}
                    minLength={STUDENT_ID_MAX_LENGTH}
                    maxLength={STUDENT_ID_MAX_LENGTH}
                    pattern="[0-9]{12}"
                    inputMode="numeric"
                    required
                    disabled={saving}
                  />
                </Field>

                <Field label="LRN (12 digits)">
                  <input
                    className={inputClassName}
                    type="text"
                    name="lrn"
                    value={formData.lrn}
                    onChange={handleChange}
                    maxLength={STUDENT_ID_MAX_LENGTH}
                    inputMode="numeric"
                    placeholder="12-digit LRN"
                    disabled={saving}
                  />
                </Field>

                <Field label="Grade Level *">
                  <select
                    className={`${inputClassName} bg-white`}
                    name="gradeLevel"
                    value={formData.gradeLevel}
                    onChange={handleChange}
                    required
                    disabled={saving}
                  >
                    <option value="">Select grade</option>
                    {[7, 8, 9, 10, 11, 12].map((grade) => (
                      <option key={grade} value={grade}>
                        Grade {grade}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Section *">
                  <input
                    className={inputClassName}
                    type="text"
                    name="section"
                    value={formData.section}
                    onChange={handleChange}
                    minLength={1}
                    maxLength={50}
                    required
                    disabled={saving}
                  />
                </Field>

                <Field label="Adviser">
                  <input
                    className={inputClassName}
                    type="text"
                    name="adviser"
                    value={formData.adviser}
                    onChange={handleChange}
                    maxLength={100}
                    disabled={saving}
                  />
                </Field>

                <Field label="School Year *">
                  <input
                    className={inputClassName}
                    type="text"
                    name="schoolYear"
                    value={formData.schoolYear}
                    onChange={handleChange}
                    minLength={9}
                    maxLength={9}
                    pattern="[0-9]{4}-[0-9]{4}"
                    required
                    disabled={saving}
                    placeholder="2026-2027"
                  />
                </Field>
              </div>
            </div>
          )}

          {(role === "teacher" || role === "admin") && (
            <div className="space-y-4 border-t pt-5">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
                {role === "teacher" ? "Employment Information" : "Administrative Details"}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Employee ID">
                  <input
                    className={inputClassName}
                    type="text"
                    name="employeeId"
                    value={formData.employeeId}
                    onChange={handleChange}
                    maxLength={50}
                    disabled={saving}
                  />
                </Field>

                <Field label="Position / Designation">
                  <input
                    className={inputClassName}
                    type="text"
                    name="position"
                    value={formData.position}
                    onChange={handleChange}
                    maxLength={100}
                    placeholder={role === "teacher" ? "e.g. Teacher III" : "e.g. School Registrar"}
                    disabled={saving}
                  />
                </Field>

                <Field label="Department">
                  <input
                    className={inputClassName}
                    type="text"
                    name="department"
                    value={formData.department}
                    onChange={handleChange}
                    maxLength={100}
                    placeholder={role === "teacher" ? "e.g. Mathematics Department" : "Administration"}
                    disabled={saving}
                  />
                </Field>

                {role === "teacher" && (
                  <>
                    <Field label="Advisory Section">
                      <input
                        className={inputClassName}
                        type="text"
                        name="advisorySection"
                        value={formData.advisorySection}
                        onChange={handleChange}
                        maxLength={100}
                        placeholder="e.g. Grade 10 - Emerald"
                        disabled={saving}
                      />
                    </Field>

                    <Field label="Date Hired">
                      <input
                        className={inputClassName}
                        type="date"
                        name="dateHired"
                        max={todayIso}
                        value={formData.dateHired}
                        onChange={handleChange}
                        disabled={saving}
                      />
                    </Field>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 border-t pt-5">
            <button
              type="button"
              onClick={handleCancel}
              disabled={saving}
              className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-gray-700">
        {label}
      </label>
      {children}
    </div>
  );
}
