<?php

namespace App\Console;

use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Console\Kernel as ConsoleKernel;

class Kernel extends ConsoleKernel
{
    /**
     * Define the application's command schedule.
     *
     * Requires a cron entry on the server:
     *   * * * * * cd /path/to/backend && php artisan schedule:run >> /dev/null 2>&1
     */
    protected function schedule(Schedule $schedule): void
    {
        // Sanctum marks tokens expired by date but leaves the rows in place.
        // Clear out anything that has been expired for a day.
        $schedule->command('sanctum:prune-expired --hours=24')
            ->daily()
            ->description('Delete expired API tokens');
    }

    /**
     * Register the commands for the application.
     */
    protected function commands(): void
    {
        $this->load(__DIR__.'/Commands');

        require base_path('routes/console.php');
    }
}
