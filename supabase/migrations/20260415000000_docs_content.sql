-- Editable documentation content (admin-only)
CREATE TABLE docs_content (
  tab_id TEXT PRIMARY KEY,
  html_content TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES auth.users(id)
);

ALTER TABLE docs_content ENABLE ROW LEVEL SECURITY;

-- Public read access
CREATE POLICY "docs_content_read" ON docs_content
  FOR SELECT USING (true);

-- No direct writes via RLS — all writes go through supabaseAdmin
