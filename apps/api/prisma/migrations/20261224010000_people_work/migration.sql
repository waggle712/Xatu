-- Employee system, parts 2 to 4: tasks, points, achievements, attendance, leave, announcements,
-- HR requests, welfare, joining and leaving, performance reviews and milestones. Only adds.
BEGIN;
-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('draft', 'assigned', 'accepted', 'in_progress', 'blocked', 'submitted', 'under_review', 'revision_requested', 'approved', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('low', 'medium', 'high', 'critical');

-- CreateEnum
CREATE TYPE "TaskDifficulty" AS ENUM ('basic', 'normal', 'intermediate', 'advanced', 'critical');

-- CreateEnum
CREATE TYPE "RepeatEvery" AS ENUM ('daily', 'weekly', 'monthly');

-- CreateEnum
CREATE TYPE "PointKind" AS ENUM ('award', 'adjustment', 'reversal');

-- CreateEnum
CREATE TYPE "WorkMode" AS ENUM ('office', 'remote', 'hybrid');

-- CreateEnum
CREATE TYPE "DecisionStatus" AS ENUM ('pending', 'approved', 'rejected', 'cancelled');

-- CreateEnum
CREATE TYPE "HrCaseKind" AS ENUM ('feedback', 'hr_request');

-- CreateEnum
CREATE TYPE "HrCaseStatus" AS ENUM ('open', 'in_progress', 'closed');

-- CreateEnum
CREATE TYPE "ChecklistKind" AS ENUM ('onboarding', 'offboarding');

-- CreateEnum
CREATE TYPE "OpeningStatus" AS ENUM ('open', 'paused', 'closed');

-- CreateEnum
CREATE TYPE "CandidateStage" AS ENUM ('applied', 'screening', 'interview', 'offer', 'hired', 'not_selected');

-- CreateEnum
CREATE TYPE "ResignationStatus" AS ENUM ('submitted', 'accepted', 'declined', 'withdrawn', 'ended');

-- CreateEnum
CREATE TYPE "ReviewKind" AS ENUM ('monthly', 'quarterly', 'half_yearly', 'annual');

-- CreateEnum
CREATE TYPE "MilestoneKind" AS ENUM ('initiative', 'milestone', 'achievement');

-- CreateEnum
CREATE TYPE "MilestoneStatus" AS ENUM ('planned', 'active', 'done');

-- AlterTable
ALTER TABLE "departments" ADD COLUMN     "members_only" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "stages" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "left_on" DATE,
ADD COLUMN     "birthday" TEXT,
ADD COLUMN     "photo_file_id" UUID,
ADD COLUMN     "show_birthday" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "about" TEXT,
    "acceptance" TEXT,
    "department_id" UUID NOT NULL,
    "assignee_id" UUID,
    "created_by_id" UUID NOT NULL,
    "repeat_id" UUID,
    "priority" "TaskPriority" NOT NULL,
    "difficulty" "TaskDifficulty" NOT NULL,
    "estimate_hours" DECIMAL(5,1),
    "points" INTEGER NOT NULL,
    "status" "TaskStatus" NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "stage" TEXT,
    "start_on" DATE,
    "due_on" DATE,
    "submitted_at" TIMESTAMPTZ(3),
    "approved_at" TIMESTAMPTZ(3),
    "approved_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_dependencies" (
    "task_id" UUID NOT NULL,
    "depends_on_id" UUID NOT NULL,

    CONSTRAINT "task_dependencies_pkey" PRIMARY KEY ("task_id","depends_on_id")
);

-- CreateTable
CREATE TABLE "task_events" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "from" "TaskStatus",
    "to" "TaskStatus",
    "text" TEXT,
    "by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_repeats" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "about" TEXT,
    "acceptance" TEXT,
    "department_id" UUID NOT NULL,
    "assignee_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "priority" "TaskPriority" NOT NULL,
    "difficulty" "TaskDifficulty" NOT NULL,
    "estimate_hours" DECIMAL(5,1),
    "points" INTEGER NOT NULL,
    "every" "RepeatEvery" NOT NULL,
    "next_on" DATE NOT NULL,
    "due_in_days" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "task_repeats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "point_rules" (
    "difficulty" "TaskDifficulty" NOT NULL,
    "points" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "point_rules_pkey" PRIMARY KEY ("difficulty")
);

-- CreateTable
CREATE TABLE "point_entries" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "kind" "PointKind" NOT NULL,
    "points" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "task_id" UUID,
    "reverses_id" UUID,
    "by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "point_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "achievements" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "threshold" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "achievements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_achievements" (
    "employee_id" UUID NOT NULL,
    "achievement_id" UUID NOT NULL,
    "by_id" UUID,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_achievements_pkey" PRIMARY KEY ("employee_id","achievement_id")
);

-- CreateTable
CREATE TABLE "people_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "leaderboard_for" TEXT NOT NULL DEFAULT 'everyone',
    "workdays" INTEGER[],
    "day_start" TEXT NOT NULL,
    "day_end" TEXT NOT NULL,
    "onboarding" TEXT[],
    "offboarding" TEXT[],
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "people_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "people_notices" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "href" TEXT,
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "people_notices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "people_notice_prefs" (
    "user_id" UUID NOT NULL,
    "muted" TEXT[],
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "people_notice_prefs_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "people_files" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "task_id" UUID,
    "leave_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "people_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_days" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "in_at" TIMESTAMPTZ(3) NOT NULL,
    "out_at" TIMESTAMPTZ(3),
    "mode" "WorkMode" NOT NULL,
    "corrected" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "attendance_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_fixes" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "in_at" TIMESTAMPTZ(3) NOT NULL,
    "out_at" TIMESTAMPTZ(3) NOT NULL,
    "mode" "WorkMode" NOT NULL,
    "note" TEXT NOT NULL,
    "status" "DecisionStatus" NOT NULL DEFAULT 'pending',
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_fixes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "holidays" (
    "id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_types" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "yearly_days" DECIMAL(4,1),
    "paid" BOOLEAN NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "leave_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_requests" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "type_id" UUID NOT NULL,
    "from_day" DATE NOT NULL,
    "to_day" DATE NOT NULL,
    "half_day" BOOLEAN NOT NULL DEFAULT false,
    "days" DECIMAL(4,1) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "DecisionStatus" NOT NULL DEFAULT 'pending',
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "department_id" UUID,
    "needs_ack" BOOLEAN NOT NULL DEFAULT false,
    "by_id" UUID NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcement_reads" (
    "announcement_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "read_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ack_at" TIMESTAMPTZ(3),

    CONSTRAINT "announcement_reads_pkey" PRIMARY KEY ("announcement_id","employee_id")
);

-- CreateTable
CREATE TABLE "hr_cases" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "HrCaseKind" NOT NULL,
    "subject" TEXT NOT NULL,
    "status" "HrCaseStatus" NOT NULL DEFAULT 'open',
    "employee_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "hr_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_case_messages" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "from_hr" BOOLEAN NOT NULL,
    "by_id" UUID,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_case_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recognitions" (
    "id" UUID NOT NULL,
    "from_id" UUID NOT NULL,
    "to_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "hidden_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recognitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "surveys" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "about" TEXT,
    "questions" JSONB NOT NULL,
    "closes_on" DATE NOT NULL,
    "closed_at" TIMESTAMPTZ(3),
    "by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "surveys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "survey_done" (
    "survey_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,

    CONSTRAINT "survey_done_pkey" PRIMARY KEY ("survey_id","employee_id")
);

-- CreateTable
CREATE TABLE "survey_answers" (
    "id" UUID NOT NULL,
    "survey_id" UUID NOT NULL,
    "answers" JSONB NOT NULL,

    CONSTRAINT "survey_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_openings" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "about" TEXT,
    "department_id" UUID,
    "employment_type" "EmploymentType" NOT NULL,
    "wanted" INTEGER NOT NULL,
    "status" "OpeningStatus" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "job_openings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidates" (
    "id" UUID NOT NULL,
    "opening_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "stage" "CandidateStage" NOT NULL,
    "notes" TEXT,
    "erased_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "candidates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklists" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "kind" "ChecklistKind" NOT NULL,
    "last_day" DATE,
    "finished_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checklists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_steps" (
    "id" UUID NOT NULL,
    "checklist_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "done_at" TIMESTAMPTZ(3),
    "done_by_id" UUID,

    CONSTRAINT "checklist_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resignations" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "asked_last_day" DATE NOT NULL,
    "last_day" DATE,
    "status" "ResignationStatus" NOT NULL DEFAULT 'submitted',
    "note" TEXT,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resignations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_rounds" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "ReviewKind" NOT NULL,
    "from_day" DATE NOT NULL,
    "to_day" DATE NOT NULL,
    "closed_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_rounds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "performance_reviews" (
    "id" UUID NOT NULL,
    "round_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "reviewer_id" UUID,
    "self" JSONB,
    "manager" JSONB,
    "rating" INTEGER,
    "shared_at" TIMESTAMPTZ(3),
    "acknowledged_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "performance_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milestones" (
    "id" UUID NOT NULL,
    "kind" "MilestoneKind" NOT NULL,
    "title" TEXT NOT NULL,
    "about" TEXT,
    "status" "MilestoneStatus" NOT NULL,
    "day" DATE,
    "owner_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "milestones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tasks_code_key" ON "tasks"("code");

-- CreateIndex
CREATE INDEX "tasks_assignee_id_status_idx" ON "tasks"("assignee_id", "status");

-- CreateIndex
CREATE INDEX "tasks_department_id_status_idx" ON "tasks"("department_id", "status");

-- CreateIndex
CREATE INDEX "tasks_status_due_on_idx" ON "tasks"("status", "due_on");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_repeat_id_start_on_key" ON "tasks"("repeat_id", "start_on");

-- CreateIndex
CREATE INDEX "task_dependencies_depends_on_id_idx" ON "task_dependencies"("depends_on_id");

-- CreateIndex
CREATE INDEX "task_events_task_id_id_idx" ON "task_events"("task_id", "id");

-- CreateIndex
CREATE INDEX "task_repeats_active_next_on_idx" ON "task_repeats"("active", "next_on");

-- CreateIndex
CREATE UNIQUE INDEX "point_entries_reverses_id_key" ON "point_entries"("reverses_id");

-- CreateIndex
CREATE INDEX "point_entries_employee_id_id_idx" ON "point_entries"("employee_id", "id");

-- CreateIndex
CREATE INDEX "point_entries_created_at_idx" ON "point_entries"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "achievements_name_key" ON "achievements"("name");

-- CreateIndex
CREATE INDEX "employee_achievements_achievement_id_idx" ON "employee_achievements"("achievement_id");

-- CreateIndex
CREATE INDEX "people_notices_user_id_id_idx" ON "people_notices"("user_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "people_files_key_key" ON "people_files"("key");

-- CreateIndex
CREATE UNIQUE INDEX "people_files_leave_id_key" ON "people_files"("leave_id");

-- CreateIndex
CREATE INDEX "people_files_task_id_idx" ON "people_files"("task_id");

-- CreateIndex
CREATE INDEX "people_files_created_at_idx" ON "people_files"("created_at");

-- CreateIndex
CREATE INDEX "attendance_days_day_idx" ON "attendance_days"("day");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_days_employee_id_day_key" ON "attendance_days"("employee_id", "day");

-- CreateIndex
CREATE INDEX "attendance_fixes_employee_id_day_idx" ON "attendance_fixes"("employee_id", "day");

-- CreateIndex
CREATE INDEX "attendance_fixes_status_idx" ON "attendance_fixes"("status");

-- CreateIndex
CREATE UNIQUE INDEX "holidays_day_key" ON "holidays"("day");

-- CreateIndex
CREATE UNIQUE INDEX "leave_types_name_key" ON "leave_types"("name");

-- CreateIndex
CREATE INDEX "leave_requests_employee_id_from_day_idx" ON "leave_requests"("employee_id", "from_day");

-- CreateIndex
CREATE INDEX "leave_requests_status_idx" ON "leave_requests"("status");

-- CreateIndex
CREATE INDEX "announcements_department_id_idx" ON "announcements"("department_id");

-- CreateIndex
CREATE INDEX "announcement_reads_employee_id_idx" ON "announcement_reads"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "hr_cases_code_key" ON "hr_cases"("code");

-- CreateIndex
CREATE INDEX "hr_cases_employee_id_idx" ON "hr_cases"("employee_id");

-- CreateIndex
CREATE INDEX "hr_cases_status_idx" ON "hr_cases"("status");

-- CreateIndex
CREATE INDEX "hr_case_messages_case_id_id_idx" ON "hr_case_messages"("case_id", "id");

-- CreateIndex
CREATE INDEX "recognitions_to_id_idx" ON "recognitions"("to_id");

-- CreateIndex
CREATE INDEX "recognitions_from_id_idx" ON "recognitions"("from_id");

-- CreateIndex
CREATE INDEX "survey_done_employee_id_idx" ON "survey_done"("employee_id");

-- CreateIndex
CREATE INDEX "survey_answers_survey_id_idx" ON "survey_answers"("survey_id");

-- CreateIndex
CREATE INDEX "job_openings_department_id_idx" ON "job_openings"("department_id");

-- CreateIndex
CREATE INDEX "candidates_opening_id_idx" ON "candidates"("opening_id");

-- CreateIndex
CREATE INDEX "checklists_employee_id_idx" ON "checklists"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "checklist_steps_checklist_id_position_key" ON "checklist_steps"("checklist_id", "position");

-- CreateIndex
CREATE INDEX "resignations_employee_id_idx" ON "resignations"("employee_id");

-- CreateIndex
CREATE INDEX "resignations_status_idx" ON "resignations"("status");

-- CreateIndex
CREATE INDEX "performance_reviews_employee_id_idx" ON "performance_reviews"("employee_id");

-- CreateIndex
CREATE INDEX "performance_reviews_reviewer_id_idx" ON "performance_reviews"("reviewer_id");

-- CreateIndex
CREATE UNIQUE INDEX "performance_reviews_round_id_employee_id_key" ON "performance_reviews"("round_id", "employee_id");

-- CreateIndex
CREATE INDEX "milestones_owner_id_idx" ON "milestones"("owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "employees_photo_file_id_key" ON "employees"("photo_file_id");

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_photo_file_id_fkey" FOREIGN KEY ("photo_file_id") REFERENCES "people_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_repeat_id_fkey" FOREIGN KEY ("repeat_id") REFERENCES "task_repeats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_dependencies" ADD CONSTRAINT "task_dependencies_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_dependencies" ADD CONSTRAINT "task_dependencies_depends_on_id_fkey" FOREIGN KEY ("depends_on_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_events" ADD CONSTRAINT "task_events_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_repeats" ADD CONSTRAINT "task_repeats_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_repeats" ADD CONSTRAINT "task_repeats_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_entries" ADD CONSTRAINT "point_entries_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_entries" ADD CONSTRAINT "point_entries_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "point_entries" ADD CONSTRAINT "point_entries_reverses_id_fkey" FOREIGN KEY ("reverses_id") REFERENCES "point_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_achievements" ADD CONSTRAINT "employee_achievements_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_achievements" ADD CONSTRAINT "employee_achievements_achievement_id_fkey" FOREIGN KEY ("achievement_id") REFERENCES "achievements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "people_files" ADD CONSTRAINT "people_files_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "people_files" ADD CONSTRAINT "people_files_leave_id_fkey" FOREIGN KEY ("leave_id") REFERENCES "leave_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_days" ADD CONSTRAINT "attendance_days_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_fixes" ADD CONSTRAINT "attendance_fixes_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_reads" ADD CONSTRAINT "announcement_reads_announcement_id_fkey" FOREIGN KEY ("announcement_id") REFERENCES "announcements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_reads" ADD CONSTRAINT "announcement_reads_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_cases" ADD CONSTRAINT "hr_cases_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_case_messages" ADD CONSTRAINT "hr_case_messages_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "hr_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recognitions" ADD CONSTRAINT "recognitions_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recognitions" ADD CONSTRAINT "recognitions_to_id_fkey" FOREIGN KEY ("to_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_done" ADD CONSTRAINT "survey_done_survey_id_fkey" FOREIGN KEY ("survey_id") REFERENCES "surveys"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_done" ADD CONSTRAINT "survey_done_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_survey_id_fkey" FOREIGN KEY ("survey_id") REFERENCES "surveys"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_openings" ADD CONSTRAINT "job_openings_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidates" ADD CONSTRAINT "candidates_opening_id_fkey" FOREIGN KEY ("opening_id") REFERENCES "job_openings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklists" ADD CONSTRAINT "checklists_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_steps" ADD CONSTRAINT "checklist_steps_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "checklists"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resignations" ADD CONSTRAINT "resignations_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "performance_reviews" ADD CONSTRAINT "performance_reviews_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "review_rounds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "performance_reviews" ADD CONSTRAINT "performance_reviews_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "performance_reviews" ADD CONSTRAINT "performance_reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE SEQUENCE "task_code_seq";
CREATE SEQUENCE "hr_case_code_seq";
GRANT USAGE, SELECT ON SEQUENCE "task_code_seq", "hr_case_code_seq" TO xatu_app;

ALTER TABLE "tasks"
  ADD CONSTRAINT "tasks_code_check" CHECK ("code" ~ '^VAR-TASK-[0-9]{4,}$'),
  ADD CONSTRAINT "tasks_progress_check" CHECK ("progress" BETWEEN 0 AND 100),
  ADD CONSTRAINT "tasks_points_check" CHECK ("points" BETWEEN 0 AND 500),
  ADD CONSTRAINT "tasks_dates_check" CHECK ("due_on" >= "start_on"),
  ADD CONSTRAINT "tasks_assignee_check" CHECK ("status" IN ('draft', 'cancelled') OR "assignee_id" IS NOT NULL),
  ADD CONSTRAINT "tasks_approved_check" CHECK ("status" NOT IN ('approved', 'completed') OR ("approved_at" IS NOT NULL AND "approved_by_id" IS NOT NULL));
ALTER TABLE "task_dependencies" ADD CONSTRAINT "task_dependencies_self_check" CHECK ("task_id" <> "depends_on_id");
ALTER TABLE "point_rules" ADD CONSTRAINT "point_rules_points_check" CHECK ("points" BETWEEN 0 AND 500);

-- The points ledger: one award for one task, one reversal for one entry, and nothing is changed.
ALTER TABLE "point_entries"
  ADD CONSTRAINT "point_entries_kind_check" CHECK (
    ("kind" = 'award' AND "task_id" IS NOT NULL AND "points" > 0 AND "reverses_id" IS NULL)
    OR ("kind" = 'adjustment' AND "points" <> 0 AND "reverses_id" IS NULL)
    OR ("kind" = 'reversal' AND "reverses_id" IS NOT NULL));
CREATE UNIQUE INDEX "point_entries_one_award_key" ON "point_entries"("task_id") WHERE "kind" = 'award';
REVOKE UPDATE, DELETE, TRUNCATE ON "point_entries", "task_events" FROM xatu_app;

ALTER TABLE "people_settings"
  ADD CONSTRAINT "people_settings_one_check" CHECK ("id" = 1),
  ADD CONSTRAINT "people_settings_leaderboard_check" CHECK ("leaderboard_for" IN ('everyone', 'leads', 'nobody'));
ALTER TABLE "employees"
  ADD CONSTRAINT "employees_birthday_check" CHECK ("birthday" IS NULL OR "birthday" ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$');
ALTER TABLE "attendance_days" ADD CONSTRAINT "attendance_days_order_check" CHECK ("out_at" IS NULL OR "out_at" > "in_at");
ALTER TABLE "attendance_fixes" ADD CONSTRAINT "attendance_fixes_order_check" CHECK ("out_at" > "in_at");
CREATE UNIQUE INDEX "attendance_fixes_one_pending_key" ON "attendance_fixes"("employee_id", "day") WHERE "status" = 'pending';
ALTER TABLE "leave_requests"
  ADD CONSTRAINT "leave_requests_days_check" CHECK ("to_day" >= "from_day" AND "days" > 0),
  ADD CONSTRAINT "leave_requests_half_check" CHECK (NOT "half_day" OR "from_day" = "to_day");
CREATE UNIQUE INDEX "leave_types_name_ci_key" ON "leave_types"(lower("name"));
-- An HR request has a name; only feedback may come without one.
ALTER TABLE "hr_cases" ADD CONSTRAINT "hr_cases_name_check" CHECK ("employee_id" IS NOT NULL OR "kind" = 'feedback');
ALTER TABLE "recognitions" ADD CONSTRAINT "recognitions_self_check" CHECK ("from_id" <> "to_id");
CREATE UNIQUE INDEX "checklists_one_open_key" ON "checklists"("employee_id", "kind") WHERE "finished_at" IS NULL;
CREATE UNIQUE INDEX "resignations_one_open_key" ON "resignations"("employee_id") WHERE "status" = 'submitted';
ALTER TABLE "performance_reviews"
  ADD CONSTRAINT "performance_reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5),
  ADD CONSTRAINT "performance_reviews_self_check" CHECK ("reviewer_id" IS NULL OR "reviewer_id" <> "employee_id"),
  ADD CONSTRAINT "performance_reviews_shared_check" CHECK ("shared_at" IS NULL OR ("manager" IS NOT NULL AND "rating" IS NOT NULL));

-- Starting values, all changed in the console.
UPDATE "departments" SET "members_only" = true WHERE "name" = 'Finance and Accounts';
INSERT INTO "point_rules" ("difficulty", "points", "updated_at") VALUES
  ('basic', 5, now()), ('normal', 10, now()), ('intermediate', 20, now()),
  ('advanced', 35, now()), ('critical', 50, now());
INSERT INTO "people_settings" ("id", "workdays", "day_start", "day_end", "onboarding", "offboarding", "updated_at") VALUES
  (1, '{1,2,3,4,5,6}', '09:30', '18:30',
   ARRAY['Collect the signed offer letter', 'Collect ID and address proof', 'Add the record and turn on sign-in',
         'Give the laptop and accounts they need', 'Introduce the team and the reporting manager', 'Agree the first tasks'],
   ARRAY['Hand over open tasks', 'Return the laptop, ID card and other things', 'Close accounts outside this console',
         'Settle the last salary and expenses', 'Talk about why they are leaving', 'Give the experience letter'], now());
INSERT INTO "leave_types" ("id", "name", "paid", "updated_at")
  SELECT gen_random_uuid(), n, p, now() FROM (VALUES
    ('Casual', true), ('Sick', true), ('Earned', true), ('Personal', true), ('Unpaid', false)) AS t(n, p);
INSERT INTO "achievements" ("id", "name", "about", "rule", "threshold", "updated_at")
  SELECT gen_random_uuid(), n, a, r, t, now() FROM (VALUES
    ('First Task Completed', 'The first task that was approved', 'tasks_done', 1),
    ('Consistency Champion', 'An approved task in 4 weeks in a row', 'weeks_in_a_row', 4),
    ('Deadline Champion', '10 tasks handed in on time', 'tasks_on_time', 10),
    ('Project Finisher', '5 advanced or critical tasks approved', 'big_tasks', 5),
    ('Team Player', 'Thanked by 3 different colleagues', 'thanks_received', 3),
    ('Innovation Contributor', 'An idea that made the product or the work better', 'given', 1),
    ('Outstanding Contribution', 'Work far beyond what was asked', 'given', 1)) AS x(n, a, r, t);

COMMIT;
