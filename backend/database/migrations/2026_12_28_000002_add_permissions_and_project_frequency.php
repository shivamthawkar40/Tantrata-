<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('users')) {
            Schema::table('users', function (Blueprint $table) {
                if (!Schema::hasColumn('users', 'permissions')) {
                    $table->json('permissions')->nullable()->after('role');
                }
            });
        }

        if (Schema::hasTable('projects')) {
            Schema::table('projects', function (Blueprint $table) {
                if (!Schema::hasColumn('projects', 'frequency')) {
                    $table->string('frequency', 30)->nullable()->default('one_time')->after('payment_plan');
                }
            });

            DB::table('projects')
                ->whereNull('frequency')
                ->update(['frequency' => DB::raw("COALESCE(payment_plan, 'one_time')")]);
        }

        if (Schema::hasTable('billings')) {
            Schema::table('billings', function (Blueprint $table) {
                if (!Schema::hasColumn('billings', 'project_id')) {
                    $table->unsignedBigInteger('project_id')->nullable()->index()->after('service_id');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('users') && Schema::hasColumn('users', 'permissions')) {
            Schema::table('users', function (Blueprint $table) {
                $table->dropColumn('permissions');
            });
        }

        if (Schema::hasTable('projects') && Schema::hasColumn('projects', 'frequency')) {
            Schema::table('projects', function (Blueprint $table) {
                $table->dropColumn('frequency');
            });
        }

        if (Schema::hasTable('billings') && Schema::hasColumn('billings', 'project_id')) {
            Schema::table('billings', function (Blueprint $table) {
                $table->dropColumn('project_id');
            });
        }
    }
};
