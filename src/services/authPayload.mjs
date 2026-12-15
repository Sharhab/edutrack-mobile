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
