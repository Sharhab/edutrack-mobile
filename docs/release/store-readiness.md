# EduTrack Mobile release readiness

This checklist is a release gate, not a statement that the app is already store-ready.

## Build configuration

- [x] Expo Router and Android/iOS app identifiers are configured.
- [x] EAS development, preview and production profiles are defined.
- [ ] Set the real `EAS_PROJECT_ID` in the EAS environment.
- [ ] Set `EXPO_PUBLIC_API_BASE_URL` to the production API origin.
- [ ] Set `EXPO_PUBLIC_PAYSTACK_CALLBACK_URL` to the deployed callback strategy. The default custom scheme is `edutrack://payment-return`; verify Paystack and both operating systems open the app reliably before production.
- [ ] Configure iOS signing, App Store Connect credentials and Android Play Console service credentials.
- [ ] Generate development and preview builds before requesting store review.

## Backend dependencies

- [ ] Review, test, merge and deploy backend mobile-device-session PR #4.
- [ ] Review, test, merge and deploy backend academic-context PR #5, parent-payment ownership PR #6, offline-sync PR #7, report-card PR #8, push-notification PR #9, CBT draft-editing PR #10, parent-password PR #11 and audited score-adjustment PR #12.
- [ ] Review, test, merge and deploy backend offline-sync/idempotency changes before enabling automatic attendance synchronization in production.
- [ ] Confirm production CORS, rate limits, JWT, refresh-token rotation and mobile session revocation.
- [ ] Confirm tenant isolation and role permissions for all five roles.

## Security and privacy

- [x] Store access and refresh tokens in Expo SecureStore.
- [x] Keep offline operational data partitioned by account and school.
- [ ] Verify account deletion, password reset, device revocation and logout behavior.
- [ ] Complete App Store privacy labels and Google Play Data safety disclosures.
- [ ] Publish and link the privacy policy and terms of service.
- [ ] Verify photo-library and location permission prompts match the feature actually being used.
- [ ] Confirm no API secrets, signing credentials or service-role keys are bundled in the app.

## Functional test matrix

Test both Android and iOS, on physical devices, for:

- [ ] School administrator, teacher, student, parent and super administrator login.
- [ ] Access-token expiry, refresh rotation, refresh replay, revoked-device handling and logout.
- [ ] School tenant isolation, role-based navigation and account switching.
- [ ] Offline read cache, offline attendance draft, reconnect synchronization and conflict handling.
- [ ] Student enrollment, CSV import, credential generation, password reset and printable login slips.\n- [ ] New-school onboarding, free-trial activation, paid subscription checkout and Paystack return verification.
- [ ] Teacher/parent creation, class assignment and parent-to-student access.
- [ ] Academic periods, subjects, grading scales, trait assessments and report-card display.
- [ ] CBT exam creation, attempt submission, answer review and result synchronization.
- [ ] School fee plans, invoices, manual payments, receipts and Paystack return deep links.
- [ ] Push notification registration, tap routing and permission denial.
- [ ] School logo/signature/stamp upload, document printing and PDF sharing.

## Store submission

- [ ] Verify app icon, splash screen, screenshots, descriptions, support URL and age rating.
- [ ] Confirm iOS privacy manifest and Android permission declarations.
- [ ] Test on minimum supported OS versions and small-screen devices.
- [ ] Run production build, install, smoke tests and crash/log review.
- [ ] Submit only after the backend dependencies and all critical tests pass.
