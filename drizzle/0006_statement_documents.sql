CREATE TABLE "statement_document_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"event_kind" varchar(24) NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"metadata_json" jsonb NOT NULL,
	CONSTRAINT "statement_events_doc_kind_uq" UNIQUE("owner_user_id","account_id","document_id","event_kind"),
	CONSTRAINT "statement_events_req_kind_uq" UNIQUE("owner_user_id","account_id","request_id","event_kind"),
	CONSTRAINT "statement_event_kind_valid" CHECK ("statement_document_events"."event_kind" IN ('UPLOADED','DELETED'))
);
--> statement-breakpoint
CREATE TABLE "statement_documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"statement_period" varchar(7) NOT NULL,
	"status" varchar(24) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"mime_type" varchar(64) NOT NULL,
	"byte_size" integer NOT NULL,
	"sha256_hex" char(64) NOT NULL,
	"storage_provider" varchar(32) NOT NULL,
	"storage_key" text,
	"request_id" uuid NOT NULL,
	"delete_request_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"uploaded_at" timestamp with time zone,
	"uploaded_by" uuid NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"blob_deleted_at" timestamp with time zone,
	CONSTRAINT "statement_docs_scope_id_uq" UNIQUE("owner_user_id","account_id","id"),
	CONSTRAINT "statement_docs_scope_req_uq" UNIQUE("owner_user_id","account_id","request_id"),
	CONSTRAINT "statement_period_format" CHECK ("statement_documents"."statement_period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' AND left("statement_documents"."statement_period", 4) <> '0000'),
	CONSTRAINT "statement_status_valid" CHECK ("statement_documents"."status" IN ('PENDING_UPLOAD','ACTIVE','FAILED_UPLOAD','DELETED')),
	CONSTRAINT "statement_mime_pdf" CHECK ("statement_documents"."mime_type" = 'application/pdf'),
	CONSTRAINT "statement_byte_size_bounds" CHECK ("statement_documents"."byte_size" > 0 AND "statement_documents"."byte_size" <= 4194304),
	CONSTRAINT "statement_sha256_hex_format" CHECK ("statement_documents"."sha256_hex" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "statement_storage_provider_valid" CHECK ("statement_documents"."storage_provider" IN ('vercel_blob','local_fs')),
	CONSTRAINT "statement_status_columns_consistent" CHECK (("statement_documents"."status" = 'PENDING_UPLOAD' AND "statement_documents"."uploaded_at" IS NULL AND "statement_documents"."deleted_at" IS NULL AND "statement_documents"."deleted_by" IS NULL AND "statement_documents"."delete_request_id" IS NULL AND "statement_documents"."blob_deleted_at" IS NULL AND "statement_documents"."storage_key" IS NOT NULL AND length("statement_documents"."storage_key") > 0)
      OR ("statement_documents"."status" = 'ACTIVE' AND "statement_documents"."uploaded_at" IS NOT NULL AND "statement_documents"."deleted_at" IS NULL AND "statement_documents"."deleted_by" IS NULL AND "statement_documents"."delete_request_id" IS NULL AND "statement_documents"."blob_deleted_at" IS NULL AND "statement_documents"."storage_key" IS NOT NULL AND length("statement_documents"."storage_key") > 0)
      OR ("statement_documents"."status" = 'FAILED_UPLOAD' AND "statement_documents"."uploaded_at" IS NULL AND "statement_documents"."deleted_at" IS NULL AND "statement_documents"."deleted_by" IS NULL AND "statement_documents"."delete_request_id" IS NULL AND (("statement_documents"."blob_deleted_at" IS NULL AND "statement_documents"."storage_key" IS NOT NULL AND length("statement_documents"."storage_key") > 0) OR ("statement_documents"."blob_deleted_at" IS NOT NULL AND "statement_documents"."storage_key" IS NULL)))
      OR ("statement_documents"."status" = 'DELETED' AND "statement_documents"."uploaded_at" IS NOT NULL AND "statement_documents"."deleted_at" IS NOT NULL AND "statement_documents"."deleted_by" IS NOT NULL AND "statement_documents"."delete_request_id" IS NOT NULL AND (("statement_documents"."blob_deleted_at" IS NULL AND "statement_documents"."storage_key" IS NOT NULL AND length("statement_documents"."storage_key") > 0) OR ("statement_documents"."blob_deleted_at" IS NOT NULL AND "statement_documents"."storage_key" IS NULL))))
);
--> statement-breakpoint
ALTER TABLE "statement_document_events" ADD CONSTRAINT "statement_document_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "statement_document_events" ADD CONSTRAINT "statement_events_doc_fk" FOREIGN KEY ("owner_user_id","account_id","document_id") REFERENCES "public"."statement_documents"("owner_user_id","account_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "statement_documents" ADD CONSTRAINT "statement_documents_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "statement_documents" ADD CONSTRAINT "statement_documents_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "statement_documents" ADD CONSTRAINT "statement_docs_account_fk" FOREIGN KEY ("owner_user_id","account_id") REFERENCES "public"."accounts"("owner_user_id","id") ON DELETE restrict ON UPDATE no action;

--> statement-breakpoint
CREATE UNIQUE INDEX "statement_documents_active_sha256_uq" ON "statement_documents" ("owner_user_id", "account_id", "sha256_hex") WHERE "status" = 'ACTIVE';--> statement-breakpoint
CREATE UNIQUE INDEX "statement_documents_storage_key_uq" ON "statement_documents" ("owner_user_id", "account_id", "storage_key") WHERE "storage_key" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "statement_documents_delete_request_uq" ON "statement_documents" ("owner_user_id", "account_id", "delete_request_id") WHERE "delete_request_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "statement_documents_active_list_idx" ON "statement_documents" ("owner_user_id", "account_id", "statement_period" DESC, "uploaded_at" DESC, "id" DESC) WHERE "status" = 'ACTIVE';--> statement-breakpoint
CREATE OR REPLACE FUNCTION "hb_statement_documents_update_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
    OR NEW.account_id IS DISTINCT FROM OLD.account_id
    OR NEW.statement_period IS DISTINCT FROM OLD.statement_period
    OR NEW.original_filename IS DISTINCT FROM OLD.original_filename
    OR NEW.mime_type IS DISTINCT FROM OLD.mime_type
    OR NEW.byte_size IS DISTINCT FROM OLD.byte_size
    OR NEW.sha256_hex IS DISTINCT FROM OLD.sha256_hex
    OR NEW.storage_provider IS DISTINCT FROM OLD.storage_provider
    OR NEW.request_id IS DISTINCT FROM OLD.request_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by THEN
    RAISE EXCEPTION 'IMMUTABLE_STATEMENT_IDENTITY' USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'PENDING_UPLOAD' AND NEW.status = 'ACTIVE' THEN
    IF NEW.storage_key IS DISTINCT FROM OLD.storage_key
      OR NEW.uploaded_at IS NULL
      OR NEW.deleted_at IS NOT NULL
      OR NEW.deleted_by IS NOT NULL
      OR NEW.delete_request_id IS NOT NULL
      OR NEW.blob_deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'INVALID_STATEMENT_TRANSITION' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'PENDING_UPLOAD' AND NEW.status = 'FAILED_UPLOAD' THEN
    IF NEW.storage_key IS DISTINCT FROM OLD.storage_key
      OR NEW.uploaded_at IS NOT NULL
      OR NEW.deleted_at IS NOT NULL
      OR NEW.deleted_by IS NOT NULL
      OR NEW.delete_request_id IS NOT NULL
      OR NEW.blob_deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'INVALID_STATEMENT_TRANSITION' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'ACTIVE' AND NEW.status = 'DELETED' THEN
    IF NEW.storage_key IS DISTINCT FROM OLD.storage_key
      OR NEW.uploaded_at IS DISTINCT FROM OLD.uploaded_at
      OR NEW.deleted_at IS NULL
      OR NEW.deleted_by IS NULL
      OR NEW.delete_request_id IS NULL
      OR NEW.blob_deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'INVALID_STATEMENT_TRANSITION' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status IN ('DELETED', 'FAILED_UPLOAD') AND NEW.status = OLD.status THEN
    IF OLD.blob_deleted_at IS NULL
      AND NEW.blob_deleted_at IS NOT NULL
      AND NEW.storage_key IS NULL
      AND NEW.uploaded_at IS NOT DISTINCT FROM OLD.uploaded_at
      AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
      AND NEW.deleted_by IS NOT DISTINCT FROM OLD.deleted_by
      AND NEW.delete_request_id IS NOT DISTINCT FROM OLD.delete_request_id THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'INVALID_STATEMENT_TRANSITION' USING ERRCODE = '23514';
  END IF;

  RAISE EXCEPTION 'INVALID_STATEMENT_TRANSITION' USING ERRCODE = '23514';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "statement_documents_before_update_guard" BEFORE UPDATE ON "statement_documents" FOR EACH ROW EXECUTE FUNCTION "hb_statement_documents_update_guard"();--> statement-breakpoint
CREATE TRIGGER "statement_documents_before_delete_guard" BEFORE DELETE ON "statement_documents" FOR EACH ROW EXECUTE FUNCTION "hb_immutable"();--> statement-breakpoint
CREATE TRIGGER "statement_document_events_append_only_guard" BEFORE UPDATE OR DELETE ON "statement_document_events" FOR EACH ROW EXECUTE FUNCTION "hb_immutable"();
