export function buildStudentLoginPayload({ admissionNumber, password, tenantSlug }) {
  const slug = tenantSlug?.trim();
  return {
    admissionNumber: admissionNumber.trim(),
    password,
    ...(slug ? { tenantSlug: slug.toLowerCase() } : {}),
  };
}

export function buildTeacherLoginPayload({ identifier, password, tenantSlug }) {
  const slug = tenantSlug?.trim();
  return {
    identifier: identifier.trim(),
    password,
    ...(slug ? { tenantSlug: slug.toLowerCase() } : {}),
  };
}

export function buildEmailLoginPayload({ email, password }) {
  return { identifier: email.trim().toLowerCase(), password };
}

export function buildLoginRequest(input) {
  if (input.role === "student") {
    return { path: "/auth/student-login", method: "POST", body: buildStudentLoginPayload(input) };
  }
  if (input.role === "teacher") {
    return { path: "/auth/login", method: "POST", body: buildTeacherLoginPayload(input) };
  }
  return { path: "/auth/login", method: "POST", body: buildEmailLoginPayload(input) };
}

export function normalizeAuthSession(result, expectedRole, allowedRoles) {
  if (!result?.token?.trim() || !result.refreshToken?.trim()) {
    throw new Error("The server returned an incomplete mobile session. Please update the EduTrack API and try again.");
  }
  if (!result.user?.role || !allowedRoles.includes(result.user.role)) {
    throw new Error("The server returned an unsupported account role. Sign in again or contact your school administrator.");
  }
  if (result.user.role !== expectedRole) {
    throw new Error("These credentials belong to a different account type. Choose the correct role and try again.");
  }
  const userId = String(result.user.id ?? result.user._id ?? "").trim();
  if (!userId) throw new Error("The server returned a session without a valid account ID.");
  return {
    token: result.token,
    refreshToken: result.refreshToken,
    user: {
      id: userId,
      role: result.user.role,
      schoolId: result.user.schoolId ? String(result.user.schoolId) : null,
      ...(result.user.studentId ? { studentId: String(result.user.studentId) } : {}),
      firstName: result.user.firstName,
      lastName: result.user.lastName,
      email: result.user.email,
      mustChangePassword: Boolean(result.user.mustChangePassword),
    },
  };
}
