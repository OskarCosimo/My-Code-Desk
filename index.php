<?php
// index.php

declare(strict_types=1);

spl_autoload_register(static function (string $class): void {
    $prefix = 'App\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }

    $relative = substr($class, strlen($prefix));
    $file = __DIR__ . '/app/' . str_replace('\\', '/', $relative) . '.php';
    if (is_file($file)) {
        require_once $file;
    }
});

use App\Controllers\AdminController;
use App\Controllers\AuthController;
use App\Controllers\ChatController;
use App\Core\Config;
use App\Core\Response;
use App\Core\Router;
use App\Core\Security;

if (!Config::isInstalled()) {
    Response::redirect('/install.php');
}

Security::startSession();

$router = new Router();

// Authentication routes
$router->get('/login', [AuthController::class, 'showLogin']);
$router->post('/login', [AuthController::class, 'login'], ['csrf' => true]);
$router->post('/logout', [AuthController::class, 'logout'], ['auth' => true, 'csrf' => true]);

// Chat workspace & API routes
$router->get('/', [ChatController::class, 'index'], ['auth' => true]);
$router->get('/api/chat/bootstrap', [ChatController::class, 'bootstrap'], ['auth' => true]);
$router->get('/api/conversations', [ChatController::class, 'listConversations'], ['auth' => true]);
$router->post('/api/conversations', [ChatController::class, 'createConversation'], ['auth' => true, 'csrf' => true]);
$router->get('/api/conversations/{id}', [ChatController::class, 'getConversation'], ['auth' => true]);
$router->post('/api/conversations/{id}/update', [ChatController::class, 'updateConversation'], ['auth' => true, 'csrf' => true]);
$router->put('/api/conversations/{id}', [ChatController::class, 'updateConversation'], ['auth' => true, 'csrf' => true]);
$router->post('/api/conversations/{id}/delete', [ChatController::class, 'deleteConversation'], ['auth' => true, 'csrf' => true]);
$router->delete('/api/conversations/{id}', [ChatController::class, 'deleteConversation'], ['auth' => true, 'csrf' => true]);
$router->post('/api/conversations/{id}/attachments', [ChatController::class, 'uploadAttachment'], ['auth' => true, 'csrf' => true]);
$router->post('/api/conversations/{id}/messages/{messageId}/delete', [ChatController::class, 'deleteMessage'], ['auth' => true, 'csrf' => true]);
$router->delete('/api/conversations/{id}/messages/{messageId}', [ChatController::class, 'deleteMessage'], ['auth' => true, 'csrf' => true]);
$router->post('/api/conversations/{id}/stream', [ChatController::class, 'streamMessage'], ['auth' => true, 'csrf' => true]);
$router->get('/api/attachments/{id}', [ChatController::class, 'downloadAttachment'], ['auth' => true]);
$router->post('/api/attachments/{id}/delete', [ChatController::class, 'deleteAttachment'], ['auth' => true, 'csrf' => true]);
$router->delete('/api/attachments/{id}', [ChatController::class, 'deleteAttachment'], ['auth' => true, 'csrf' => true]);

// Admin panel & API routes
$router->get('/admin', [AdminController::class, 'index'], ['auth' => true, 'admin' => true]);
$router->get('/api/admin/bootstrap', [AdminController::class, 'bootstrap'], ['auth' => true, 'admin' => true]);
$router->post('/api/admin/providers', [AdminController::class, 'createProvider'], ['auth' => true, 'admin' => true, 'csrf' => true]);
$router->post('/api/admin/providers/{id}/update', [AdminController::class, 'updateProvider'], ['auth' => true, 'admin' => true, 'csrf' => true]);
$router->put('/api/admin/providers/{id}', [AdminController::class, 'updateProvider'], ['auth' => true, 'admin' => true, 'csrf' => true]);
$router->post('/api/admin/providers/{id}/delete', [AdminController::class, 'deleteProvider'], ['auth' => true, 'admin' => true, 'csrf' => true]);
$router->delete('/api/admin/providers/{id}', [AdminController::class, 'deleteProvider'], ['auth' => true, 'admin' => true, 'csrf' => true]);
$router->post('/api/admin/providers/test', [AdminController::class, 'testProvider'], ['auth' => true, 'admin' => true, 'csrf' => true]);
$router->post('/api/admin/settings', [AdminController::class, 'saveSettings'], ['auth' => true, 'admin' => true, 'csrf' => true]);
$router->put('/api/admin/settings', [AdminController::class, 'saveSettings'], ['auth' => true, 'admin' => true, 'csrf' => true]);
$router->get('/api/admin/update/check', [AdminController::class, 'checkUpdate'], ['auth' => true, 'admin' => true]);
$router->post('/api/admin/update/apply', [AdminController::class, 'applyUpdate'], ['auth' => true, 'admin' => true, 'csrf' => true]);

$router->dispatch();