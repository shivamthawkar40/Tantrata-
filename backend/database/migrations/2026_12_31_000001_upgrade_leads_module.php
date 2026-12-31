<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('leads')) {
            Schema::table('leads', function (Blueprint $table) {
                if (!Schema::hasColumn('leads', 'service_id')) {
                    $table->foreignId('service_id')->nullable()->after('email')->constrained('services')->nullOnDelete();
                }
                if (!Schema::hasColumn('leads', 'service_ids')) {
                    $table->json('service_ids')->nullable()->after('service_id');
                }
                if (!Schema::hasColumn('leads', 'costing_amount')) {
                    $table->decimal('costing_amount', 12, 2)->nullable()->after('estimated_value');
                }
                if (!Schema::hasColumn('leads', 'costing_notes')) {
                    $table->text('costing_notes')->nullable()->after('costing_amount');
                }
                if (!Schema::hasColumn('leads', 'last_call_status')) {
                    $table->string('last_call_status', 40)->nullable()->after('notes');
                }
                if (!Schema::hasColumn('leads', 'last_call_at')) {
                    $table->timestamp('last_call_at')->nullable()->after('last_call_status');
                }
            });
        }

        if (!Schema::hasTable('lead_communications')) {
            Schema::create('lead_communications', function (Blueprint $table) {
                $table->id();
                $table->foreignId('lead_id')->constrained('leads')->cascadeOnDelete();
                $table->string('call_status', 40)->default('Called');
                $table->dateTime('communicated_at');
                $table->text('notes')->nullable();
                $table->foreignId('logged_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamps();

                $table->index('lead_id');
                $table->index('communicated_at');
                $table->index('call_status');
            });
        }

        if (!Schema::hasTable('lead_meetings')) {
            Schema::create('lead_meetings', function (Blueprint $table) {
                $table->id();
                $table->foreignId('lead_id')->constrained('leads')->cascadeOnDelete();
                $table->string('title', 180);
                $table->date('meeting_date');
                $table->string('meeting_time', 16)->default('10:00');
                $table->foreignId('assigned_staff_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('status', 40)->default('Scheduled');
                $table->string('mode', 60)->nullable();
                $table->string('location_or_link', 255)->nullable();
                $table->text('notes')->nullable();
                $table->boolean('email_sent')->default(false);
                $table->string('email_status', 255)->nullable();
                $table->boolean('whatsapp_sent')->default(false);
                $table->string('whatsapp_status', 255)->nullable();
                $table->timestamp('reminder_sent_at')->nullable();
                $table->foreignId('in_app_reminder_id')->nullable()->constrained('reminders')->nullOnDelete();
                $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamps();

                $table->index('lead_id');
                $table->index('assigned_staff_id');
                $table->index('meeting_date');
                $table->index('status');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('lead_meetings');
        Schema::dropIfExists('lead_communications');

        if (Schema::hasTable('leads')) {
            Schema::table('leads', function (Blueprint $table) {
                if (Schema::hasColumn('leads', 'service_id')) {
                    $table->dropConstrainedForeignId('service_id');
                }
                foreach (['service_ids', 'costing_amount', 'costing_notes', 'last_call_status', 'last_call_at'] as $col) {
                    if (Schema::hasColumn('leads', $col)) {
                        $table->dropColumn($col);
                    }
                }
            });
        }
    }
};
