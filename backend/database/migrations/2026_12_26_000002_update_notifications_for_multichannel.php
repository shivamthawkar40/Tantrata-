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

        // 1. Add SMS / WhatsApp toggles to reminder_settings
        if (Schema::hasTable('reminder_settings')) {
            Schema::table('reminder_settings', function (Blueprint $table) {
                if (!Schema::hasColumn('reminder_settings', 'sms_enabled')) {
                    $table->boolean('sms_enabled')->default(true)->after('email_enabled');
                }
                if (!Schema::hasColumn('reminder_settings', 'whatsapp_enabled')) {
                    $table->boolean('whatsapp_enabled')->default(true)->after('sms_enabled');
                }
            });
        }

        // 2. Rebuild reminders & notification_logs cleanly on SQLite so multi-channel types work without CHECK constraint failures
        if ($driver === 'sqlite') {
            DB::statement('PRAGMA foreign_keys = OFF;');

            // Reminders table
            if (Schema::hasTable('reminders')) {
                Schema::create('reminders_new', function (Blueprint $table) {
                    $table->id();
                    $table->foreignId('client_id')->constrained()->cascadeOnDelete();
                    $table->string('related_type')->nullable();
                    $table->unsignedBigInteger('related_id')->nullable();
                    $table->string('title');
                    $table->text('description')->nullable();
                    $table->string('category')->default('Custom Reminder');
                    $table->date('due_date');
                    $table->date('reminder_date');
                    $table->string('priority', 20)->default('medium');
                    $table->string('notification_type', 30)->default('all');
                    $table->string('repeat_frequency', 20)->default('one_time');
                    $table->string('status', 20)->default('active');
                    $table->timestamp('completed_at')->nullable();
                    $table->date('snoozed_until')->nullable();
                    $table->boolean('is_auto_generated')->default(false);
                    $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
                    $table->timestamps();

                    $table->index(['related_type', 'related_id']);
                    $table->index(['status', 'reminder_date']);
                });

                DB::statement('INSERT INTO reminders_new (id, client_id, related_type, related_id, title, description, category, due_date, reminder_date, priority, notification_type, repeat_frequency, status, completed_at, snoozed_until, is_auto_generated, created_by, created_at, updated_at) SELECT id, client_id, related_type, related_id, title, description, category, due_date, reminder_date, priority, notification_type, repeat_frequency, status, completed_at, snoozed_until, is_auto_generated, created_by, created_at, updated_at FROM reminders');
                Schema::drop('reminders');
                Schema::rename('reminders_new', 'reminders');
            }

            // Notification logs table
            if (Schema::hasTable('notification_logs')) {
                Schema::create('notification_logs_new', function (Blueprint $table) {
                    $table->id();
                    $table->foreignId('reminder_id')->nullable()->constrained('reminders')->cascadeOnDelete();
                    $table->foreignId('client_id')->nullable()->constrained('clients')->cascadeOnDelete();
                    $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                    $table->string('notification_type', 30)->default('in_app'); // in_app, email, sms, whatsapp
                    $table->string('recipient')->nullable();
                    $table->string('notification_stage')->default('manual');
                    $table->timestamp('scheduled_at')->nullable();
                    $table->timestamp('sent_at')->nullable();
                    $table->timestamp('read_at')->nullable();
                    $table->string('delivery_status', 30)->default('sent'); // pending, sent, logged, failed
                    $table->text('error_message')->nullable();
                    $table->timestamps();

                    $table->index(['reminder_id', 'notification_type', 'notification_stage'], 'notif_reminder_type_stage_idx');
                });

                DB::statement('INSERT INTO notification_logs_new (id, reminder_id, client_id, notification_type, notification_stage, scheduled_at, sent_at, read_at, delivery_status, error_message, created_at, updated_at) SELECT id, reminder_id, client_id, notification_type, notification_stage, scheduled_at, sent_at, read_at, delivery_status, error_message, created_at, updated_at FROM notification_logs');
                Schema::drop('notification_logs');
                Schema::rename('notification_logs_new', 'notification_logs');
            }

            DB::statement('PRAGMA foreign_keys = ON;');
        } else {
            Schema::table('notification_logs', function (Blueprint $table) {
                $table->string('notification_type', 30)->default('in_app')->change();
                $table->string('delivery_status', 30)->default('sent')->change();
                if (!Schema::hasColumn('notification_logs', 'user_id')) {
                    $table->foreignId('user_id')->nullable()->after('client_id')->constrained('users')->nullOnDelete();
                }
                if (!Schema::hasColumn('notification_logs', 'recipient')) {
                    $table->string('recipient')->nullable()->after('notification_type');
                }
            });
            Schema::table('reminders', function (Blueprint $table) {
                $table->string('notification_type', 30)->default('all')->change();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('reminder_settings')) {
            Schema::table('reminder_settings', function (Blueprint $table) {
                $cols = array_filter([
                    Schema::hasColumn('reminder_settings', 'sms_enabled') ? 'sms_enabled' : null,
                    Schema::hasColumn('reminder_settings', 'whatsapp_enabled') ? 'whatsapp_enabled' : null,
                ]);
                if (!empty($cols)) {
                    $table->dropColumn($cols);
                }
            });
        }
    }
};
