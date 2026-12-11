# FreshMart

FreshMart is a containerised supermarket management starter for three Kigali branches. It includes a web dashboard, REST API, PostgreSQL inventory/sales/loyalty/supplier-order schema, automated tests, CI/release pipelines, and local Kubernetes/Helm deployment definitions.

## Database configuration

The backend uses the installed `pg` driver. Copy `.env.example` to `.env` and set `DB_NAME`, `DB_USER`, and `DB_PASSWORD` to match your local PostgreSQL 19 database. `.env` is ignored by Git; do not commit it or put real credentials in `.env.example`.

To run the Node.js app directly against your existing local database:

```powershell
Copy-Item .env.example .env
# Edit .env with the PostgreSQL credentials you created for freshmart_db.
npm ci
npm start
```

The server loads `.env`, tests the database connection before listening, and exits with a logged connection error if the database is unavailable or authentication fails. Once running, `http://localhost:3000/health` checks database availability. `DATABASE_URL` can be set instead of the individual `DB_*` connection variables.

## Run locally with Docker Compose

Install Docker Desktop, then from the project directory:

```powershell
Copy-Item .env.example .env
# Edit .env and set a private DB_PASSWORD before sharing/deploying.
docker compose up --build -d
docker compose ps
```

Compose starts its own PostgreSQL container and the API; the API connects to the `db` service. The container initializes `db/init.sql` only when its data volume is first created. It does not modify or reuse your already-installed PostgreSQL database. The container database is published on host port 5433 by default, avoiding a conflict with local PostgreSQL on port 5432; change `DB_FORWARD_PORT` if needed.

Open [http://localhost:3000](http://localhost:3000). The dashboard shows live inventory and the current branch's daily sales. To stop the app while preserving container database data, run `docker compose down`; add `-v` only when intentionally deleting that volume.

## REST API

| Method | Path | Purpose |
|---|---|---|
| GET, POST | `/api/products` | List inventory; create a product |
| GET | `/api/suppliers` | List suppliers |
| POST | `/api/orders` | Create a supplier purchase order |
| GET | `/api/loyalty/:phone` | Look up a loyalty customer |
| POST | `/api/loyalty` | Register a loyalty customer |
| POST | `/api/sales` | Record a sale, decrement stock, award points |
| GET | `/api/reports/daily?branch=...` | Daily branch sales totals |

Sale JSON: `{"items":[{"productId":1,"quantity":2}],"customerId":1}`. Loyalty earns one point per completed 1,000 RWF. The API uses parameterized SQL and database transactions for stock/sales updates.

## Tests and SAST

```powershell
npm ci
npm test
npm run check
docker compose up -d db
$env:TEST_DATABASE_URL = "postgres://postgres:your-db-password@localhost:5433/freshmart_db"
npm run test:integration
docker compose down
```

Integration tests check database health, read suppliers, create and read products and loyalty customers, create purchase orders and sales, verify stock/points/reports, and clean up their test records. Set `TEST_DATABASE_URL` to a database initialized with `db/init.sql`; the example above targets the Compose database. Unit tests require Node.js 20+. SAST runs with Semgrep (`p/javascript`) in both CI pipelines.

## GitHub Actions releases

`.github/workflows/release.yml` runs unit/integration tests and SAST for pull requests and pushes. Push a version tag (for example `v1.0.0`) to build/publish `ghcr.io/<owner>/<repository>` and create a GitHub Release. The workflow's `GITHUB_TOKEN` needs package write and release permissions (configured in the workflow).

## Jenkins pipeline

`Jenkinsfile` preserves six stages: checkout, install/unit tests, integration tests, Semgrep SAST, GHCR image publish, and Helm deployment. The integration stage gives each Jenkins build a distinct Compose project name and host port, waits for the PostgreSQL health check with `docker compose up --wait`, then runs `npm run test:integration`. Cleanup uses `docker compose down` without `-v`, so the build-specific PostgreSQL volume and its data are retained.

Configure the Jenkins agent with:

- Pipeline, Git, Credentials, and Credentials Binding plugins. Add GitHub Branch Source only if using a multibranch pipeline.
- Node.js 20+ with npm, Docker CLI with Compose v2, a running Docker daemon, Helm 3, and `kubectl`. The Jenkins agent must be allowed to use that daemon.
- A GitHub repository connection/credential if the repository is private.
- Username/password Jenkins credential ID `ghcr-credentials`, using a GHCR username and a token allowed to publish packages.
- Secret file credential ID `freshmart-kubeconfig`, containing a kubeconfig authorized to deploy to the target namespace.
- A Kubernetes Secret named `freshmart-db` in the `freshmart` namespace, containing `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `DATABASE_URL`. Provision it through your secret-management process; Helm references it rather than receiving passwords through command-line values.

Set `GITHUB_REPOSITORY` for the image name if the default `your-org/freshmart` is not correct. Configure credentials in Jenkins or Kubernetes; do not put real passwords or tokens in the Jenkinsfile or repository.

Create a Pipeline or Multibranch Pipeline job pointing at the repository’s `Jenkinsfile`, then run a build. On `main`, the image publish and Helm deploy stages run; other branches still run tests and SAST. The integration test volume is isolated by project name and retained by cleanup, so it is not the local Compose database volume.

## Local Kubernetes with Minikube

Install Minikube, `kubectl`, and Helm; start the cluster and load a locally built image:

```powershell
minikube start
docker build -t ghcr.io/your-org/freshmart:local .
minikube image load ghcr.io/your-org/freshmart:local
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/postgres.yaml
kubectl apply -f k8s/app.yaml
kubectl -n freshmart set image deployment/freshmart freshmart=ghcr.io/your-org/freshmart:local
kubectl -n freshmart rollout status statefulset/postgres
kubectl -n freshmart rollout status deployment/freshmart
minikube service freshmart -n freshmart
```

Before deploying outside a disposable local cluster, replace the example database passwords and image reference, store credentials as Kubernetes Secrets via your secret manager, and configure durable storage, backups, TLS/Ingress, and resource limits for each branch. Kubernetes init scripts run only when the PostgreSQL data directory is first created.

## Helm

The chart under `helm/freshmart` packages the app, PostgreSQL StatefulSet/PVC, service, probes, and rolling application deployment:

```powershell
helm lint ./helm/freshmart
kubectl -n freshmart create secret generic freshmart-db `
  --from-literal=POSTGRES_DB=freshmart --from-literal=POSTGRES_USER=freshmart `
  --from-literal=POSTGRES_PASSWORD='replace-me' `
  --from-literal=DATABASE_URL='postgres://freshmart:replace-me@freshmart-postgres:5432/freshmart'
helm upgrade --install freshmart ./helm/freshmart --namespace freshmart --create-namespace `
  --set image.repository=ghcr.io/your-org/freshmart --set image.tag=local `
  --set database.existingSecret=freshmart-db
kubectl -n freshmart rollout status deployment/freshmart
minikube service freshmart -n freshmart
```

Use distinct `branchName` values and branch-specific database/secret configuration for Kigali Central, Kimironko, and Nyabugogo. The included sample chart values are for local learning, not production secret management.
