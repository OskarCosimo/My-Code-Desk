<?php
// app/Controllers/AdminController.php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Config;
use App\Core\Database;
use App\Core\Response;
use App\Core\Security;
use App\Core\View;
use App\Models\Provider;
use App\Models\Setting;
use App\Services\AiClientService;
use App\Services\UpdaterService;

final class AdminController
{
    public function index(): void
    {
        View::render('admin/index', [
            'pageTitle' => 'Admin Panel - My Code Desk',
            'currentUser' => Security::currentUser(),
            'activePage' => 'admin',
        ], 'layouts/main');
    }

    public function bootstrap(): void
    {
        Response::json([
            'ok' => true,
            'providers' => Provider::allPublic(false),
            'settings' => Setting::publicSettings(),
            'environment' => [
                'php_version' => PHP_VERSION,
                'app_version' => Setting::get('app_version', Config::APP_VERSION),
                'db_driver' => Database::driver(),
                'curl_enabled' => function_exists('curl_init'),
                'zip_enabled' => class_exists(\ZipArchive::class),
                'openssl_enabled' => function_exists('openssl_encrypt'),
                'uploads_writable' => is_writable(Config::uploadsPath()),
                'base_url' => Config::baseUrl(),
            ],
        ]);
    }

    public function createProvider(): void
    {
        $body = $this->normalizeProviderInput(Response::readJsonBody());
        $error = $this->validateProviderPayload($body);
        if ($error !== null) {
            Response::error($error, 400);
        }

        $id = Provider::create($body);
        $provider = Provider::find($id);

        Response::json([
            'ok' => true,
            'provider' => $provider ? Provider::toPublicArray($provider) : null,
        ], 201);
    }

    /** @param array<string, string> $params */
    public function updateProvider(array $params): void
    {
        $id = (int) ($params['id'] ?? 0);
        $existing = Provider::find($id);
        if ($existing === null) {
            Response::error('Provider profile not found.', 404);
        }

        $body = $this->normalizeProviderInput(Response::readJsonBody());
        $merged = array_merge($existing, $body);
        $error = $this->validateProviderPayload($merged);
        if ($error !== null) {
            Response::error($error, 400);
        }

        Provider::update($id, $body);
        $updated = Provider::find($id);

        Response::json([
            'ok' => true,
            'provider' => $updated ? Provider::toPublicArray($updated) : null,
        ]);
    }

    /** @param array<string, string> $params */
    public function deleteProvider(array $params): void
    {
        $id = (int) ($params['id'] ?? 0);
        if (Provider::find($id) === null) {
            Response::error('Provider profile not found.', 404);
        }

        Provider::delete($id);
        Response::json(['ok' => true]);
    }

    public function testProvider(): void
    {
        $body = $this->normalizeProviderInput(Response::readJsonBody());
        $provider = [];

        if (!empty($body['id'])) {
            $existing = Provider::find((int) $body['id']);
            if ($existing !== null) {
                $provider = $existing;
            }
        }

        foreach (['protocol', 'server_flavor', 'base_url', 'model_name', 'extra_headers_json'] as $field) {
            if (array_key_exists($field, $body)) {
                $provider[$field] = $body[$field];
            }
        }

        if (isset($body['api_key']) && trim((string) $body['api_key']) !== '') {
            $provider['api_key_encrypted'] = Security::encrypt(trim((string) $body['api_key']));
        }

        $result = AiClientService::testConnection($provider);
        Response::json($result, !empty($result['ok']) ? 200 : 400);
    }

    public function saveSettings(): void
    {
        $body = Response::readJsonBody();
        $pairs = [];

        if (isset($body['app_name'])) {
            $pairs['app_name'] = mb_substr(trim((string) $body['app_name']), 0, 80) ?: 'My Code Desk';
        }
        if (array_key_exists('machine_total_ram_gb', $body)) {
            $raw = trim((string) ($body['machine_total_ram_gb'] ?? ''));
            $pairs['machine_total_ram_gb'] = $raw === '' ? '' : (string) max(1.0, min(1024.0, (float) $raw));
        }
        if (array_key_exists('machine_os_reserved_gb', $body)) {
            $raw = trim((string) ($body['machine_os_reserved_gb'] ?? ''));
            $pairs['machine_os_reserved_gb'] = $raw === '' ? '' : (string) max(0.0, min(512.0, (float) $raw));
        }
        if (isset($body['default_system_instruction'])) {
            $pairs['default_system_instruction'] = (string) $body['default_system_instruction'];
        }
        if (isset($body['max_upload_size_mb'])) {
            $pairs['max_upload_size_mb'] = (string) max(1, min(100, (int) $body['max_upload_size_mb']));
        }
        if (isset($body['request_timeout_sec'])) {
            $pairs['request_timeout_sec'] = (string) max(30, min(1200, (int) $body['request_timeout_sec']));
        }
        if (array_key_exists('github_repo', $body)) {
            $rawRepo = trim((string) $body['github_repo']);
            $pairs['github_repo'] = $rawRepo === '' ? '' : UpdaterService::normalizeRepo($rawRepo);
        }
        if (!empty($body['clear_github_token'])) {
            $pairs['github_token_encrypted'] = '';
        } elseif (isset($body['github_token']) && trim((string) $body['github_token']) !== '') {
            $pairs['github_token_encrypted'] = Security::encrypt(trim((string) $body['github_token']));
        }

        Setting::setMany($pairs);

        Response::json([
            'ok' => true,
            'settings' => Setting::publicSettings(),
        ]);
    }

    public function checkUpdate(): void
    {
        $result = UpdaterService::checkLatestRelease();
        Response::json($result, !empty($result['ok']) ? 200 : 400);
    }

    public function applyUpdate(): void
    {
        $result = UpdaterService::applyUpdate();
        Response::json($result, !empty($result['ok']) ? 200 : 400);
    }

    /**
     * Decodes base64-encoded URLs (used to bypass strict WAF RFI rules on LAN IPs)
     * and strips accidental endpoint suffixes such as /chat/completions or /api/chat.
     *
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    private function normalizeProviderInput(array $data): array
    {
        if (!empty($data['base_url_b64']) && is_string($data['base_url_b64'])) {
            $decoded = base64_decode($data['base_url_b64'], true);
            if ($decoded !== false) {
                $data['base_url'] = $decoded;
            }
            unset($data['base_url_b64']);
        }

        if (isset($data['base_url']) && is_string($data['base_url'])) {
            $url = rtrim(trim($data['base_url']), '/');
            $url = (string) preg_replace('#/(?:v1/)?(?:chat/completions|completions|models)$#i', '', $url);
            $url = (string) preg_replace('#/api/(?:chat|generate|tags)$#i', '', $url);
            $data['base_url'] = rtrim($url, '/');
        }

        return $data;
    }

    /** @param array<string, mixed> $data */
    private function validateProviderPayload(array $data): ?string
    {
        $name = trim((string) ($data['name'] ?? ''));
        if ($name === '') {
            return 'Profile name is required.';
        }

        $modelName = trim((string) ($data['model_name'] ?? ''));
        if ($modelName === '') {
            return 'Model name is required.';
        }

        $baseUrl = trim((string) ($data['base_url'] ?? ''));
        if ($baseUrl === '' || !preg_match('#^https?://#i', $baseUrl)) {
            return 'Base URL must start with http:// or https://.';
        }

        foreach (['extra_headers_json', 'extra_body_json'] as $jsonField) {
            $raw = trim((string) ($data[$jsonField] ?? ''));
            if ($raw !== '') {
                json_decode($raw, true);
                if (json_last_error() !== JSON_ERROR_NONE) {
                    return "Invalid JSON in {$jsonField}.";
                }
            }
        }

        return null;
    }
}