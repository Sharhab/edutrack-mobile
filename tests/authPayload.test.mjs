import test from "node:test";
import assert from "node:assert/strict";
import {
  buildStudentLoginPayload,
  buildTeacherLoginPayload,
  buildEmailLoginPayload,
  buildLoginRequest,
  normalizeAuthSession,
} from "../src/services/authPayload.mjs";

test("student login trims admission number and normalizes optional school slug", () => {
  assert.deepEqual(
    buildStudentLoginPayload({
      admissionNumber: "  ADM/001  ",
      password: "secret",
      tenantSlug: "  GreenField ",
    }),
    { admissionNumber: "ADM/001", password: "secret", tenantSlug: "greenfield" },
  );
});

test("student login omits an empty optional school slug", () => {
  assert.deepEqual(
    buildStudentLoginPayload({ admissionNumber: "ADM/002", password: "secret", tenantSlug: "  " }),
    { admissionNumber: "ADM/002", password: "secret" },
  );
});

test("teacher login preserves the identifier and normalizes school slug", () => {
  assert.deepEqual(
    buildTeacherLoginPayload({
      identifier: "  EMP-007 ",
      password: "secret",
      tenantSlug: " North-Campus ",
    }),
    { identifier: "EMP-007", password: "secret", tenantSlug: "north-campus" },
  );
});

test("teacher email login can omit the optional school slug", () => {
  assert.deepEqual(
    buildTeacherLoginPayload({ identifier: "teacher@example.com", password: "secret" }),
    { identifier: "teacher@example.com", password: "secret" },
  );
});

test("admin and parent email login normalizes email and uses backend identifier field", () => {
  assert.deepEqual(
    buildEmailLoginPayload({ email: "  ADMIN@Example.COM ", password: "secret" }),
    { identifier: "admin@example.com", password: "secret" },
  );
});

test("student login routes to the student endpoint with the scoped payload", () => {
  assert.deepEqual(
    buildLoginRequest({
      role: "student",
      admissionNumber: " ADM-10 ",
      password: "secret",
      tenantSlug: " River-School ",
    }),
    {
      path: "/auth/student-login",
      method: "POST",
      body: { admissionNumber: "ADM-10", password: "secret", tenantSlug: "river-school" },
    },
  );
});

test("teacher login routes to the shared login endpoint with Employee ID and school slug", () => {
  assert.deepEqual(
    buildLoginRequest({
      role: "teacher",
      identifier: " EMP-10 ",
      password: "secret",
      tenantSlug: " River-School ",
    }),
    {
      path: "/auth/login",
      method: "POST",
      body: { identifier: "EMP-10", password: "secret", tenantSlug: "river-school" },
    },
  );
});

test("school admin login routes to shared login endpoint using normalized email identifier", () => {
  assert.deepEqual(
    buildLoginRequest({ role: "school_admin", email: " ADMIN@EXAMPLE.COM ", password: "secret" }),
    {
      path: "/auth/login",
      method: "POST",
      body: { identifier: "admin@example.com", password: "secret" },
    },
  );
});

const allowedRoles = ["super_admin", "school_admin", "teacher", "student", "parent"];
const validLoginResponse = {
  token: "access-token",
  refreshToken: "refresh-token",
  user: {
    _id: "user-123",
    schoolId: "school-456",
    studentId: "student-789",
    firstName: "Amina",
    lastName: "Bello",
    email: "amina@example.com",
    role: "student",
    mustChangePassword: true,
  },
};

test("session validation rejects a missing access token", () => {
  assert.throws(
    () => normalizeAuthSession({ ...validLoginResponse, token: " " }, "student", allowedRoles),
    /incomplete mobile session/,
  );
});

test("session validation rejects a missing refresh token", () => {
  assert.throws(
    () => normalizeAuthSession({ ...validLoginResponse, refreshToken: "" }, "student", allowedRoles),
    /incomplete mobile session/,
  );
});

test("session validation rejects unsupported account roles", () => {
  assert.throws(
    () => normalizeAuthSession({
      ...validLoginResponse,
      user: { ...validLoginResponse.user, role: "unknown_role" },
    }, "student", allowedRoles),
    /unsupported account role/,
  );
});

test("session validation rejects responses without an account ID", () => {
  assert.throws(
    () => normalizeAuthSession({
      ...validLoginResponse,
      user: { ...validLoginResponse.user, id: "", _id: "" },
    }, "student", allowedRoles),
    /valid account ID/,
  );
});

test("session validation rejects a different account type", () => {
  assert.throws(
    () => normalizeAuthSession(validLoginResponse, "teacher", allowedRoles),
    /different account type/,
  );
});

test("session validation normalizes a valid response and preserves account context", () => {
  assert.deepEqual(
    normalizeAuthSession(validLoginResponse, "student", allowedRoles),
    {
      token: "access-token",
      refreshToken: "refresh-token",
      user: {
        id: "user-123",
        role: "student",
        schoolId: "school-456",
        studentId: "student-789",
        firstName: "Amina",
        lastName: "Bello",
        email: "amina@example.com",
        mustChangePassword: true,
      },
    },
  );
});
