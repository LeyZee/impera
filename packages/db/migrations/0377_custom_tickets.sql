ALTER TABLE "custom_orders" ADD COLUMN "ticket" jsonb;--> statement-breakpoint
ALTER TABLE "custom_orders" ADD COLUMN "conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "custom_orders" ADD COLUMN "asked_by" text;--> statement-breakpoint
ALTER TABLE "custom_orders" ADD COLUMN "asked_by_name" text;--> statement-breakpoint
ALTER TABLE "custom_orders" ADD CONSTRAINT "custom_orders_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_orders" ADD CONSTRAINT "custom_orders_asked_by_user_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_orders" ADD CONSTRAINT "custom_orders_ticket_check" CHECK (("custom_orders"."ticket" is null and "custom_orders"."asked_by_name" is null) or ("custom_orders"."ticket" is not null and jsonb_typeof("custom_orders"."ticket") = 'object' and "custom_orders"."asked_by_name" is not null));