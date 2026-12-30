<?php

namespace App\Providers;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        error_reporting(E_ALL & ~E_DEPRECATED & ~E_USER_DEPRECATED);
        $previous = set_error_handler(null);
        if (is_callable($previous)) {
            set_error_handler(function (int $level, string $message, string $file = '', int $line = 0) use ($previous) {
                if (
                    $level === E_DEPRECATED
                    || $level === E_USER_DEPRECATED
                    || str_contains($message, 'will be required in PHP')
                    || str_contains($message, 'is deprecated')
                ) {
                    return true;
                }
                return $previous($level, $message, $file, $line);
            });
        }

        // Enable SQLite WAL mode & concurrency pragmas to prevent lock hangs under multi-user access
        try {
            if (DB::connection()->getDriverName() === 'sqlite') {
                DB::statement('PRAGMA journal_mode = WAL;');
                DB::statement('PRAGMA busy_timeout = 5000;');
                DB::statement('PRAGMA synchronous = NORMAL;');
            }
        } catch (\Throwable) {
            // Skip silently during non-DB CLI commands (e.g. package discovery)
        }
    }
}
