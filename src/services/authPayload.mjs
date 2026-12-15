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
