-- BR-33: đóng kỳ là thao tác không đảo ngược. Lớp bảo vệ ở DB, ngoài kiểm tra ở service.
CREATE OR REPLACE FUNCTION cycle_is_closed(cid uuid) RETURNS boolean AS $$
  SELECT EXISTS (SELECT 1 FROM cycles WHERE id = cid AND status = 'closed');
$$ LANGUAGE sql STABLE;
--> statement-breakpoint
-- Chu kỳ đã đóng: không sửa, không xóa, không mở lại.
CREATE OR REPLACE FUNCTION cycles_closed_guard() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'closed' THEN
    RAISE EXCEPTION 'Chu kỳ đã đóng, không sửa hoặc mở lại được (BR-33).';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER cycles_closed_guard_trg BEFORE UPDATE OR DELETE ON cycles
  FOR EACH ROW EXECUTE FUNCTION cycles_closed_guard();
--> statement-breakpoint
-- Phiếu của chu kỳ đã đóng bị khóa.
CREATE OR REPLACE FUNCTION assessments_closed_guard() RETURNS trigger AS $$
BEGIN
  IF (TG_OP <> 'INSERT' AND cycle_is_closed(OLD.cycle_id)) OR (TG_OP <> 'DELETE' AND cycle_is_closed(NEW.cycle_id)) THEN
    RAISE EXCEPTION 'Chu kỳ đã đóng, phiếu đánh giá đã khóa (BR-33).';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER assessments_closed_guard_trg BEFORE INSERT OR UPDATE OR DELETE ON assessments
  FOR EACH ROW EXECUTE FUNCTION assessments_closed_guard();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION assessment_child_closed_guard() RETURNS trigger AS $$
DECLARE aid uuid;
BEGIN
  IF TG_TABLE_NAME = 'assessment_items' THEN
    aid := CASE WHEN TG_OP = 'DELETE' THEN OLD.assessment_id ELSE NEW.assessment_id END;
  ELSE
    SELECT assessment_id INTO aid FROM assessment_items
      WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.assessment_item_id ELSE NEW.assessment_item_id END;
  END IF;
  IF EXISTS (SELECT 1 FROM assessments a WHERE a.id = aid AND cycle_is_closed(a.cycle_id)) THEN
    RAISE EXCEPTION 'Chu kỳ đã đóng, phiếu đánh giá đã khóa (BR-33).';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER assessment_items_closed_guard_trg BEFORE INSERT OR UPDATE OR DELETE ON assessment_items
  FOR EACH ROW EXECUTE FUNCTION assessment_child_closed_guard();
--> statement-breakpoint
CREATE TRIGGER assessment_item_media_closed_guard_trg BEFORE INSERT OR UPDATE OR DELETE ON assessment_item_media
  FOR EACH ROW EXECUTE FUNCTION assessment_child_closed_guard();
--> statement-breakpoint
-- Kết quả chính thức ghi một lần: không sửa, không xóa, không thêm sau khi kỳ đã đóng.
CREATE OR REPLACE FUNCTION cycle_results_immutable() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF cycle_is_closed(NEW.cycle_id) THEN
      RAISE EXCEPTION 'Chu kỳ đã đóng, không thêm kết quả được (BR-33).';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Kết quả chính thức của kỳ không sửa hoặc xóa được (BR-33).';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER cycle_results_immutable_trg BEFORE INSERT OR UPDATE OR DELETE ON cycle_results
  FOR EACH ROW EXECUTE FUNCTION cycle_results_immutable();
