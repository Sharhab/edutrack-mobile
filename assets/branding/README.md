# EduTrack by Globstand brand assets

These are the official **product/store brand** assets for EduTrack by Globstand.

## Included vector masters

- `edutrack-icon.svg`: square app/store icon master (1024 × 1024 viewBox).
- `adaptive-icon-foreground.svg`: Android adaptive launcher foreground artwork with transparent background and safe-zone spacing.
- `edutrack-wordmark.svg`: horizontal product wordmark for marketing and product-owned surfaces.

## Store export targets

Export the square icon master to:
- Apple App Store: PNG, 1024 × 1024 px, RGB, no transparency.
- Google Play: PNG, 512 × 512 px, 32-bit PNG.

Export `adaptive-icon-foreground.svg` to a transparent 1024 × 1024 PNG for Android launcher foreground artwork. Use the brand navy `#071B49` as the adaptive icon background. Android launcher masks are applied by the operating system; do not bake rounded corners into the adaptive foreground.

SVGs are the editable, resolution-independent source masters. The stores and Expo native app configuration require raster PNG exports for app icons; do not point Expo's app icon fields directly at these SVG files.

## Strict school-logo separation

**Never use these Globstand/EduTrack brand assets in any place reserved for a school's own logo.**

In particular, do not substitute them for tenant-uploaded school branding in:
- school profile/settings logo fields or school portals;
- report cards, report-card PDFs, result sheets or transcripts;
- receipts, invoices, fee statements or payment documents;
- attendance exports, certificates, letters or other school-generated documents.

Those surfaces must continue to use the active school's own uploaded logo and existing tenant-specific branding. If a school has not uploaded a logo, preserve the existing neutral/default school-logo behavior; do not insert the EduTrack product icon as a replacement.

Use these assets only for the EduTrack app icon, launcher icon, product-owned login/onboarding/splash surfaces where appropriate, and EduTrack marketing/store listings. A product attribution such as “Powered by EduTrack by Globstand” may be shown separately where product attribution is already appropriate, but it must never replace the school's identity.

## Brand palette

- Deep navy: `#071B49`
- Blue: `#087FC3`
- Cyan: `#16B9E8`
- Gold: `#F5A900`
- White: `#FFFFFF`

The installed app label remains **EduTrack**. Store-facing title: **EduTrack by Globstand**.
