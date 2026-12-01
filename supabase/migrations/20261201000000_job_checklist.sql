-- The job checklist (BJH's import & export shipment documentation sheet):
-- one row per item staff have ticked on a job. The list of items lives in the
-- contracts; an item with no row is not done yet. The row keeps the latest
-- state and who set it.

CREATE TABLE app.job_checklist_item (
  job_id uuid NOT NULL REFERENCES app.job (job_id),
  item_key text NOT NULL CHECK (item_key ~ '^[a-z]+\.[a-z_]{1,60}$'),
  status text NOT NULL CHECK (status IN ('open', 'done', 'not_needed')),
  updated_by uuid NOT NULL REFERENCES auth.users (id),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (job_id, item_key)
);

ALTER TABLE app.job_checklist_item ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE app.job_checklist_item FROM PUBLIC, anon, authenticated;
