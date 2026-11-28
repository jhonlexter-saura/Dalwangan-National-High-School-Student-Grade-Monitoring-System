import { useEffect, useRef, useState } from "react";
import {
  UserRound,
  Mail,
  Phone,
  MapPin,
  CalendarDays,
  Edit2,
  Save,
  X,
  Loader2,
  Briefcase,
  GraduationCap,
  ShieldCheck,
  Users,
  Lock,
  Camera,
  Trash2,
  Eye,
  EyeOff,
  AlertCircle,
  Hash,
  BookOpen,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  getMyProfile,
  updateMyProfile,
  changeMyPassword,
  uploadMyPhoto,
  deleteMyPhoto,
} from "../services/schoolDataService";
import {
  NAME_EXTENSIONS,
  SEX_OPTIONS,
  collapseSpaces,
  composeAddress,
  formatFullName,
  formatRoleSummary,
  getAvatarUrl,
  getTodayIso,
  sanitizeMobileInput,
  validatePasswordForm,
  validatePhotoFile,
  validateProfileForm,
} from "../utils/profileValidation";

const ROLE_TITLES = {
  student: "Student Account",
  teacher: "Teacher Account",
  admin: "Administrator Account",
};

const INPUT_BASE =
  "mt-1 w-full rounded-lg border px-3.5 py-2.5 text-sm outline-none transition";
const INPUT_EDITABLE =
  `${INPUT_BASE} border-slate-300 bg-white text-slate-900 focus:border-[#000062] focus:ring-2 focus:ring-[#000062]/15`;
const INPUT_DISABLED =
  `${INPUT_BASE} cursor-not-allowed border-slate-200 bg-slate-50 text-slate-500`;
const INPUT_ERROR =
  `${INPUT_BASE} border-red-400 bg-red-50/30 text-slate-900 focus:border-red-500 focus:ring-2 focus:ring-red-100`;

function mapProfileToForm(profile) {
  let street = profile.street || "";
  let barangay = profile.barangay || "";
  let city = profile.city || "";

  // Graceful fallback if legacy account only stored single `address`
  if (!street && !barangay && !city && profile.address) {
    street = profile.address;
  }

  return {
    firstName: profile.firstName || "",
    middleName: profile.middleName || "",
    lastName: profile.lastName || "",
    nameExtension: profile.nameExtension || "",
    birthdate: profile.birthdate || "",
    sex: profile.sex || "",
    email: profile.email || "",
    contactNumber: profile.contactNumber || "",
    street,
    barangay,
    city,
    address: profile.address || "",
    // Student fields
    lrn: profile.lrn || "",
    studentId: profile.studentId || "",
    gradeLevel: profile.gradeLevel ? `Grade ${profile.gradeLevel}` : "",
    section: profile.section || "",
    adviser: profile.adviser || "",
    schoolYear: profile.schoolYear || "",
    guardianName: profile.guardianName || "",
    guardianRelationship: profile.guardianRelationship || "",
    guardianContact: profile.guardianContact || "",
    // Teacher / Admin fields
    employeeId: profile.employeeId || "",
    position: profile.position || "",
    department: profile.department || "",
    advisorySection: profile.advisorySection || "",
    dateHired: profile.dateHired || "",
    subjectsTaught: Array.isArray(profile.subjectsTaught) ? profile.subjectsTaught : [],
    status: profile.status || "active",
  };
}

function FieldLabel({ icon: Icon, label, required = false, htmlFor }) {
  return (
    <label
      htmlFor={htmlFor}
      className="flex items-center gap-1.5 text-sm font-medium text-slate-700"
    >
      {Icon && <Icon size={15} className="shrink-0 text-[#000062]/70" />}
      <span>{label}</span>
      {required && <span className="text-red-500" aria-hidden="true">*</span>}
    </label>
  );
}

function FieldError({ message }) {
  if (!message) return null;
  return (
    <p className="mt-1 text-xs font-medium text-red-600" role="alert">
      {message}
    </p>
  );
}

function LockedNote({ text = "Contact your administrator to change this." }) {
  return <p className="mt-1 text-xs text-slate-400">{text}</p>;
}

function SectionCard({ icon: Icon, title, subtitle, children }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-start gap-3 border-b border-slate-100 px-6 py-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#000062]/5 text-[#000062]">
          <Icon size={18} />
        </span>
        <div>
          <h2 className="font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
      </div>
      <div className="p-6">{children}</div>
    </section>
  );
}

function scrollToFirstError(container, errors) {
  if (!container || !errors) return;
  const errorKeys = new Set(Object.keys(errors).filter((k) => Boolean(errors[k])));
  if (errorKeys.size === 0) return;

  if (errorKeys.has("address")) {
    errorKeys.add("city");
  }

  window.requestAnimationFrame(() => {
    const controls = container.querySelectorAll("input, select, textarea");
    for (const control of controls) {
      const key = control.name || control.id;
      if (key && errorKeys.has(key)) {
        control.scrollIntoView({ behavior: "smooth", block: "center" });
        if (!control.disabled) {
          control.focus({ preventScroll: true });
        }
        return;
      }
    }
  });
}

export default function ProfilePage({ role: propRole, children }) {
  const { user, updateUser } = useAuth();
  const { showToast } = useToast();
  const role = propRole || user?.role || "student";

  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(() => mapProfileToForm(user || {}));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const formRef = useRef(null);

  // Photo state
  const fileInputRef = useRef(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [imgFailed, setImgFailed] = useState(false);

  // Change password state
  const pwFormRef = useRef(null);
  const pwAlertRef = useRef(null);
  const [pwForm, setPwForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [pwErrors, setPwErrors] = useState({});
  const [pwGeneralError, setPwGeneralError] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [showPw, setShowPw] = useState({
    current: false,
    next: false,
    confirm: false,
  });

  useEffect(() => {
    let cancelled = false;

    getMyProfile()
      .then((data) => {
        if (cancelled) return;
        setProfile(data);
        setForm(mapProfileToForm(data));
        setLoadError("");
        setImgFailed(false);
        updateUser?.(data);
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err.message || "Unable to load your profile.";
          setLoadError(msg);
          showToast(msg, "error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [updateUser, showToast]);

  const handleFieldChange = (event) => {
    const { name, value } = event.target;
    const nextValue =
      name === "contactNumber" || name === "guardianContact"
        ? sanitizeMobileInput(value)
        : value;

    setForm((prev) => ({ ...prev, [name]: nextValue }));
    setFieldErrors((prev) => {
      if (!prev[name] && !(name === "street" || name === "barangay" || name === "city")) {
        return prev;
      }
      const next = { ...prev };
      delete next[name];
      if (name === "street" || name === "barangay" || name === "city") {
        delete next.address;
      }
      return next;
    });
  };

  const handleStartEdit = () => {
    setFieldErrors({});
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    if (profile) {
      setForm(mapProfileToForm(profile));
    }
    setFieldErrors({});
    setIsEditing(false);
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();

    const validation = validateProfileForm(form, role);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      showToast("Please fix the highlighted fields before saving.", "warning");
      scrollToFirstError(formRef.current, validation.errors);
      return;
    }

    const payload =
      role === "student"
        ? {
            contactNumber: form.contactNumber.trim(),
            street: collapseSpaces(form.street),
            barangay: collapseSpaces(form.barangay),
            city: collapseSpaces(form.city),
            address: composeAddress(form.street, form.barangay, form.city),
            guardianName: collapseSpaces(form.guardianName),
            guardianRelationship: collapseSpaces(form.guardianRelationship),
            guardianContact: form.guardianContact.trim(),
          }
        : {
            firstName: collapseSpaces(form.firstName),
            middleName: collapseSpaces(form.middleName),
            lastName: collapseSpaces(form.lastName),
            nameExtension: form.nameExtension,
            birthdate: form.birthdate,
            sex: form.sex,
            contactNumber: form.contactNumber.trim(),
            street: collapseSpaces(form.street),
            barangay: collapseSpaces(form.barangay),
            city: collapseSpaces(form.city),
            address: composeAddress(form.street, form.barangay, form.city),
          };

    try {
      setSaving(true);
      const updated = await updateMyProfile(payload);
      setProfile(updated);
      setForm(mapProfileToForm(updated));
      setFieldErrors({});
      setIsEditing(false);
      updateUser?.(updated);
      showToast("Profile updated successfully.", "success");
    } catch (err) {
      if (err.fieldErrors && typeof err.fieldErrors === "object") {
        setFieldErrors(err.fieldErrors);
        scrollToFirstError(formRef.current, err.fieldErrors);
      }
      showToast(err.message || "Unable to save your profile.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoSelected = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setPhotoError("");
    const validationMsg = validatePhotoFile(file);
    if (validationMsg) {
      setPhotoError(validationMsg);
      showToast(validationMsg, "warning");
      return;
    }

    try {
      setPhotoUploading(true);
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Unable to read selected image."));
        reader.readAsDataURL(file);
      });

      const updated = await uploadMyPhoto(dataUrl);
      setProfile(updated);
      setImgFailed(false);
      updateUser?.(updated);
      showToast("Profile photo updated.", "success");
    } catch (err) {
      const msg = err.message || "Failed to upload profile photo.";
      setPhotoError(msg);
      showToast(msg, "error");
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleRemovePhoto = async () => {
    try {
      setPhotoUploading(true);
      setPhotoError("");
      const updated = await deleteMyPhoto();
      setProfile(updated);
      updateUser?.(updated);
      showToast("Profile photo removed.", "success");
    } catch (err) {
      const msg = err.message || "Failed to remove profile photo.";
      setPhotoError(msg);
      showToast(msg, "error");
    } finally {
      setPhotoUploading(false);
    }
  };

  const handlePasswordChange = async (event) => {
    event.preventDefault();
    setPwGeneralError("");

    const check = validatePasswordForm(pwForm);
    if (!check.valid) {
      setPwErrors(check.errors);
      showToast("Please check the highlighted password fields.", "warning");
      scrollToFirstError(pwFormRef.current, check.errors);
      return;
    }

    try {
      setPwSaving(true);
      setPwErrors({});
      await changeMyPassword(pwForm);
      setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      showToast("Your password has been changed.", "success");
    } catch (err) {
      const msg = err.message || "Unable to update password.";
      if (err.fieldErrors && typeof err.fieldErrors === "object") {
        setPwErrors(err.fieldErrors);
        scrollToFirstError(pwFormRef.current, err.fieldErrors);
      } else {
        window.requestAnimationFrame(() => {
          pwAlertRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
      }
      setPwGeneralError(msg);
      showToast(msg, "error");
    } finally {
      setPwSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
        Loading your profile...
      </div>
    );
  }

  const displayProfile = profile || user || {};
  const displayName = formatFullName(
    isEditing && role !== "student" ? { ...displayProfile, ...form } : displayProfile
  );
  const avatarInitial = displayName.charAt(0).toUpperCase() || "U";
  const avatarSrc = !imgFailed ? getAvatarUrl(displayProfile.photoUrl) : "";
  const summaryLine = formatRoleSummary(displayProfile, role);
  const canEditPersonal = isEditing && role !== "student";
  const todayIso = getTodayIso();

  const combinedAddressLen = composeAddress(form.street, form.barangay, form.city).length;

  const getFieldClass = (fieldName, editable) => {
    if (editable && fieldErrors[fieldName]) return INPUT_ERROR;
    return editable ? INPUT_EDITABLE : INPUT_DISABLED;
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* ==================== HERO CARD ==================== */}
      <section className="relative overflow-hidden rounded-2xl bg-[#000062] p-6 text-white shadow-lg sm:p-8">
        <div className="flex flex-col items-center gap-6 md:flex-row">
          {/* Avatar + Photo Upload */}
          <div className="relative shrink-0">
            <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-[#EABE3E] text-3xl font-bold text-[#000062] shadow-md">
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={displayName}
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{avatarInitial}</span>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png"
              onChange={handlePhotoSelected}
              className="hidden"
              aria-label="Upload profile photo"
            />

            <button
              type="button"
              disabled={photoUploading}
              onClick={() => fileInputRef.current?.click()}
              title="Upload JPG or PNG photo (max 2 MB)"
              aria-label="Upload profile photo"
              className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#000062] bg-[#EABE3E] text-[#000062] shadow transition hover:bg-amber-300 disabled:opacity-60"
            >
              {photoUploading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Camera size={14} />
              )}
            </button>
          </div>

          {/* Name & Role Summary */}
          <div className="min-w-0 flex-1 text-center md:text-left">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#EABE3E]">
              {ROLE_TITLES[role] || "Account Profile"}
            </p>
            <h1 className="mt-1 break-words text-2xl font-bold sm:text-3xl">
              {displayName}
            </h1>
            <p className="mt-1 text-sm text-white/80">{summaryLine}</p>
            <div className="mx-auto mt-3 h-1 w-16 rounded-full bg-[#EABE3E] md:mx-0" />

            <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-xs text-white/70 md:justify-start">
              <button
                type="button"
                disabled={photoUploading}
                onClick={() => fileInputRef.current?.click()}
                className="underline decoration-[#EABE3E]/60 underline-offset-2 hover:text-white"
              >
                {displayProfile.photoUrl ? "Change photo" : "Upload photo (JPG/PNG, max 2 MB)"}
              </button>
              {displayProfile.photoUrl && (
                <button
                  type="button"
                  disabled={photoUploading}
                  onClick={handleRemovePhoto}
                  className="inline-flex items-center gap-1 text-red-200 hover:text-white"
                >
                  <Trash2 size={12} />
                  Remove photo
                </button>
              )}
            </div>
            {photoError && (
              <p className="mt-2 text-xs font-medium text-red-200" role="alert">
                {photoError}
              </p>
            )}
          </div>

          {/* Edit / Save / Cancel Controls */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {!isEditing ? (
              <button
                type="button"
                onClick={handleStartEdit}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#000062] shadow transition hover:bg-slate-100"
              >
                <Edit2 size={16} />
                Edit Profile
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20 disabled:opacity-50"
                >
                  <X size={16} />
                  Cancel
                </button>
                <button
                  type="submit"
                  form="shared-profile-form"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#EABE3E] px-5 py-2.5 text-sm font-semibold text-[#000062] shadow transition hover:bg-amber-300 disabled:opacity-60"
                >
                  {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  {saving ? "Saving..." : "Save changes"}
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Load Failure Alert */}
      {loadError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          <AlertCircle size={18} className="shrink-0 text-red-600" />
          <span>{loadError}</span>
        </div>
      )}

      {/* ==================== PROFILE FORM ==================== */}
      <form ref={formRef} id="shared-profile-form" onSubmit={handleSaveProfile} className="space-y-6">
        {/* 1. Personal Information */}
        <SectionCard
          icon={UserRound}
          title="Personal Information"
          subtitle={
            role === "student"
              ? "Personal identity fields are managed by your school administrator."
              : "Fields marked with * are required when editing."
          }
        >
          {role === "student" && displayProfile.legacyName && !form.firstName && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              Current stored name: <strong>{displayProfile.legacyName}</strong>. Contact your administrator to split this into First, Middle, and Last name.
            </div>
          )}

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <FieldLabel icon={UserRound} label="First name" required={role !== "student"} htmlFor="firstName" />
              <input
                id="firstName"
                name="firstName"
                type="text"
                value={form.firstName}
                onChange={handleFieldChange}
                disabled={!canEditPersonal}
                placeholder={role === "student" ? "Not set" : "Enter first name"}
                maxLength={50}
                className={getFieldClass("firstName", canEditPersonal)}
              />
              <FieldError message={fieldErrors.firstName} />
              {role === "student" && <LockedNote />}
            </div>

            <div>
              <FieldLabel icon={UserRound} label="Middle name" htmlFor="middleName" />
              <input
                id="middleName"
                name="middleName"
                type="text"
                value={form.middleName}
                onChange={handleFieldChange}
                disabled={!canEditPersonal}
                placeholder={role === "student" ? "Not set" : "Optional"}
                maxLength={50}
                className={getFieldClass("middleName", canEditPersonal)}
              />
              <FieldError message={fieldErrors.middleName} />
            </div>

            <div>
              <FieldLabel icon={UserRound} label="Last name" required={role !== "student"} htmlFor="lastName" />
              <input
                id="lastName"
                name="lastName"
                type="text"
                value={form.lastName}
                onChange={handleFieldChange}
                disabled={!canEditPersonal}
                placeholder={role === "student" ? "Not set" : "Enter last name"}
                maxLength={50}
                className={getFieldClass("lastName", canEditPersonal)}
              />
              <FieldError message={fieldErrors.lastName} />
              {role === "student" && <LockedNote />}
            </div>

            <div>
              <FieldLabel icon={UserRound} label="Name extension" htmlFor="nameExtension" />
              <select
                id="nameExtension"
                name="nameExtension"
                value={form.nameExtension}
                onChange={handleFieldChange}
                disabled={!canEditPersonal}
                className={getFieldClass("nameExtension", canEditPersonal)}
              >
                {NAME_EXTENSIONS.map((ext) => (
                  <option key={ext || "none"} value={ext}>
                    {ext || "None"}
                  </option>
                ))}
              </select>
              <FieldError message={fieldErrors.nameExtension} />
            </div>

            <div>
              <FieldLabel icon={CalendarDays} label="Birth date" htmlFor="birthdate" />
              <input
                id="birthdate"
                name="birthdate"
                type="date"
                max={todayIso}
                value={form.birthdate}
                onChange={handleFieldChange}
                disabled={!canEditPersonal}
                className={getFieldClass("birthdate", canEditPersonal)}
              />
              <FieldError message={fieldErrors.birthdate} />
              {role === "student" && <LockedNote />}
            </div>

            <div>
              <FieldLabel icon={Users} label="Sex" htmlFor="sex" />
              <select
                id="sex"
                name="sex"
                value={form.sex}
                onChange={handleFieldChange}
                disabled={!canEditPersonal}
                className={getFieldClass("sex", canEditPersonal)}
              >
                {SEX_OPTIONS.map((opt) => (
                  <option key={opt || "unspecified"} value={opt}>
                    {opt || "Not specified"}
                  </option>
                ))}
              </select>
              <FieldError message={fieldErrors.sex} />
              {role === "student" && <LockedNote />}
            </div>
          </div>
        </SectionCard>

        {/* 2. Role-specific Section */}
        {role === "student" && (
          <SectionCard
            icon={GraduationCap}
            title="School Information"
            subtitle="Enrollment and academic details managed by your school administrator."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <FieldLabel icon={Hash} label="LRN (12 digits)" htmlFor="lrn" />
                <input id="lrn" type="text" disabled value={form.lrn || "—"} className={INPUT_DISABLED} />
                <LockedNote />
              </div>

              <div>
                <FieldLabel icon={Hash} label="Student ID" htmlFor="studentId" />
                <input id="studentId" type="text" disabled value={form.studentId || "—"} className={INPUT_DISABLED} />
                <LockedNote />
              </div>

              <div>
                <FieldLabel icon={GraduationCap} label="Grade level" htmlFor="gradeLevel" />
                <input id="gradeLevel" type="text" disabled value={form.gradeLevel || "Unassigned"} className={INPUT_DISABLED} />
                <LockedNote />
              </div>

              <div>
                <FieldLabel icon={BookOpen} label="Section" htmlFor="section" />
                <input id="section" type="text" disabled value={form.section || "Unassigned"} className={INPUT_DISABLED} />
                <LockedNote />
              </div>

              <div>
                <FieldLabel icon={UserRound} label="Adviser" htmlFor="adviser" />
                <input id="adviser" type="text" disabled value={form.adviser || "Unassigned"} className={INPUT_DISABLED} />
                <LockedNote />
              </div>

              <div>
                <FieldLabel icon={CalendarDays} label="School year" htmlFor="schoolYear" />
                <input id="schoolYear" type="text" disabled value={form.schoolYear || "—"} className={INPUT_DISABLED} />
                <LockedNote />
              </div>
            </div>
          </SectionCard>
        )}

        {role === "teacher" && (
          <SectionCard
            icon={Briefcase}
            title="Employment Information"
            subtitle="Faculty assignment details managed by your school administrator."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <FieldLabel icon={Hash} label="Employee ID" htmlFor="employeeId" />
                <input id="employeeId" type="text" disabled value={form.employeeId || "—"} className={INPUT_DISABLED} />
                <LockedNote />
              </div>

              <div>
                <FieldLabel icon={Briefcase} label="Position / Designation" htmlFor="position" />
                <input id="position" type="text" disabled value={form.position || "—"} className={INPUT_DISABLED} />
                <LockedNote />
              </div>

              <div>
                <FieldLabel icon={BookOpen} label="Department" htmlFor="department" />
                <input id="department" type="text" disabled value={form.department || "—"} className={INPUT_DISABLED} />
                <LockedNote />
              </div>

              <div>
                <FieldLabel icon={Users} label="Advisory section" htmlFor="advisorySection" />
                <input id="advisorySection" type="text" disabled value={form.advisorySection || "None"} className={INPUT_DISABLED} />
                <LockedNote />
              </div>

              <div>
                <FieldLabel icon={CalendarDays} label="Date hired" htmlFor="dateHired" />
                <input id="dateHired" type="text" disabled value={form.dateHired || "—"} className={INPUT_DISABLED} />
                <LockedNote />
              </div>

              <div>
                <FieldLabel icon={GraduationCap} label="Subjects taught" />
                <div className="mt-1 flex min-h-[42px] flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  {form.subjectsTaught.length ? (
                    form.subjectsTaught.map((subject) => (
                      <span
                        key={subject}
                        className="rounded-full bg-[#000062]/10 px-2.5 py-0.5 text-xs font-medium text-[#000062]"
                      >
                        {subject}
                      </span>
                    ))
                  ) : (
                    <span className="text-sm text-slate-400">No subjects assigned</span>
                  )}
                </div>
                <LockedNote />
              </div>
            </div>
          </SectionCard>
        )}

        {role === "admin" && (
          <SectionCard
            icon={ShieldCheck}
            title="Administrative Information"
            subtitle="System role and administrative credentials."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <FieldLabel icon={Hash} label="Employee ID" htmlFor="adminEmployeeId" />
                <input id="adminEmployeeId" type="text" disabled value={form.employeeId || "—"} className={INPUT_DISABLED} />
                <LockedNote text="Updated via Admin Account Management." />
              </div>

              <div>
                <FieldLabel icon={Briefcase} label="Position / Role" htmlFor="adminPosition" />
                <input id="adminPosition" type="text" disabled value={form.position || "Administrator"} className={INPUT_DISABLED} />
                <LockedNote text="Updated via Admin Account Management." />
              </div>

              <div>
                <FieldLabel icon={BookOpen} label="Department" htmlFor="adminDepartment" />
                <input id="adminDepartment" type="text" disabled value={form.department || "Administration"} className={INPUT_DISABLED} />
                <LockedNote text="Updated via Admin Account Management." />
              </div>

              <div>
                <FieldLabel icon={ShieldCheck} label="Account status" htmlFor="adminStatus" />
                <input
                  id="adminStatus"
                  type="text"
                  disabled
                  value={form.status === "active" ? "Active" : "Inactive"}
                  className={`${INPUT_DISABLED} capitalize`}
                />
              </div>
            </div>
          </SectionCard>
        )}

        {/* 3. Contact Information */}
        <SectionCard
          icon={Phone}
          title="Contact Information"
          subtitle="Keep your mobile number and residential address up to date."
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <FieldLabel icon={Mail} label="Email address" htmlFor="email" />
              <input
                id="email"
                name="email"
                type="email"
                value={form.email}
                disabled
                className={INPUT_DISABLED}
              />
              <LockedNote
                text={
                  role === "admin"
                    ? "Contact another administrator to change your email."
                    : "Contact your administrator to change this."
                }
              />
            </div>

            <div>
              <FieldLabel icon={Phone} label="Contact number" htmlFor="contactNumber" />
              <input
                id="contactNumber"
                name="contactNumber"
                type="tel"
                inputMode="numeric"
                maxLength={11}
                value={form.contactNumber}
                onChange={handleFieldChange}
                disabled={!isEditing}
                placeholder="09123456789"
                className={getFieldClass("contactNumber", isEditing)}
              />
              <FieldError message={fieldErrors.contactNumber} />
              <p className="mt-1 text-xs text-slate-400">11-digit PH mobile number starting with 09</p>
            </div>

            <div>
              <FieldLabel icon={MapPin} label="Purok / Street" htmlFor="street" />
              <input
                id="street"
                name="street"
                type="text"
                maxLength={80}
                value={form.street}
                onChange={handleFieldChange}
                disabled={!isEditing}
                placeholder="e.g. Purok 3, Rizal St."
                className={getFieldClass("street", isEditing)}
              />
              <FieldError message={fieldErrors.street} />
            </div>

            <div>
              <FieldLabel icon={MapPin} label="Barangay" htmlFor="barangay" />
              <input
                id="barangay"
                name="barangay"
                type="text"
                maxLength={80}
                value={form.barangay}
                onChange={handleFieldChange}
                disabled={!isEditing}
                placeholder="e.g. Brgy. Dalwangan"
                className={getFieldClass("barangay", isEditing)}
              />
              <FieldError message={fieldErrors.barangay} />
            </div>

            <div className="sm:col-span-2">
              <FieldLabel icon={MapPin} label="City / Municipality" htmlFor="city" />
              <input
                id="city"
                name="city"
                type="text"
                maxLength={80}
                value={form.city}
                onChange={handleFieldChange}
                disabled={!isEditing}
                placeholder="e.g. Malaybalay City"
                className={getFieldClass("city", isEditing)}
              />
              <FieldError message={fieldErrors.city || fieldErrors.address} />
              <p className="mt-1 text-xs text-slate-400">
                Combined address: {combinedAddressLen}/200 characters
              </p>
            </div>
          </div>
        </SectionCard>

        {/* 4. Guardian Information (Student only) */}
        {role === "student" && (
          <SectionCard
            icon={Users}
            title="Guardian Information"
            subtitle="Emergency contact and parent or guardian details."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <FieldLabel icon={UserRound} label="Guardian name" htmlFor="guardianName" />
                <input
                  id="guardianName"
                  name="guardianName"
                  type="text"
                  maxLength={50}
                  value={form.guardianName}
                  onChange={handleFieldChange}
                  disabled={!isEditing}
                  placeholder="Enter parent or guardian name"
                  className={getFieldClass("guardianName", isEditing)}
                />
                <FieldError message={fieldErrors.guardianName} />
              </div>

              <div>
                <FieldLabel icon={Users} label="Relationship" htmlFor="guardianRelationship" />
                <input
                  id="guardianRelationship"
                  name="guardianRelationship"
                  type="text"
                  maxLength={50}
                  value={form.guardianRelationship}
                  onChange={handleFieldChange}
                  disabled={!isEditing}
                  placeholder="e.g. Mother, Father, Aunt"
                  className={getFieldClass("guardianRelationship", isEditing)}
                />
                <FieldError message={fieldErrors.guardianRelationship} />
              </div>

              <div className="sm:col-span-2">
                <FieldLabel icon={Phone} label="Guardian contact number" htmlFor="guardianContact" />
                <input
                  id="guardianContact"
                  name="guardianContact"
                  type="tel"
                  inputMode="numeric"
                  maxLength={11}
                  value={form.guardianContact}
                  onChange={handleFieldChange}
                  disabled={!isEditing}
                  placeholder="09123456789"
                  className={getFieldClass("guardianContact", isEditing)}
                />
                <FieldError message={fieldErrors.guardianContact} />
                <p className="mt-1 text-xs text-slate-400">11-digit PH mobile number starting with 09</p>
              </div>
            </div>
          </SectionCard>
        )}

        {/* Bottom Save Bar when editing */}
        {isEditing && (
          <div className="flex justify-end gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-4 shadow-sm">
            <button
              type="button"
              onClick={handleCancelEdit}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <X size={16} />
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#000062] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#000080] disabled:opacity-60"
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              {saving ? "Saving..." : "Save changes"}
            </button>
          </div>
        )}
      </form>

      {/* ==================== CHANGE PASSWORD ==================== */}
      <SectionCard
        icon={Lock}
        title="Change Password"
        subtitle="Minimum 8 characters, must differ from your current password."
      >
        <form ref={pwFormRef} onSubmit={handlePasswordChange} className="space-y-4">
          {pwGeneralError && (
            <div
              ref={pwAlertRef}
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              <AlertCircle size={16} className="shrink-0 text-red-600" />
              <span>{pwGeneralError}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <FieldLabel icon={Lock} label="Current password" required htmlFor="currentPassword" />
              <div className="relative">
                <input
                  id="currentPassword"
                  type={showPw.current ? "text" : "password"}
                  autoComplete="current-password"
                  value={pwForm.currentPassword}
                  onChange={(e) => {
                    setPwForm((p) => ({ ...p, currentPassword: e.target.value }));
                    setPwErrors((p) => ({ ...p, currentPassword: "" }));
                    setPwGeneralError("");
                  }}
                  className={`${pwErrors.currentPassword ? INPUT_ERROR : INPUT_EDITABLE} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => ({ ...s, current: !s.current }))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showPw.current ? "Hide current password" : "Show current password"}
                >
                  {showPw.current ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <FieldError message={pwErrors.currentPassword} />
            </div>

            <div>
              <FieldLabel icon={Lock} label="New password" required htmlFor="newPassword" />
              <div className="relative">
                <input
                  id="newPassword"
                  type={showPw.next ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  value={pwForm.newPassword}
                  onChange={(e) => {
                    setPwForm((p) => ({ ...p, newPassword: e.target.value }));
                    setPwErrors((p) => ({ ...p, newPassword: "" }));
                    setPwGeneralError("");
                  }}
                  className={`${pwErrors.newPassword ? INPUT_ERROR : INPUT_EDITABLE} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => ({ ...s, next: !s.next }))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showPw.next ? "Hide new password" : "Show new password"}
                >
                  {showPw.next ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <FieldError message={pwErrors.newPassword} />
            </div>

            <div>
              <FieldLabel icon={Lock} label="Confirm new password" required htmlFor="confirmPassword" />
              <div className="relative">
                <input
                  id="confirmPassword"
                  type={showPw.confirm ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  value={pwForm.confirmPassword}
                  onChange={(e) => {
                    setPwForm((p) => ({ ...p, confirmPassword: e.target.value }));
                    setPwErrors((p) => ({ ...p, confirmPassword: "" }));
                    setPwGeneralError("");
                  }}
                  className={`${pwErrors.confirmPassword ? INPUT_ERROR : INPUT_EDITABLE} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => ({ ...s, confirm: !s.confirm }))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showPw.confirm ? "Hide confirm password" : "Show confirm password"}
                >
                  {showPw.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <FieldError message={pwErrors.confirmPassword} />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={pwSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#000062] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#000080] disabled:opacity-60"
            >
              {pwSaving ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
              {pwSaving ? "Updating..." : "Update password"}
            </button>
          </div>
        </form>
      </SectionCard>

      {/* Role-specific trailing sections (e.g. PasskeyManagement for Admin) */}
      {children}
    </div>
  );
}
