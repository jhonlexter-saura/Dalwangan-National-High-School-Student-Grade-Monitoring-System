const API_URL = "http://localhost:5000/api/v1";

async function request(endpoint, options = {}) {
  const token = localStorage.getItem("dnhs_token");

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(endpoint.startsWith("/integrations") && sessionStorage.getItem("dnhs_integration_access")
        ? { "X-Integration-Access": sessionStorage.getItem("dnhs_integration_access") }
        : {}),
      ...(options.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.error || "Something went wrong");
    error.status = response.status;
    error.fieldErrors = data.fieldErrors;
    error.retryAfterSeconds = Number(data.retryAfterSeconds || response.headers.get("Retry-After")) || undefined;
    throw error;
  }

  return data;
}

// -----------------------------
// Classes
// -----------------------------

export function getClasses() {
  return request("/classes");
}

export function createClass(data) {
  return request("/classes", {
    method: "POST",
    body: JSON.stringify(data),
  });
}
export function getClassById(classId) {
  return request(`/classes/${classId}`);
}

export function updateClass(classId, data) {
  return request(`/classes/${classId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export function deleteClass(classId) {
  return request(`/classes/${classId}`, {
    method: "DELETE",
  });
}


export function getSubjectAssignments() {
  return request("/subjects/assignments");
}

export function getSubjectAssignmentsByClass(classId) {
  return request(`/subjects/assignments/class/${classId}`);
}

export function getSubjectAssignmentsByTeacher(userId) {
  return request(`/subjects/assignments/teacher/${userId}`);
}

export function createSubjectAssignment(data) {
  return request("/subjects/assignments", {
    method: "POST",
    body: JSON.stringify(data),
  });
}
export function deleteSubjectAssignment(assignmentId) {
  return request(`/subjects/assignments/${assignmentId}`, {
    method: "DELETE",
  });
}


export function updateSubjectAssignment(id, data) {
  return request(`/subjects/assignments/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

// -----------------------------
// Students
// -----------------------------

export function getStudents() {
  return request("/students");
}

export function getStudent(id) {
  return request(`/students/${id}`);
}

export function updateStudentProfile(id, data) {
  return request(`/students/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export function createStudent(data) {
  return request("/students", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function addStudentToClass(studentId, classId) {
  return request(`/students/${studentId}/classes/${classId}`, {
    method: "POST",
  });
}

export function removeStudentFromClass(studentId, classId) {
  return request(`/students/${studentId}/classes/${classId}`, {
    method: "DELETE",
  });
}

export function addStudentsToClass(studentIds, classId) {
  return request(`/students/batch/classes/${classId}`, {
    method: "POST",
    body: JSON.stringify({ studentIds }),
  });
}

// -----------------------------
// Activities
// -----------------------------

export function getActivities() {
  return request("/activities");
}

export function getActivitiesByClass(classId) {
  return request(`/activities/class/${classId}`);
}

export function getActivitiesByAssignment(assignmentId) {
  return request(`/activities/assignment/${assignmentId}`);
}

export function createActivity(data) {
  return request("/activities", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function updateActivity(activityId, data) {
  return request(`/activities/${activityId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export function deleteActivity(activityId) {
  return request(`/activities/${activityId}`, {
    method: "DELETE",
  });
}

// -----------------------------
// Scores
// -----------------------------

export function getScores() {
  return request("/scores");
}

export function getScoresByClass(classId) {
  return request(`/scores/class/${classId}`);
}

export function getScoresByActivity(activityId) {
  return request(`/scores/activity/${activityId}`);
}

export function saveScore(data) {
  return request("/scores", {
    method: "POST",
    body: JSON.stringify(data),
  });
}


export function getUsers() {
  return request("/users");
}

export function getUser(id) {
  return request(`/users/${id}`);
}

export function updateUserProfile(id, data) {
  return request(`/users/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export function createUser(data) {
  return request("/users", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function getTeachers() {
  return request("/users?role=teacher");
}

export function getAdmins() {
  return request("/users?role=admin");
}

export function loginUser(data) {
  return request("/auth/login", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function getAdminPasskeys() {
  return request("/auth/passkeys");
}

export function getPasskeyRegistrationOptions(password) {
  return request("/auth/passkeys/register/options", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}

export function verifyPasskeyRegistration(data) {
  return request("/auth/passkeys/register/verify", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function deleteAdminPasskey(id, password) {
  return request(`/auth/passkeys/${id}`, {
    method: "DELETE",
    body: JSON.stringify({ password }),
  });
}

export function getPasskeyLoginOptions(email) {
  return request("/auth/passkeys/login/options", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function verifyPasskeyLogin(data) {
  return request("/auth/passkeys/login/verify", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function forgotPassword(data) {
  return request("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function resetPassword(data) {
  return request("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function getClassesByTeacher(userId) {
  return request(`/classes/teacher/${userId}`);
}

export function createClassForTeacher(userId, data) {
  return request(`/classes/teacher/${userId}`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function addStudentToClassAsTeacher(
  studentId,
  classId,
  userId
) {
  return request(
    `/students/${studentId}/classes/${classId}/teacher/${userId}`,
    {
      method: "POST",
    }
  );
}

export function addStudentsToClassAsTeacher(
  studentIds,
  classId,
  userId
) {
  return request(
    `/students/batch/classes/${classId}/teacher/${userId}`,
    {
      method: "POST",
      body: JSON.stringify({ studentIds }),
    }
  );
}

export function getAcademicPeriods(schoolYear) {
  const query = schoolYear
    ? `?schoolYear=${encodeURIComponent(schoolYear)}`
    : "";

  return request(`/academic/periods${query}`);
}

export function createAcademicPeriod(data) {
  return request("/academic/periods", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function updateAcademicPeriod(id, data) {
  return request(`/academic/periods/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export function deleteAcademicPeriod(id) {
  return request(`/academic/periods/${id}`, { method: "DELETE" });
}

export function updateTeacherAccountStatus(id, status) {
  return request(`/users/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function updateStudentAccountStatus(id, status) {
  return request(`/students/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}


export async function getMyProfile() {
  return request("/users/me");
}

export async function updateMyProfile(profileData) {
  return request("/users/me", {
    method: "PATCH",
    body: JSON.stringify(profileData),
  });
}

export async function changeMyPassword(passwordData) {
  return request("/users/me/password", {
    method: "PATCH",
    body: JSON.stringify(passwordData),
  });
}

export async function uploadMyPhoto(photoData) {
  return request("/users/me/photo", {
    method: "POST",
    body: JSON.stringify({ photoData }),
  });
}

export async function deleteMyPhoto() {
  return request("/users/me/photo", {
    method: "DELETE",
  });
}

export function loginWithGoogle(credential) {
  return request("/auth/google", {
    method: "POST",
    body: JSON.stringify({ credential }),
  });
}

export function getPublicIntegrationSettings() {
  return request("/integrations/public");
}

export function getIntegrationSettings() {
  return request("/integrations");
}

export function requestIntegrationAccessCode(email) {
  return request("/integrations/security/access/request", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function verifyIntegrationAccessCode(challengeId, code) {
  return request("/integrations/security/access/verify", {
    method: "POST",
    body: JSON.stringify({ challengeId, code }),
  });
}

export function revokeIntegrationAccess() {
  return request("/integrations/security/access/revoke", {
    method: "POST",
  }).catch(() => {});
}

export function requestIntegrationChangeApproval(action, payload = {}) {
  return request("/integrations/security/approval/request", {
    method: "POST",
    body: JSON.stringify({ action, payload }),
  });
}

export function verifyIntegrationApproval(approvalId, pin, action, payload = {}) {
  return request("/integrations/security/approval/verify", {
    method: "POST",
    body: JSON.stringify({ action, payload }),
    headers: {
      "X-SU-Approval": approvalId,
      "X-SU-Pin": pin,
    },
  });
}

export function updateIntegrationSetting(key, enabled, approval) {
  return request("/integrations", {
    method: "PATCH",
    body: JSON.stringify({ [key]: enabled }),
    headers: {
      "X-SU-Approval": approval.approvalId,
      "X-SU-Pin": approval.pin,
    },
  });
}

export function updateCustomIntegrationConfig(customConfig, auth = {}) {
  const headers = {};
  if (auth.configToken) {
    headers["X-SU-Config-Token"] = auth.configToken;
  }
  if (auth.approvalId && auth.pin) {
    headers["X-SU-Approval"] = auth.approvalId;
    headers["X-SU-Pin"] = auth.pin;
  }
  return request("/integrations/config/custom", {
    method: "PUT",
    body: JSON.stringify({ customConfig }),
    headers,
  }).then((result) => {
    window.dispatchEvent(new Event("dnhs:integration-config-updated"));
    return result;
  });
}

export function testRecaptchaCredentials({ siteKey, secretKey, responseToken }) {
  return request("/integrations/test/recaptcha", {
    method: "POST",
    body: JSON.stringify({ siteKey, secretKey, responseToken }),
  });
}

export function testMailerCredentials({ emailUser, emailPassword }) {
  return request("/integrations/test/mailer", {
    method: "POST",
    body: JSON.stringify({ emailUser, emailPassword }),
  });
}

export function testGoogleCredentials({ googleClientId, googleClientSecret, googleTokenKey }) {
  return request("/integrations/test/google", {
    method: "POST",
    body: JSON.stringify({ googleClientId, googleClientSecret, googleTokenKey }),
  });
}

// -----------------------------
// Grades
// -----------------------------

/**
 * Fetch all students' grades for a class scoped to one academic period.
 * Returns { grades, complete, missingCategories, finalized, finalizedAt }.
 */
export function getClassGradesByPeriod(classId, periodId) {
  return request(`/grades/class/${classId}/period/${periodId}`);
}

/**
 * Lightweight check: is the gradebook complete & finalized?
 * Returns { complete, missingCategories, finalized, finalizedAt }.
 */
export function getGradebookStatus(classId, periodId) {
  return request(`/grades/class/${classId}/period/${periodId}/status`);
}

export function getAssignmentGradebook(assignmentId, periodId) {
  return request(`/grades/assignment/${assignmentId}/period/${periodId}`);
}

export function getAssignmentGradebookStatus(assignmentId, periodId) {
  return request(`/grades/assignment/${assignmentId}/period/${periodId}/status`);
}

export function finalizeSubjectGradebook(assignmentId, periodId) {
  return request(`/grades/assignment/${assignmentId}/period/${periodId}/finalize`, {
    method: "POST",
  }).then((result) => {
    window.dispatchEvent(new Event("dnhs:notifications-updated"));
    return result;
  });
}

export function unlockSubjectGradebook(assignmentId, periodId) {
  return request(`/grades/assignment/${assignmentId}/period/${periodId}/unlock`, {
    method: "POST",
  }).then((result) => {
    window.dispatchEvent(new Event("dnhs:notifications-updated"));
    return result;
  });
}

/**
 * Finalizes the gradebook for a class + period.
 */
export function finalizeGradebook(classId, periodId) {
  return request(`/grades/class/${classId}/period/${periodId}/finalize`, {
    method: "POST",
  }).then((result) => {
    window.dispatchEvent(new Event("dnhs:notifications-updated"));
    return result;
  });
}

/**
 * Admin: unlock a finalized gradebook for a class + period.
 */
export function unlockGradebook(classId, periodId) {
  return request(`/grades/class/${classId}/period/${periodId}/unlock`, {
    method: "POST",
  }).then((result) => {
    window.dispatchEvent(new Event("dnhs:notifications-updated"));
    return result;
  });
}

export function getMyNotifications() {
  return request("/notifications/me");
}

export function markNotificationRead(notificationId) {
  return request(`/notifications/${notificationId}/read`, { method: "PATCH" }).then((result) => {
    window.dispatchEvent(new Event("dnhs:notifications-updated"));
    return result;
  });
}

export function markAllNotificationsRead() {
  return request("/notifications/all/read", { method: "PATCH" }).then((result) => {
    window.dispatchEvent(new Event("dnhs:notifications-updated"));
    return result;
  });
}

/**
 * Student: fetch all finalized grades across all enrolled classes.
 */
export function getMyGrades() {
  return request("/grades/student/me");
}

export function getStudentDashboardData() {
  return request("/grades/student/me/dashboard");
}

// -----------------------------
// Audit Logs (Admin only)
// -----------------------------

export function getAuditLogs(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "" && value !== null) {
      query.set(key, String(value));
    }
  });
  const qs = query.toString();
  return request(`/audit/logs${qs ? `?${qs}` : ""}`);
}

export function getAuditLogDetail(id) {
  return request(`/audit/logs/${id}`);
}

export async function exportAuditLogs(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "" && value !== null) {
      query.set(key, String(value));
    }
  });
  const token = localStorage.getItem("dnhs_token");
  const response = await fetch(`${API_URL}/audit/logs/export?${query.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Unable to export audit records.");
  }
  return response.blob();
}

export async function getAuditLogExportData(params = {}) {
  const query = new URLSearchParams();
  Object.entries({ ...params, format: "json" }).forEach(([key, value]) => {
    if (value !== undefined && value !== "" && value !== null) query.set(key, String(value));
  });
  const token = localStorage.getItem("dnhs_token");
  const response = await fetch(`${API_URL}/audit/logs/export?${query.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Unable to export audit records.");
  return data;
}

export function getAuditLogsExportUrl(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "" && value !== null) {
      query.set(key, String(value));
    }
  });
  const token = localStorage.getItem("dnhs_token");
  if (token) query.set("_token", token);
  const qs = query.toString();
  return `http://localhost:5000/api/v1/audit/logs/export${qs ? `?${qs}` : ""}`;
}

export function getApiData() {
  return request("/data");
}

// -----------------------------
// Google Drive & Sheets Integration
// -----------------------------

export function getGoogleIntegrationStatus() {
  return request("/integrations/google/status", { cache: "no-store" });
}

export function getGoogleConnectUrl(returnTo = "", approval) {
  return request("/integrations/google/connect", {
    method: "POST",
    body: JSON.stringify({ returnTo }),
    headers: approval ? {
      "X-SU-Approval": approval.approvalId,
      "X-SU-Pin": approval.pin,
    } : {},
  });
}

export async function getAdminGoogleConnectUrl(returnTo = "") {
  const { approvalId } = await requestIntegrationChangeApproval("google-connect");
  const pin = window.prompt("Enter the one-time Google Drive approval PIN shared by the super user:");
  if (!pin) throw new Error("Google Drive connection was cancelled.");
  return getGoogleConnectUrl(returnTo, { approvalId, pin: pin.trim() });
}

export function disconnectGoogle(approval) {
  return request("/integrations/google/disconnect", {
    method: "POST",
    headers: approval ? {
      "X-SU-Approval": approval.approvalId,
      "X-SU-Pin": approval.pin,
    } : {},
  });
}

export function saveReportToGoogleDrive({ fileName, mimeType, fileData, reportType, description, convertToGoogleSheet }) {
  return request("/exports/google/drive", {
    method: "POST",
    body: JSON.stringify({
      fileName,
      mimeType,
      fileData,
      reportType,
      description,
      convertToGoogleSheet,
    }),
  });
}

export function exportReportToGoogleSheets({ title, sheetName, headers, rows, reportType }) {
  return request("/exports/google/sheets", {
    method: "POST",
    body: JSON.stringify({
      title,
      sheetName,
      headers,
      rows,
      reportType,
    }),
  });
}
