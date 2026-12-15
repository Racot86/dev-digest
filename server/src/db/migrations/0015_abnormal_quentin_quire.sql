CREATE TABLE "eval_case_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"frozen_case_id" uuid NOT NULL,
	"case_snapshot" jsonb,
	"kept_findings" jsonb,
	"dropped_findings" jsonb,
	"matched" boolean,
	"matched_finding_ids" jsonb,
	"false_positive_count" integer DEFAULT 0 NOT NULL,
	"duplicate_count" integer DEFAULT 0 NOT NULL,
	"unlabelled_count" integer DEFAULT 0 NOT NULL,
	"citation_valid_count" integer DEFAULT 0 NOT NULL,
	"citation_invalid_count" integer DEFAULT 0 NOT NULL,
	"passed" boolean,
	"errored" boolean DEFAULT false NOT NULL,
	"error" text,
	"cost_usd" double precision,
	"tokens_in" integer,
	"tokens_out" integer,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eval_suite_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"provider" text,
	"model" text,
	"prompt_version" text,
	"agent_version" text,
	"dataset_version" text,
	"agent_config_snapshot" jsonb,
	"cases_snapshot" jsonb,
	"case_count" integer DEFAULT 0 NOT NULL,
	"progress_done" integer DEFAULT 0 NOT NULL,
	"recall" double precision,
	"precision" double precision,
	"grounding_pass_rate" double precision,
	"invalid_citation_count" integer,
	"true_positives" integer,
	"false_positives" integer,
	"unlabelled_findings" integer,
	"duplicate_findings" integer,
	"cases_passed" integer,
	"cases_total" integer,
	"cases_errored" integer,
	"cost_usd" double precision,
	"tokens_in" integer,
	"tokens_out" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"duration_ms" integer,
	"trials" integer DEFAULT 1 NOT NULL,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "agent_id" uuid;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "expectation_kind" text;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "file" text;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "start_line" integer;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "end_line" integer;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "severity" text;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "source_kind" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "source_finding_id" uuid;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "source_pr_id" uuid;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "source_head_sha" text;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "status" text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_case_results" ADD CONSTRAINT "eval_case_results_run_id_eval_suite_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."eval_suite_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_suite_runs" ADD CONSTRAINT "eval_suite_runs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_suite_runs" ADD CONSTRAINT "eval_suite_runs_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "eval_case_results_run_case_uq" ON "eval_case_results" USING btree ("run_id","frozen_case_id");--> statement-breakpoint
CREATE INDEX "eval_suite_runs_agent_started_idx" ON "eval_suite_runs" USING btree ("agent_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "eval_suite_runs_workspace_started_idx" ON "eval_suite_runs" USING btree ("workspace_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "eval_suite_runs_agent_status_finished_idx" ON "eval_suite_runs" USING btree ("agent_id","status","finished_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "eval_suite_runs_one_active_per_agent_uq" ON "eval_suite_runs" USING btree ("agent_id") WHERE "eval_suite_runs"."status" IN ('queued','running');--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_source_finding_id_findings_id_fk" FOREIGN KEY ("source_finding_id") REFERENCES "public"."findings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "eval_cases_workspace_agent_idx" ON "eval_cases" USING btree ("workspace_id","agent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "eval_cases_agent_source_finding_uq" ON "eval_cases" USING btree ("agent_id","source_finding_id") WHERE "eval_cases"."source_finding_id" IS NOT NULL;