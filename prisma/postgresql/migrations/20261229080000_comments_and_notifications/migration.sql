-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('COMMENT_ON_PASTE', 'MENTION_IN_COMMENT', 'REPLY_TO_COMMENT');

-- AlterTable
ALTER TABLE "comments" ADD COLUMN     "client_mutation_id" TEXT,
ADD COLUMN     "edited_at" TIMESTAMP(3),
ADD COLUMN     "mentions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "parent_id" BIGINT,
ADD COLUMN     "reply_to_user_id" TEXT,
ADD COLUMN     "target_file_id" TEXT,
ADD COLUMN     "target_filename" TEXT,
ADD COLUMN     "target_revision" INTEGER,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "user_notifications" (
    "id" TEXT NOT NULL,
    "recipient_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "paste_id" TEXT NOT NULL,
    "comment_id" BIGINT NOT NULL,
    "target_file_id" TEXT,
    "target_filename" TEXT,
    "excerpt" TEXT NOT NULL DEFAULT '',
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_notifications_inbox_idx" ON "user_notifications"("recipient_id", "read_at", "created_at" DESC);

-- CreateIndex
CREATE INDEX "user_notifications_timeline_idx" ON "user_notifications"("recipient_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "user_notifications_comment_recipient_key" ON "user_notifications"("comment_id", "recipient_id");

-- CreateIndex
CREATE UNIQUE INDEX "comments_client_mutation_id_key" ON "comments"("client_mutation_id");

-- CreateIndex
CREATE INDEX "comments_paste_thread_idx" ON "comments"("paste_id", "parent_id", "created_at" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "comments_id_paste_id_key" ON "comments"("id", "paste_id");

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_parent_id_paste_id_fkey" FOREIGN KEY ("parent_id", "paste_id") REFERENCES "comments"("id", "paste_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_reply_to_user_id_fkey" FOREIGN KEY ("reply_to_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_paste_id_fkey" FOREIGN KEY ("paste_id") REFERENCES "pastes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_comment_id_paste_id_fkey" FOREIGN KEY ("comment_id", "paste_id") REFERENCES "comments"("id", "paste_id") ON DELETE CASCADE ON UPDATE CASCADE;
