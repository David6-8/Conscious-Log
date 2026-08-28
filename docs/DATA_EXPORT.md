# Production Data and Upload Export

The Git repository contains application code and static assets. It does not contain user records from the production D1 database or user-uploaded objects from R2.

Before moving production traffic:

1. Export every D1 table to a versioned, encrypted transfer location.
2. Record table row counts and primary-key ranges before and after import.
3. Export R2 objects while preserving object keys, content types, sizes, and custom metadata.
4. Produce SHA-256 checksums for exported objects and verify them after the S3 upload.
5. Keep tenant identifiers and object ownership relationships unchanged.
6. Run the import in staging first and test login, timeline, flags, uploads, audio, AI processing, and admin reporting.
7. Schedule a final write freeze, capture the last incremental export, complete the import, and retain the encrypted rollback copy under the approved retention policy.

Do not place production exports, credentials, API keys, or real `.env` files in GitHub.

