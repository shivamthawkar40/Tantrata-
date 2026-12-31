<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::getDriverName();

        if ($driver === 'sqlite') {
            DB::statement('PRAGMA foreign_keys = OFF;');
            DB::transaction(function () {
                DB::statement('
                    CREATE TABLE "users_new" (
                        "id" integer primary key autoincrement not null,
                        "name" varchar not null,
                        "phone" varchar,
                        "email" varchar not null,
                        "email_verified_at" datetime,
                        "password" varchar not null,
                        "role" varchar not null default \'staff\',
                        "client_id" integer null,
                        "remember_token" varchar,
                        "created_at" datetime,
                        "updated_at" datetime,
                        "is_active" tinyint(1) not null default \'1\',
                        "email_notifications_enabled" tinyint(1) not null default \'1\',
                        "sms_notifications_enabled" tinyint(1) not null default \'1\',
                        "whatsapp_notifications_enabled" tinyint(1) not null default \'1\',
                        "permissions" text,
                        foreign key("client_id") references "clients"("id") on delete set null
                    )
                ');

                DB::statement('
                    INSERT INTO "users_new" (
                        "id", "name", "phone", "email", "email_verified_at", "password",
                        "role", "client_id", "remember_token", "created_at", "updated_at",
                        "is_active", "email_notifications_enabled", "sms_notifications_enabled",
                        "whatsapp_notifications_enabled", "permissions"
                    )
                    SELECT
                        "id", "name", "phone", "email", "email_verified_at", "password",
                        "role", NULL, "remember_token", "created_at", "updated_at",
                        "is_active", "email_notifications_enabled", "sms_notifications_enabled",
                        "whatsapp_notifications_enabled", "permissions"
                    FROM "users"
                ');

                DB::statement('DROP TABLE "users"');
                DB::statement('ALTER TABLE "users_new" RENAME TO "users"');
                DB::statement('CREATE UNIQUE INDEX "users_email_unique" on "users" ("email")');
                DB::statement('CREATE INDEX "users_client_id_index" on "users" ("client_id")');
                DB::statement('CREATE INDEX "users_role_index" on "users" ("role")');
            });
            DB::statement('PRAGMA foreign_keys = ON;');
        } else {
            Schema::table('users', function (Blueprint $table) {
                if (!Schema::hasColumn('users', 'client_id')) {
                    $table->foreignId('client_id')->nullable()->after('role')->constrained('clients')->nullOnDelete();
                }
                $table->string('role', 32)->default('staff')->change();
            });
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() !== 'sqlite') {
            Schema::table('users', function (Blueprint $table) {
                if (Schema::hasColumn('users', 'client_id')) {
                    $table->dropConstrainedForeignId('client_id');
                }
            });
        }
    }
};
