ALTER TABLE "comments"
    ADD COLUMN "line_start" INTEGER,
    ADD COLUMN "line_end" INTEGER,
    ADD COLUMN "line_side" TEXT,
    ADD COLUMN "anchor_snippet" TEXT,
    ADD COLUMN "resolved_at" TIMESTAMP(3),
    ADD COLUMN "resolved_by_id" TEXT,
    ADD CONSTRAINT "comments_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id")
        REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT "comments_line_range_chk" CHECK (
        ("line_start" IS NULL AND "line_end" IS NULL AND "line_side" IS NULL AND "anchor_snippet" IS NULL)
        OR ("line_start" IS NOT NULL AND "line_end" IS NOT NULL
            AND "line_start" >= 1 AND "line_end" >= "line_start"
            AND "line_end"::bigint - "line_start" <= 50
            AND "target_revision" IS NOT NULL
            AND ("target_file_id" IS NOT NULL OR "target_filename" IS NOT NULL)
            AND ("line_side" IS NULL OR "line_side" IN ('old', 'new')))
    ),
    ADD CONSTRAINT "comments_resolution_chk" CHECK (
        ("resolved_at" IS NULL AND "resolved_by_id" IS NULL)
        OR ("resolved_at" IS NOT NULL AND "parent_id" IS NULL AND "line_start" IS NOT NULL)
    );

CREATE INDEX "comments_paste_file_line_idx" ON "comments"("paste_id", "target_file_id", "line_start");
