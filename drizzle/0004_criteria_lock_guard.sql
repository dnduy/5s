-- BR-08: tiêu chí thuộc bộ đã khóa (locked) không được thêm, sửa, xóa.
-- Lớp thứ hai sau kiểm tra ở service (src/server/services/criteria.ts).
CREATE OR REPLACE FUNCTION criteria_block_locked() RETURNS trigger AS $$
DECLARE
  set_ids uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    set_ids := ARRAY[NEW.criteria_set_id];
  ELSIF TG_OP = 'UPDATE' THEN
    set_ids := ARRAY[OLD.criteria_set_id, NEW.criteria_set_id];
  ELSE
    set_ids := ARRAY[OLD.criteria_set_id];
  END IF;
  IF EXISTS (SELECT 1 FROM criteria_sets WHERE id = ANY(set_ids) AND status = 'locked') THEN
    RAISE EXCEPTION 'Bộ tiêu chí đã khóa, không được % tiêu chí (BR-08)', TG_OP
      USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER criteria_locked_guard
  BEFORE INSERT OR UPDATE OR DELETE ON criteria
  FOR EACH ROW EXECUTE FUNCTION criteria_block_locked();
--> statement-breakpoint
-- Bộ đã khóa không được mở khóa, đổi loại khu vực hay xóa.
CREATE OR REPLACE FUNCTION criteria_sets_block_unlock() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'locked' THEN
      RAISE EXCEPTION 'Không được xóa bộ tiêu chí đã khóa (BR-08)' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'locked' AND (NEW.status <> 'locked' OR NEW.area_type_id <> OLD.area_type_id OR NEW.version_label <> OLD.version_label) THEN
    RAISE EXCEPTION 'Bộ tiêu chí đã khóa không được mở khóa hoặc đổi thông tin (BR-08)' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER criteria_sets_locked_guard
  BEFORE UPDATE OR DELETE ON criteria_sets
  FOR EACH ROW EXECUTE FUNCTION criteria_sets_block_unlock();
