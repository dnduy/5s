-- BR-10 + BR-13: khóa dòng chấm và ảnh của phiếu tự đánh giá đã nộp, và của phiếu kiểm tra đã công bố
-- (kết quả công bố không sửa được, ý kiến phản hồi không làm đổi điểm - BR-15).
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
  IF a_kind = 'inspection' AND a_status IN ('published', 'has_feedback') THEN
    RAISE EXCEPTION 'Phiếu kiểm tra đã công bố, không sửa được dòng chấm.' USING ERRCODE = 'P0001';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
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
  IF a_kind = 'inspection' AND a_status IN ('published', 'has_feedback') THEN
    RAISE EXCEPTION 'Phiếu kiểm tra đã công bố, không sửa được ảnh minh chứng.' USING ERRCODE = 'P0001';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
