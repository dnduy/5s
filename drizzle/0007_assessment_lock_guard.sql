-- BR-10: phiếu tự đánh giá đã nộp/chờ duyệt/đã duyệt thì không sửa dòng chấm, kể cả khi gọi thẳng DB.
CREATE OR REPLACE FUNCTION assessment_items_locked_guard() RETURNS trigger AS $$
DECLARE
  a_kind assessment_kind;
  a_status varchar;
BEGIN
  SELECT kind, status INTO a_kind, a_status FROM assessments
    WHERE id = COALESCE(NEW.assessment_id, OLD.assessment_id);
  IF a_kind = 'self' AND a_status IN ('submitted', 'pending_review', 'approved') THEN
    RAISE EXCEPTION 'Phiếu tự đánh giá đã nộp, không sửa được dòng chấm.' USING ERRCODE = 'P0001';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER assessment_items_locked_guard
  BEFORE INSERT OR UPDATE OR DELETE ON assessment_items
  FOR EACH ROW EXECUTE FUNCTION assessment_items_locked_guard();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION assessment_item_media_locked_guard() RETURNS trigger AS $$
DECLARE
  a_kind assessment_kind;
  a_status varchar;
BEGIN
  SELECT a.kind, a.status INTO a_kind, a_status FROM assessments a
    JOIN assessment_items i ON i.assessment_id = a.id
    WHERE i.id = COALESCE(NEW.assessment_item_id, OLD.assessment_item_id);
  IF a_kind = 'self' AND a_status IN ('submitted', 'pending_review', 'approved') THEN
    RAISE EXCEPTION 'Phiếu tự đánh giá đã nộp, không sửa được ảnh minh chứng.' USING ERRCODE = 'P0001';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER assessment_item_media_locked_guard
  BEFORE INSERT OR DELETE ON assessment_item_media
  FOR EACH ROW EXECUTE FUNCTION assessment_item_media_locked_guard();
