<?php

use App\Http\Controllers\Api\ActivityLogController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BillingController;
use App\Http\Controllers\Api\ClientController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\LeadController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\ProjectController;
use App\Http\Controllers\Api\ProjectServiceController;
use App\Http\Controllers\Api\ReminderController;
use App\Http\Controllers\Api\ServiceController;
use App\Http\Controllers\Api\StaffController;
use Illuminate\Support\Facades\Route;

// Public Authentication Routes
Route::post('/auth/login', [AuthController::class, 'login']);

// Protected CRM & Billing Routes (require valid Bearer token)
Route::middleware('auth.token')->group(function () {
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::put('/auth/profile', [AuthController::class, 'updateProfile']);
    Route::post('/auth/change-password', [AuthController::class, 'changePassword']);
    Route::post('/auth/test-notifications', [AuthController::class, 'testNotifications']);

    Route::get('/dashboard', [DashboardController::class, 'index'])->middleware('module.perm:dashboard');

    Route::post('/billings/send-project-email', [BillingController::class, 'sendProjectEmail'])->middleware('module.perm:billings,clients');
    Route::post('/invoices/send-both', [BillingController::class, 'sendInvoiceBoth'])->middleware('module.perm:billings,clients');
    Route::patch('/billings/{billing}/mark-paid', [BillingController::class, 'markPaid'])->middleware('module.perm:billings,clients');
    Route::apiResource('billings', BillingController::class)->middleware('module.perm:billings,clients,projects,dashboard,notifications');
    Route::post('/clients/{client}/lock', [ClientController::class, 'lock'])->middleware('module.perm:clients');
    Route::post('/clients/{client}/verify-pin', [ClientController::class, 'verifyPin'])->middleware('module.perm:clients,projects,billings');
    Route::post('/clients/{client}/unlock', [ClientController::class, 'unlock'])->middleware('module.perm:clients');
    Route::get('/clients/{client}/permissions', [ClientController::class, 'permissions'])->middleware('module.perm:clients');
    Route::post('/clients/{client}/permissions', [ClientController::class, 'updatePermissions'])->middleware('module.perm:clients');
    Route::apiResource('clients', ClientController::class)->middleware('module.perm:clients,projects,billings,notifications,dashboard');
    Route::apiResource('services', ServiceController::class)->middleware('module.perm:services,projects,clients,notifications');
    Route::apiResource('projects', ProjectController::class)->middleware('module.perm:projects,clients,billings,notifications');
    Route::get('/projects/{project}/services', [ProjectServiceController::class, 'index'])->middleware('module.perm:projects,clients');
    Route::post('/projects/{project}/services', [ProjectServiceController::class, 'store'])->middleware('module.perm:projects,clients');
    Route::get('/project-services/{projectService}', [ProjectServiceController::class, 'show'])->middleware('module.perm:projects,clients');
    Route::patch('/project-services/{projectService}', [ProjectServiceController::class, 'update'])->middleware('module.perm:projects,clients');
    Route::delete('/project-services/{projectService}', [ProjectServiceController::class, 'destroy'])->middleware('module.perm:projects,clients');
    Route::post('/project-services/{projectService}/payments', [ProjectServiceController::class, 'recordPayment'])->middleware('module.perm:projects,clients,billings');
    Route::post('/project-services/{projectService}/renew', [ProjectServiceController::class, 'renew'])->middleware('module.perm:projects,clients,billings');
    Route::apiResource('staff', StaffController::class)->middleware('module.perm:staff,projects,clients');

    // Notifications & Reminders
    Route::middleware('module.perm:notifications')->group(function () {
        Route::get('/reminders/dashboard', [ReminderController::class, 'dashboard']);
        Route::post('/reminders/sync', [ReminderController::class, 'sync']);
        Route::patch('/reminders/{reminder}/complete', [ReminderController::class, 'complete']);
        Route::patch('/reminders/{reminder}/acknowledge', [ReminderController::class, 'acknowledge']);
        Route::patch('/reminders/{reminder}/snooze', [ReminderController::class, 'snooze']);
        Route::patch('/reminders/{reminder}/reschedule', [ReminderController::class, 'reschedule']);
        Route::patch('/reminders/{reminder}/cancel', [ReminderController::class, 'cancel']);
        Route::apiResource('reminders', ReminderController::class);
        Route::delete('/notifications', [NotificationController::class, 'clearAll']);
        Route::delete('/notifications/{notification}', [NotificationController::class, 'destroy']);
        Route::get('/reminder-settings', [NotificationController::class, 'settings']);
        Route::put('/reminder-settings', [NotificationController::class, 'updateSettings']);
    });

    // Header notification bell read/list endpoints available to any authenticated user
    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::patch('/notifications/mark-all-read', [NotificationController::class, 'markAllRead']);
    Route::patch('/notifications/{notification}/read', [NotificationController::class, 'markRead']);

    // Lead Generation
    Route::post('/leads/{lead}/convert-to-client', [LeadController::class, 'convertToClient'])->middleware('module.perm:leads');
    Route::apiResource('leads', LeadController::class)->middleware('module.perm:leads');

    // Activity Log (read-only audit trail — delete/clear disabled)
    Route::get('/activity-logs', [ActivityLogController::class, 'index'])->middleware('module.perm:activity-log');
    Route::post('/activity-logs', [ActivityLogController::class, 'store']);
});
