<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('leads')) {
            return;
        }

        Schema::table('leads', function (Blueprint $table) {
            if (Schema::hasColumn('leads', 'company_name')) {
                $table->text('company_name')->nullable()->change();
            }
            if (Schema::hasColumn('leads', 'phone')) {
                $table->text('phone')->change();
            }
            if (Schema::hasColumn('leads', 'email')) {
                $table->text('email')->nullable()->change();
            }
            if (Schema::hasColumn('leads', 'notes')) {
                $table->text('notes')->nullable()->change();
            }
        });
    }

    public function down(): void
    {
        if (!Schema::hasTable('leads')) {
            return;
        }

        Schema::table('leads', function (Blueprint $table) {
            if (Schema::hasColumn('leads', 'company_name')) {
                $table->string('company_name', 160)->nullable()->change();
            }
            if (Schema::hasColumn('leads', 'phone')) {
                $table->string('phone', 30)->change();
            }
            if (Schema::hasColumn('leads', 'email')) {
                $table->string('email', 160)->nullable()->change();
            }
        });
    }
};
