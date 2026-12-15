import test from "node:test";
import assert from "node:assert/strict";
import {
  buildStudentLoginPayload,
  buildTeacherLoginPayload,
  buildEmailLoginPayload,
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
