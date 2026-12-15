-- CreateEnum
CREATE TYPE "GroupOrderStatus" AS ENUM ('open', 'closed', 'cancelled');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "group_order_id" UUID;

-- CreateTable
CREATE TABLE "group_orders" (
    "id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "organiser_id" UUID NOT NULL,
    "title" TEXT,
    "closes_at" TIMESTAMP(3) NOT NULL,
    "pickup_slot_start" TIMESTAMP(3) NOT NULL,
    "pickup_slot_end" TIMESTAMP(3) NOT NULL,
    "status" "GroupOrderStatus" NOT NULL DEFAULT 'open',
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "group_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_order_members" (
    "id" UUID NOT NULL,
    "group_order_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "order_id" UUID,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "group_order_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_orders_status_closes_at_idx" ON "group_orders"("status", "closes_at");

-- CreateIndex
CREATE INDEX "group_orders_seller_id_created_at_idx" ON "group_orders"("seller_id", "created_at");

-- CreateIndex
CREATE INDEX "group_orders_organiser_id_created_at_idx" ON "group_orders"("organiser_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "group_order_members_order_id_key" ON "group_order_members"("order_id");

-- CreateIndex
CREATE INDEX "group_order_members_user_id_idx" ON "group_order_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "group_order_members_group_order_id_user_id_key" ON "group_order_members"("group_order_id", "user_id");

-- CreateIndex
CREATE INDEX "orders_group_order_id_idx" ON "orders"("group_order_id");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_group_order_fkey" FOREIGN KEY ("group_order_id") REFERENCES "group_orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "group_orders" ADD CONSTRAINT "group_orders_seller_fkey" FOREIGN KEY ("seller_id") REFERENCES "seller_profiles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "group_orders" ADD CONSTRAINT "group_orders_organiser_fkey" FOREIGN KEY ("organiser_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "group_order_members" ADD CONSTRAINT "group_order_members_group_fkey" FOREIGN KEY ("group_order_id") REFERENCES "group_orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "group_order_members" ADD CONSTRAINT "group_order_members_user_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "group_order_members" ADD CONSTRAINT "group_order_members_order_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;


-- Hand-written checks (prompt 29).
ALTER TABLE "group_orders"
  ADD CONSTRAINT "group_orders_slot_check" CHECK ("pickup_slot_start" < "pickup_slot_end" AND "closes_at" < "pickup_slot_start"),
  ADD CONSTRAINT "group_orders_title_check" CHECK ("title" IS NULL OR char_length("title") BETWEEN 2 AND 60);
