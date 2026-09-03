# Security and privacy

## Supported version

Security fixes currently target the latest published release.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting for this repository. Do not open a public Issue for a vulnerability that could expose local files, execute code, or reveal timetable data.

Include the affected version, reproduction steps, expected behavior, and impact. Do not attach a real timetable unless every personal field has been removed.

## Local data model

- OCR reads PNG and JPG files on the local machine.
- The application does not contain a timetable upload endpoint.
- Courses, notes, settings, and reminder history live in Electron's user-data directory.
- OCR images are selected by the user and are not copied into the repository.

The portable executable is not code-signed yet, so Windows may display a SmartScreen warning. Download releases only from this repository and compare the release source before running builds from third parties.
