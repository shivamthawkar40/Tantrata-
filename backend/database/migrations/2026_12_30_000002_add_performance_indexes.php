<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Add indexes on foreign keys and frequently filtered columns for fast multi-user queries.
     */
    public function up(): void
    {
        $indexes = [
            'clients' => ['created_at', 'phone', 'email'],
            'projects' => ['client_id', 'service_id', 'staff_id', 'status', 'end_date', 'created_at'],
            'billings' => ['client_id', 'project_id', 'service_id', 'status', 'billing_date', 'payment_date', 'renewal_date', 'created_at'],
            'reminders' => ['client_id', 'status', 'due_date', 'reminder_date', 'priority', 'created_at'],
            'notification_logs' => ['client_id', 'reminder_id', 'read_at', 'sent_at', 'created_at'],
            'activity_logs' => ['module', 'created_at'],
            'project_services' => ['project_id', 'service_id', 'staff_id', 'renewal_date'],
        ];

        $driver = Schema::getConnection()->getDriverName();

        foreach ($indexes as $table => $columns) {
            if (!Schema::hasTable($table)) {
                continue;
            }
            foreach ($columns as $column) {
                if (!Schema::hasColumn($table, $column)) {
                    continue;
                }
                $indexName = "idx_{$table}_{$column}";
                if ($driver === 'sqlite') {
                    DB::statement("CREATE INDEX IF NOT EXISTS \"{$indexName}\" ON \"{$table}\" (\"{$column}\")");
                } else {
                    try {
                        Schema::table($table, function ($t) use ($column, $indexName) {
                            $t->index($column, $indexName);
                        });
                    } catch (\Throwable) {
                        // Index already exists
                    }
                }
            }
        }
    }

    public function down(): void
    {
        $indexes = [
            'clients' => ['created_at', 'phone', 'email'],
            'projects' => ['client_id', 'service_id', 'staff_id', 'status', 'end_date', 'created_at'],
            'billings' => ['client_id', 'project_id', 'service_id', 'status', 'billing_date', 'payment_date', 'renewal_date', 'created_at'],
            'reminders' => ['client_id', 'status', 'due_date', 'reminder_date', 'priority', 'created_at'],
            'notification_logs' => ['client_id', 'reminder_id', 'read_at', 'sent_at', 'created_at'],
            'activity_logs' => ['module', 'created_at'],
            'project_services' => ['project_id', 'service_id', 'staff_id', 'renewal_date'],
        ];

        $driver = Schema::getConnection()->getDriverName();

        foreach ($indexes as $table => $columns) {
            if (!Schema::hasTable($table)) {
                continue;
            }
            foreach ($columns as $column) {
                $indexName = "idx_{$table}_{$column}";
                if ($driver === 'sqlite') {
                    DB::statement("DROP INDEX IF EXISTS \"{$indexName}\"");
                } else {
                    try {
                        Schema::table($table, function ($t) use ($indexName) {
                            $t->dropIndex($indexName);
                        });
                    } catch (\Throwable) {
                        // Ignore if missing
                    }
                }
            }
        }
    }
};
