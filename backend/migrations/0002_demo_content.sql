-- Demo documents carry their fictional text so a downloaded copy verifies as a match. NULL for real uploads.
ALTER TABLE documents ADD COLUMN demo_content text;
