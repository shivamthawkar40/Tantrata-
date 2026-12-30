<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('clients', function (Blueprint $table) {
            if (!Schema::hasColumn('clients', 'is_locked')) {
                $table->boolean('is_locked')->default(false)->after('notes');
                $table->index('is_locked');
            }
            if (!Schema::hasColumn('clients', 'lock_pin')) {
                $table->string('lock_pin')->nullable()->after('is_locked');
            }
            if (!Schema::hasColumn('clients', 'locked_by')) {
                $table->foreignId('locked_by')->nullable()->after('lock_pin')->constrained('users')->nullOnDelete();
            }
            if (!Schema::hasColumn('clients', 'locked_at')) {
                $table->timestamp('locked_at')->nullable()->after('locked_by');
            }
        });

        if (!Schema::hasTable('client_access_permissions')) {
            Schema::create('client_access_permissions', function (Blueprint $table) {
                $table->id();
                $table->foreignId('client_id')->constrained('clients')->cascadeOnDelete();
                $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
                $table->boolean('can_view')->default(false);
                $table->foreignId('granted_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamps();
                $table->unique(['client_id', 'user_id']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('client_access_permissions');

        Schema::table('clients', function (Blueprint $table) {
            if (Schema::hasColumn('clients', 'locked_by')) {
                $table->dropConstrainedForeignId('locked_by');
            }
            foreach (['locked_at', 'lock_pin', 'is_locked'] as $col) {
                if (Schema::hasColumn('clients', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
