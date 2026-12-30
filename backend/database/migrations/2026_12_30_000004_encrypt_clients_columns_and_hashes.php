<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() === 'sqlite') {
            DB::statement('DROP INDEX IF EXISTS idx_clients_phone');
            DB::statement('DROP INDEX IF EXISTS idx_clients_email');
        }

        Schema::table('clients', function (Blueprint $table) {
            $table->text('company_name')->nullable()->change();
            $table->text('phone')->nullable()->change();
            $table->text('email')->nullable()->change();
            $table->text('gst')->nullable()->change();
            $table->text('address')->nullable()->change();
            $table->text('notes')->nullable()->change();

            if (!Schema::hasColumn('clients', 'email_hash')) {
                $table->string('email_hash', 64)->nullable()->unique()->after('email');
            }
            if (!Schema::hasColumn('clients', 'phone_hash')) {
                $table->string('phone_hash', 64)->nullable()->unique()->after('phone');
            }
        });
    }

    public function down(): void
    {
        Schema::table('clients', function (Blueprint $table) {
            if (Schema::hasColumn('clients', 'email_hash')) {
                $table->dropUnique(['email_hash']);
                $table->dropColumn('email_hash');
            }
            if (Schema::hasColumn('clients', 'phone_hash')) {
                $table->dropUnique(['phone_hash']);
                $table->dropColumn('phone_hash');
            }

            $table->string('company_name', 150)->nullable()->change();
            $table->string('phone', 20)->nullable()->change();
            $table->string('email', 150)->nullable()->change();
            $table->string('gst', 30)->nullable()->change();
        });
    }
};
