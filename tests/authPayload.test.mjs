import test from "node:test";
import assert from "node:assert/strict";
import {
  buildStudentLoginPayload,
  buildTeacherLoginPayload,
  buildEmailLoginPayload,
  buildLoginRequest,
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
