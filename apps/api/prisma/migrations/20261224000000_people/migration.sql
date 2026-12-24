-- Employee system, part 1: the company's own team, its departments and designations, who reports
-- to whom, and permissions given one by one. Only adds tables; one column becomes nullable
-- (staff_members.role: an employee may sign in without any marketplace access).
BEGIN;
-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('full_time', 'part_time', 'intern', 'contract', 'freelancer');

-- CreateEnum
CREATE TYPE "EmployeeStatus" AS ENUM ('active', 'probation', 'on_leave', 'notice_period', 'resigned', 'terminated', 'inactive');

-- CreateEnum
CREATE TYPE "FounderStatus" AS ENUM ('founder', 'co_founder');

-- AlterTable
ALTER TABLE "staff_members" ALTER COLUMN "role" DROP NOT NULL;

-- CreateTable
CREATE TABLE "org_levels" (
    "level" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "org_levels_pkey" PRIMARY KEY ("level")
);

-- CreateTable
CREATE TABLE "departments" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT,
    "head_id" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "designations" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "designations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "user_id" UUID,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "founder_status" "FounderStatus",
    "designation_id" UUID,
    "department_id" UUID,
    "manager_id" UUID,
    "responsibilities" TEXT,
    "joining_date" DATE,
    "employment_type" "EmploymentType",
    "status" "EmployeeStatus" NOT NULL DEFAULT 'active',
    "work_location" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_designations" (
    "employee_id" UUID NOT NULL,
    "designation_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_designations_pkey" PRIMARY KEY ("employee_id","designation_id")
);

-- CreateTable
CREATE TABLE "employee_departments" (
    "employee_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_departments_pkey" PRIMARY KEY ("employee_id","department_id")
);

-- CreateTable
CREATE TABLE "employee_permissions" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "permission" TEXT NOT NULL,
    "department_id" UUID,
    "granted_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "departments_name_key" ON "departments"("name");

-- CreateIndex
CREATE INDEX "departments_head_id_idx" ON "departments"("head_id");

-- CreateIndex
CREATE UNIQUE INDEX "designations_name_key" ON "designations"("name");

-- CreateIndex
CREATE INDEX "designations_level_idx" ON "designations"("level");

-- CreateIndex
CREATE UNIQUE INDEX "employees_code_key" ON "employees"("code");

-- CreateIndex
CREATE UNIQUE INDEX "employees_user_id_key" ON "employees"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "employees_phone_key" ON "employees"("phone");

-- CreateIndex
CREATE INDEX "employees_department_id_idx" ON "employees"("department_id");

-- CreateIndex
CREATE INDEX "employees_designation_id_idx" ON "employees"("designation_id");

-- CreateIndex
CREATE INDEX "employees_manager_id_idx" ON "employees"("manager_id");

-- CreateIndex
CREATE INDEX "employees_status_idx" ON "employees"("status");

-- CreateIndex
CREATE INDEX "employee_designations_designation_id_idx" ON "employee_designations"("designation_id");

-- CreateIndex
CREATE INDEX "employee_departments_department_id_idx" ON "employee_departments"("department_id");

-- CreateIndex
CREATE INDEX "employee_permissions_employee_id_idx" ON "employee_permissions"("employee_id");

-- CreateIndex
CREATE INDEX "employee_permissions_department_id_idx" ON "employee_permissions"("department_id");

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_head_id_fkey" FOREIGN KEY ("head_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "designations" ADD CONSTRAINT "designations_level_fkey" FOREIGN KEY ("level") REFERENCES "org_levels"("level") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_designation_id_fkey" FOREIGN KEY ("designation_id") REFERENCES "designations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_designations" ADD CONSTRAINT "employee_designations_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_designations" ADD CONSTRAINT "employee_designations_designation_id_fkey" FOREIGN KEY ("designation_id") REFERENCES "designations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_departments" ADD CONSTRAINT "employee_departments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_departments" ADD CONSTRAINT "employee_departments_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_permissions" ADD CONSTRAINT "employee_permissions_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_permissions" ADD CONSTRAINT "employee_permissions_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE SEQUENCE "employee_code_seq";

ALTER TABLE "employees"
  ADD CONSTRAINT "employees_code_check" CHECK ("code" ~ '^VAR-EMP-[0-9]{4,}$'),
  ADD CONSTRAINT "employees_phone_check" CHECK ("phone" IS NULL OR "phone" ~ '^\+91[6-9][0-9]{9}$'),
  ADD CONSTRAINT "employees_own_manager_check" CHECK ("manager_id" IS NULL OR "manager_id" <> "id"),
  -- A sign-in belongs to a phone number; without one nobody could use it.
  ADD CONSTRAINT "employees_sign_in_phone_check" CHECK ("user_id" IS NULL OR "phone" IS NOT NULL);
ALTER TABLE "org_levels" ADD CONSTRAINT "org_levels_level_check" CHECK ("level" BETWEEN 1 AND 20);
-- Names differ by more than capitals; the same permission is given once per department or company.
CREATE UNIQUE INDEX "departments_name_ci_key" ON "departments"(lower("name"));
CREATE UNIQUE INDEX "designations_name_ci_key" ON "designations"(lower("name"));
CREATE UNIQUE INDEX "employee_permissions_once_key"
  ON "employee_permissions"("employee_id", "permission", "department_id") NULLS NOT DISTINCT;

-- People leave; their records stay.
REVOKE DELETE, TRUNCATE ON "employees", "departments", "designations", "org_levels" FROM xatu_app;
GRANT USAGE, SELECT ON SEQUENCE "employee_code_seq" TO xatu_app;

-- A starting point the team can change in the console. No people: those are added there.
INSERT INTO "org_levels" ("level", "name", "updated_at") VALUES
  (1, 'Founders and board', now()), (2, 'CEO and managing director', now()),
  (3, 'Chief officers', now()), (4, 'Department heads', now()),
  (5, 'Team leads and managers', now()), (6, 'Employees', now());
INSERT INTO "departments" ("id", "name", "updated_at")
  SELECT gen_random_uuid(), n, now() FROM unnest(ARRAY[
    'Executive Leadership', 'Technology and Development', 'Operations', 'Information and AI',
    'Human Resources', 'Marketing', 'Finance and Accounts']) AS n;
INSERT INTO "designations" ("id", "name", "level", "updated_at")
  SELECT gen_random_uuid(), n, l, now() FROM (VALUES
    ('Chief Executive Officer', 2), ('Chief Technology Officer', 3), ('Chief Operating Officer', 3),
    ('Chief Information Officer', 3), ('Chief Human Resources Officer', 3),
    ('Chief Marketing Officer', 3), ('Chief Financial Officer', 3), ('Department Head', 4),
    ('Team Lead', 5), ('Technology Team Member', 6), ('Team Member', 6)) AS d(n, l);

COMMIT;
