-- BR-21: người thuộc đơn vị thực hiện không bao giờ được đóng việc khắc phục (lớp bảo vệ ở DB, ngoài kiểm tra ở service).
CREATE OR REPLACE FUNCTION corrective_close_guard() RETURNS trigger AS $$
DECLARE closer_unit uuid;
BEGIN
  IF NEW.status = 'closed' AND (OLD.status IS DISTINCT FROM 'closed') THEN
    SELECT unit_id INTO closer_unit FROM "user" WHERE id = NEW.closed_by;
    IF closer_unit IS NOT NULL AND closer_unit = NEW.unit_id THEN
      RAISE EXCEPTION 'Người thuộc đơn vị thực hiện không được đóng việc khắc phục (BR-21).';
    END IF;
  END IF;
  IF OLD.status = 'closed' AND NEW.status <> 'closed' THEN
    RAISE EXCEPTION 'Việc khắc phục đã đóng, không mở lại được.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER corrective_close_guard_trg BEFORE UPDATE ON corrective_actions
  FOR EACH ROW EXECUTE FUNCTION corrective_close_guard();
