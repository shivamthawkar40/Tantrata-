<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('reminders')) {
            Schema::table('reminders', function (Blueprint $table) {
                if (!Schema::hasColumn('reminders', 'days_before_due')) {
                    $table->unsignedInteger('days_before_due')->default(5)->after('reminder_date');
                }
                if (!Schema::hasColumn('reminders', 'emails_per_day')) {
                    $table->unsignedInteger('emails_per_day')->default(1)->after('days_before_due');
                }
                if (!Schema::hasColumn('reminders', 'stop_on_acknowledge')) {
                    $table->boolean('stop_on_acknowledge')->default(true)->after('emails_per_day');
                }
                if (!Schema::hasColumn('reminders', 'acknowledged_at')) {
                    $table->timestamp('acknowledged_at')->nullable()->after('completed_at');
                }
                if (!Schema::hasColumn('reminders', 'acknowledged_by')) {
                    $table->foreignId('acknowledged_by')->nullable()->after('acknowledged_at')->constrained('users')->nullOnDelete();
                }
                if (!Schema::hasColumn('reminders', 'emails_sent_today')) {
                    $table->unsignedInteger('emails_sent_today')->default(0)->after('snoozed_until');
                }
                if (!Schema::hasColumn('reminders', 'last_email_sent_date')) {
                    $table->date('last_email_sent_date')->nullable()->after('emails_sent_today');
                }
                if (!Schema::hasColumn('reminders', 'last_email_sent_at')) {
                    $table->timestamp('last_email_sent_at')->nullable()->after('last_email_sent_date');
                }
            });
        }

        if (Schema::hasTable('reminder_settings')) {
            Schema::table('reminder_settings', function (Blueprint $table) {
                if (!Schema::hasColumn('reminder_settings', 'emails_per_day')) {
                    $table->unsignedInteger('emails_per_day')->default(1)->after('reminder_days');
                }
                if (!Schema::hasColumn('reminder_settings', 'stop_on_acknowledge')) {
                    $table->boolean('stop_on_acknowledge')->default(true)->after('repeat_enabled');
                }
            });

            DB::table('reminder_settings')->where('billing_type', 'biennial')->delete();
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('reminders')) {
            Schema::table('reminders', function (Blueprint $table) {
                foreach ([
                    'acknowledged_by',
                    'acknowledged_at',
                    'stop_on_acknowledge',
                    'emails_per_day',
                    'days_before_due',
                    'emails_sent_today',
                    'last_email_sent_date',
                    'last_email_sent_at',
                ] as $col) {
                    if (Schema::hasColumn('reminders', $col)) {
                        if ($col === 'acknowledged_by') {
                            try {
                                $table->dropConstrainedForeignId($col);
                            } catch (\Throwable) {
                                $table->dropColumn($col);
                            }
                        } else {
                            $table->dropColumn($col);
                        }
                    }
                }
            });
        }

        if (Schema::hasTable('reminder_settings')) {
            Schema::table('reminder_settings', function (Blueprint $table) {
                $cols = array_filter([
                    Schema::hasColumn('reminder_settings', 'emails_per_day') ? 'emails_per_day' : null,
                    Schema::hasColumn('reminder_settings', 'stop_on_acknowledge') ? 'stop_on_acknowledge' : null,
                ]);
                if (!empty($cols)) {
                    $table->dropColumn($cols);
                }
            });
        }
    }
};
