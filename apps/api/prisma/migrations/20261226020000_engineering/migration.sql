-- AlterTable
ALTER TABLE "people_files" ADD COLUMN     "bug_id" UUID;

-- CreateTable
CREATE TABLE "eng_bugs" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "steps" TEXT NOT NULL,
    "expected" TEXT NOT NULL,
    "actual" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'reported',
    "environment" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "device" TEXT,
    "verification" TEXT,
    "reported_by_id" UUID NOT NULL,
    "assignee_id" UUID,
    "qa_id" UUID,
    "task_id" UUID,
    "release_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "eng_bugs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eng_releases" (
    "id" UUID NOT NULL,
    "version" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "apps" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'draft',
    "commit" TEXT,
    "features" TEXT,
    "fixes" TEXT,
    "known_issues" TEXT,
    "rollback" TEXT,
    "created_by_id" UUID NOT NULL,
    "released_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "eng_releases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eng_signatures" (
    "id" UUID NOT NULL,
    "release_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "commit" TEXT NOT NULL,
    "approve" BOOLEAN NOT NULL,
    "by_id" UUID NOT NULL,
    "note" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eng_signatures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eng_links" (
    "id" UUID NOT NULL,
    "bug_id" UUID,
    "release_id" UUID,
    "task_id" UUID,
    "kind" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eng_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eng_deployments" (
    "id" UUID NOT NULL,
    "app" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "version" TEXT,
    "commit" TEXT NOT NULL,
    "branch" TEXT,
    "status" TEXT NOT NULL,
    "healthy" BOOLEAN,
    "source" TEXT NOT NULL,
    "by_id" UUID,
    "release_id" UUID,
    "url" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eng_deployments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eng_incidents" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'detected',
    "service" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "impact" TEXT NOT NULL,
    "cause" TEXT,
    "resolution" TEXT,
    "postmortem" TEXT,
    "owner_id" UUID,
    "deployment_id" UUID,
    "created_by_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "eng_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eng_events" (
    "id" UUID NOT NULL,
    "target_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "from" TEXT,
    "to" TEXT,
    "text" TEXT,
    "by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eng_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eng_assets" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "provider" TEXT,
    "purpose" TEXT,
    "environment" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "verified_on" DATE,
    "owner_id" UUID,
    "renews_on" DATE,
    "auto_renew" BOOLEAN,
    "url" TEXT,
    "secret_ref" TEXT,
    "details" TEXT,
    "checked_at" TIMESTAMPTZ(3),
    "check_ok" BOOLEAN,
    "check_note" TEXT,
    "certificate_until" TIMESTAMPTZ(3),
    "removed_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "eng_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eng_costs" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "asset_id" UUID,
    "every" TEXT NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "file_id" UUID,
    "by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMPTZ(3),
    "voided_by_id" UUID,
    "void_reason" TEXT,

    CONSTRAINT "eng_costs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eng_budgets" (
    "currency" TEXT NOT NULL,
    "monthly_minor" BIGINT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "eng_budgets_pkey" PRIMARY KEY ("currency")
);

-- CreateIndex
CREATE UNIQUE INDEX "eng_bugs_code_key" ON "eng_bugs"("code");

-- CreateIndex
CREATE INDEX "eng_bugs_status_severity_idx" ON "eng_bugs"("status", "severity");

-- CreateIndex
CREATE INDEX "eng_bugs_assignee_id_idx" ON "eng_bugs"("assignee_id");

-- CreateIndex
CREATE INDEX "eng_bugs_qa_id_idx" ON "eng_bugs"("qa_id");

-- CreateIndex
CREATE INDEX "eng_bugs_task_id_idx" ON "eng_bugs"("task_id");

-- CreateIndex
CREATE INDEX "eng_bugs_release_id_idx" ON "eng_bugs"("release_id");

-- CreateIndex
CREATE UNIQUE INDEX "eng_releases_version_key" ON "eng_releases"("version");

-- CreateIndex
CREATE INDEX "eng_releases_status_idx" ON "eng_releases"("status");

-- CreateIndex
CREATE INDEX "eng_signatures_release_id_idx" ON "eng_signatures"("release_id");

-- CreateIndex
CREATE UNIQUE INDEX "eng_links_bug_id_kind_ref_key" ON "eng_links"("bug_id", "kind", "ref");

-- CreateIndex
CREATE UNIQUE INDEX "eng_links_release_id_kind_ref_key" ON "eng_links"("release_id", "kind", "ref");

-- CreateIndex
CREATE UNIQUE INDEX "eng_links_task_id_kind_ref_key" ON "eng_links"("task_id", "kind", "ref");

-- CreateIndex
CREATE INDEX "eng_deployments_environment_app_created_at_idx" ON "eng_deployments"("environment", "app", "created_at");

-- CreateIndex
CREATE INDEX "eng_deployments_commit_idx" ON "eng_deployments"("commit");

-- CreateIndex
CREATE INDEX "eng_deployments_release_id_idx" ON "eng_deployments"("release_id");

-- CreateIndex
CREATE UNIQUE INDEX "eng_incidents_code_key" ON "eng_incidents"("code");

-- CreateIndex
CREATE INDEX "eng_incidents_status_started_at_idx" ON "eng_incidents"("status", "started_at");

-- CreateIndex
CREATE INDEX "eng_incidents_owner_id_idx" ON "eng_incidents"("owner_id");

-- CreateIndex
CREATE INDEX "eng_incidents_deployment_id_idx" ON "eng_incidents"("deployment_id");

-- CreateIndex
CREATE INDEX "eng_events_target_id_created_at_idx" ON "eng_events"("target_id", "created_at");

-- CreateIndex
CREATE INDEX "eng_assets_owner_id_idx" ON "eng_assets"("owner_id");

-- CreateIndex
CREATE INDEX "eng_assets_renews_on_idx" ON "eng_assets"("renews_on");

-- CreateIndex
CREATE UNIQUE INDEX "eng_costs_file_id_key" ON "eng_costs"("file_id");

-- CreateIndex
CREATE INDEX "eng_costs_month_idx" ON "eng_costs"("month");

-- CreateIndex
CREATE INDEX "eng_costs_asset_id_idx" ON "eng_costs"("asset_id");

-- CreateIndex
CREATE INDEX "people_files_bug_id_idx" ON "people_files"("bug_id");

-- AddForeignKey
ALTER TABLE "people_files" ADD CONSTRAINT "people_files_bug_id_fkey" FOREIGN KEY ("bug_id") REFERENCES "eng_bugs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_bugs" ADD CONSTRAINT "eng_bugs_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_bugs" ADD CONSTRAINT "eng_bugs_qa_id_fkey" FOREIGN KEY ("qa_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_bugs" ADD CONSTRAINT "eng_bugs_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_bugs" ADD CONSTRAINT "eng_bugs_release_id_fkey" FOREIGN KEY ("release_id") REFERENCES "eng_releases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_signatures" ADD CONSTRAINT "eng_signatures_release_id_fkey" FOREIGN KEY ("release_id") REFERENCES "eng_releases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_links" ADD CONSTRAINT "eng_links_bug_id_fkey" FOREIGN KEY ("bug_id") REFERENCES "eng_bugs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_links" ADD CONSTRAINT "eng_links_release_id_fkey" FOREIGN KEY ("release_id") REFERENCES "eng_releases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_links" ADD CONSTRAINT "eng_links_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_deployments" ADD CONSTRAINT "eng_deployments_release_id_fkey" FOREIGN KEY ("release_id") REFERENCES "eng_releases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_incidents" ADD CONSTRAINT "eng_incidents_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_incidents" ADD CONSTRAINT "eng_incidents_deployment_id_fkey" FOREIGN KEY ("deployment_id") REFERENCES "eng_deployments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_assets" ADD CONSTRAINT "eng_assets_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_costs" ADD CONSTRAINT "eng_costs_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "eng_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eng_costs" ADD CONSTRAINT "eng_costs_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "people_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Codes people can say aloud.
CREATE SEQUENCE "eng_bug_code_seq";
CREATE SEQUENCE "eng_incident_code_seq";
GRANT USAGE, SELECT ON SEQUENCE "eng_bug_code_seq", "eng_incident_code_seq" TO xatu_app;

-- Rules that hold whatever the code does.
ALTER TABLE "eng_bugs"
  ADD CONSTRAINT "eng_bugs_code_check" CHECK ("code" ~ '^VAR-BUG-[0-9]{4,}$'),
  ADD CONSTRAINT "eng_bugs_severity_check" CHECK ("severity" IN ('p0', 'p1', 'p2', 'p3')),
  ADD CONSTRAINT "eng_bugs_status_check" CHECK ("status" IN ('reported', 'triaged', 'assigned', 'in_progress', 'fixed', 'ready_for_qa', 'testing', 'rejected', 'verified', 'closed', 'not_a_bug')),
  ADD CONSTRAINT "eng_bugs_people_check" CHECK ("assignee_id" <> "qa_id"),
  ADD CONSTRAINT "eng_bugs_fixer_check" CHECK ("status" IN ('reported', 'triaged', 'closed', 'not_a_bug') OR "assignee_id" IS NOT NULL),
  ADD CONSTRAINT "eng_bugs_verified_check" CHECK ("status" <> 'verified' OR "verification" IS NOT NULL);
ALTER TABLE "eng_releases"
  ADD CONSTRAINT "eng_releases_version_check" CHECK ("version" ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'),
  ADD CONSTRAINT "eng_releases_kind_check" CHECK ("kind" IN ('major', 'minor', 'patch', 'hotfix')),
  ADD CONSTRAINT "eng_releases_status_check" CHECK ("status" IN ('draft', 'candidate', 'approved', 'released', 'rolled_back', 'withdrawn')),
  ADD CONSTRAINT "eng_releases_commit_check" CHECK ("commit" IS NULL OR "commit" ~ '^[0-9a-f]{40}$'),
  ADD CONSTRAINT "eng_releases_ready_check" CHECK ("status" IN ('draft', 'withdrawn') OR "commit" IS NOT NULL),
  ADD CONSTRAINT "eng_releases_released_check" CHECK ("status" NOT IN ('released', 'rolled_back') OR "released_at" IS NOT NULL);
ALTER TABLE "eng_signatures"
  ADD CONSTRAINT "eng_signatures_kind_check" CHECK ("kind" IN ('qa', 'tech', 'cto')),
  ADD CONSTRAINT "eng_signatures_commit_check" CHECK ("commit" ~ '^[0-9a-f]{40}$');
ALTER TABLE "eng_links"
  ADD CONSTRAINT "eng_links_one_check" CHECK (num_nonnulls("bug_id", "release_id", "task_id") = 1),
  ADD CONSTRAINT "eng_links_kind_check" CHECK ("kind" IN ('branch', 'pull_request', 'commit', 'run', 'build'));
ALTER TABLE "eng_deployments"
  ADD CONSTRAINT "eng_deployments_app_check" CHECK ("app" IN ('api', 'console', 'mobile')),
  ADD CONSTRAINT "eng_deployments_environment_check" CHECK ("environment" IN ('development', 'staging', 'production')),
  ADD CONSTRAINT "eng_deployments_status_check" CHECK ("status" IN ('running', 'succeeded', 'failed')),
  ADD CONSTRAINT "eng_deployments_commit_check" CHECK ("commit" ~ '^[0-9a-f]{40}$'),
  ADD CONSTRAINT "eng_deployments_source_check" CHECK (("source" = 'server' AND "by_id" IS NULL) OR ("source" = 'person' AND "by_id" IS NOT NULL));
ALTER TABLE "eng_incidents"
  ADD CONSTRAINT "eng_incidents_code_check" CHECK ("code" ~ '^VAR-INC-[0-9]{4,}$'),
  ADD CONSTRAINT "eng_incidents_severity_check" CHECK ("severity" IN ('sev1', 'sev2', 'sev3', 'sev4')),
  ADD CONSTRAINT "eng_incidents_status_check" CHECK ("status" IN ('detected', 'acknowledged', 'investigating', 'mitigating', 'resolved', 'postmortem')),
  ADD CONSTRAINT "eng_incidents_resolved_check" CHECK ("status" NOT IN ('resolved', 'postmortem') OR ("resolved_at" IS NOT NULL AND "resolution" IS NOT NULL)),
  ADD CONSTRAINT "eng_incidents_postmortem_check" CHECK ("status" <> 'postmortem' OR ("cause" IS NOT NULL AND "postmortem" IS NOT NULL));
ALTER TABLE "eng_assets"
  ADD CONSTRAINT "eng_assets_status_check" CHECK ("status" IN ('active', 'planned', 'off', 'unknown'));
ALTER TABLE "eng_costs"
  ADD CONSTRAINT "eng_costs_kind_check" CHECK ("kind" IN ('actual', 'estimate')),
  ADD CONSTRAINT "eng_costs_every_check" CHECK ("every" IN ('monthly', 'yearly', 'usage', 'once')),
  ADD CONSTRAINT "eng_costs_amount_check" CHECK ("amount_minor" >= 0),
  ADD CONSTRAINT "eng_costs_currency_check" CHECK ("currency" IN ('INR', 'USD')),
  ADD CONSTRAINT "eng_costs_month_check" CHECK (EXTRACT(DAY FROM "month") = 1),
  ADD CONSTRAINT "eng_costs_voided_check" CHECK (num_nonnulls("voided_at", "voided_by_id", "void_reason") IN (0, 3));
ALTER TABLE "eng_budgets"
  ADD CONSTRAINT "eng_budgets_check" CHECK ("currency" IN ('INR', 'USD') AND "monthly_minor" >= 0);

-- History stays as it was written; a cost can only be crossed out.
REVOKE UPDATE, DELETE, TRUNCATE ON "eng_events", "eng_signatures", "eng_deployments", "eng_costs" FROM xatu_app;
GRANT UPDATE ("voided_at", "voided_by_id", "void_reason") ON "eng_costs" TO xatu_app;
REVOKE DELETE, TRUNCATE ON "eng_bugs", "eng_releases", "eng_incidents", "eng_assets" FROM xatu_app;
