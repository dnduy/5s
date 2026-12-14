CREATE INDEX "user_unit_idx" ON "user" USING btree ("unit_id");--> statement-breakpoint
CREATE INDEX "media_cycle_idx" ON "media" USING btree ("cycle_id");--> statement-breakpoint
CREATE INDEX "unit_plans_unit_idx" ON "unit_plans" USING btree ("unit_id");--> statement-breakpoint
CREATE INDEX "unit_plans_status_idx" ON "unit_plans" USING btree ("status");--> statement-breakpoint
CREATE INDEX "assessments_area_idx" ON "assessments" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "assessments_status_idx" ON "assessments" USING btree ("status");--> statement-breakpoint
CREATE INDEX "corrective_actions_assessment_idx" ON "corrective_actions" USING btree ("assessment_id");--> statement-breakpoint
CREATE INDEX "corrective_actions_due_idx" ON "corrective_actions" USING btree ("due_on");--> statement-breakpoint
CREATE INDEX "alerts_area_idx" ON "alerts" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "red_tags_status_idx" ON "red_tags" USING btree ("status");--> statement-breakpoint
CREATE INDEX "cycle_results_area_idx" ON "cycle_results" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "forecasts_cycle_idx" ON "forecasts" USING btree ("cycle_id");--> statement-breakpoint
CREATE INDEX "risk_criteria_area_idx" ON "risk_criteria" USING btree ("area_id");