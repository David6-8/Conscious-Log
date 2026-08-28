# AWS Deployment Guidance

This repository contains the complete Conscious Log application source currently used by ChatGPT Sites. The user interface, API routes, Drizzle schema, 12 SQL migrations, and public assets are included.

The current runtime uses Cloudflare-compatible bindings:

- `DB` is a D1 SQLite database binding.
- `BUCKET` is an R2 object-storage binding.
- ChatGPT Sites injects authenticated-user headers and hosts the Worker output.

Those bindings are platform services, so an AWS deployment needs adapter work before production cutover.

## Recommended AWS architecture

| Current component | AWS target | Engineering action |
| --- | --- | --- |
| Vinext/Worker web application | ECS Fargate behind an Application Load Balancer | Confirm the container runtime, health check, port, and graceful shutdown behavior |
| D1 SQLite | Amazon RDS for PostgreSQL | Port the Drizzle schema and migrations, replace the D1 driver, and run a controlled data migration |
| R2 uploads | Private Amazon S3 bucket | Replace `BUCKET` calls with an S3 storage adapter and use short-lived signed URLs |
| Sites authentication headers | Cognito or the company's OIDC provider | Validate JWTs server-side and map users to tenant and role records |
| Sites environment values | AWS Secrets Manager and ECS task environment | Store API keys as secrets and keep non-secret settings in the task definition |
| Worker logs | CloudWatch Logs | Emit structured request, audit, and application logs |

## Deployment sequence

1. Create separate AWS accounts or environments for development, staging, and production.
2. Create a private ECR repository, VPC, public ALB subnets, private ECS/RDS subnets, security groups, an RDS PostgreSQL instance, and a private S3 bucket.
3. Add a PostgreSQL Drizzle adapter. Update `db/index.ts` and the API code that reads `env.DB`.
4. Add an S3 storage adapter. Update the upload, chunk, media, and preview routes that read `env.BUCKET`.
5. Add Cognito or OIDC middleware. Preserve the current tenant, membership, role, and audit checks in `lib/security.ts`.
6. Port and test all migrations against an empty PostgreSQL database, then test the D1 data conversion on a staging copy.
7. Build the container with `docker build -t conscious-log .` and run automated tests.
8. Push the image to ECR and deploy it to an ECS Fargate service behind HTTPS on the ALB.
9. Put runtime secrets in Secrets Manager, grant the ECS task role least-privilege access to S3 and the required secrets, and enable CloudWatch alarms.
10. Export D1 records and R2 objects, import them into RDS and S3, validate counts and checksums, then schedule the production cutover.

## CI/CD outline

A GitHub Actions workflow should run `npm ci`, `npm test`, a secret scan, and a container build. On an approved production release, it should authenticate to AWS through GitHub OIDC, push an immutable image tag to ECR, update the ECS task definition, wait for service stability, and run a health check.

## Required production checks

- No secrets are committed to the repository or container image.
- The database is encrypted, backed up, and inaccessible from public subnets.
- The S3 bucket blocks public access and uses server-side encryption.
- Tenant isolation and admin authorization tests pass for every API route.
- Upload limits, malware scanning, retention, and deletion behavior are documented.
- A rollback image and database rollback procedure are tested before cutover.

## Data that is not in this repository

Production D1 records and R2 uploads are not source files. Export them separately using the process in `docs/DATA_EXPORT.md`.

