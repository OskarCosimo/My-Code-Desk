<?php
// app/Core/Security.php

declare(strict_types=1);

namespace App\Core;

use RuntimeException;

final class Security
{
    private const CIPHER = 'aes-256-gcm';

    /** @var string[] */
    public const ALLOWED_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif'];

    /** @var string[] */
    public const ALLOWED_CODE_EXTENSIONS = [
        'php', 'phtml', 'java', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx',
        'css', 'scss', 'sass', 'less', 'html', 'htm', 'xml', 'svg',
        'sql', 'json', 'yaml', 'yml', 'toml', 'ini', 'env', 'conf',
        'sh', 'bash', 'zsh', 'bat', 'ps1', 'py', 'rb', 'go', 'rs',
        'c', 'h', 'cpp', 'hpp', 'cs', 'kt', 'swift', 'dart', 'vue',
        'svelte', 'htaccess', 'dockerfile', 'makefile', 'gradle',
    ];

    /** @var string[] */
    public const ALLOWED_TEXT_EXTENSIONS = ['txt', 'md', 'markdown', 'csv', 'log', 'diff', 'patch'];

    public static function startSession(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }

        $cookieParams = [
            'lifetime' => 0,
            'path' => Config::basePath() === '' ? '/' : Config::basePath() . '/',
            'domain' => '',
            'secure' => Config::isHttps(),
            'httponly' => true,
            'samesite' => 'Lax',
        ];

        session_name('MCD_SESSION');
        session_set_cookie_params($cookieParams);
        session_start();
    }

    public static function loginUser(int $userId, string $username, string $role): void
    {
        self::startSession();
        session_regenerate_id(true);
        $_SESSION['user'] = [
            'id' => $userId,
            'username' => $username,
            'role' => $role,
            'logged_at' => time(),
        ];
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }

    public static function logoutUser(): void
    {
        self::startSession();
        $_SESSION = [];

        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(
                session_name(),
                '',
                time() - 42000,
                $params['path'],
                $params['domain'],
                $params['secure'],
                $params['httponly']
            );
        }

        session_destroy();
    }

    /** @return array{id: int, username: string, role: string}|null */
    public static function currentUser(): ?array
    {
        self::startSession();
        $user = $_SESSION['user'] ?? null;
        if (!is_array($user) || empty($user['id'])) {
            return null;
        }

        return [
            'id' => (int) $user['id'],
            'username' => (string) ($user['username'] ?? ''),
            'role' => (string) ($user['role'] ?? 'user'),
        ];
    }

    public static function currentUserId(): ?int
    {
        $user = self::currentUser();
        return $user ? $user['id'] : null;
    }

    public static function isLoggedIn(): bool
    {
        return self::currentUser() !== null;
    }

    public static function isAdmin(): bool
    {
        $user = self::currentUser();
        return $user !== null && $user['role'] === 'admin';
    }

    public static function csrfToken(): string
    {
        self::startSession();
        if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }

        return $_SESSION['csrf_token'];
    }

    public static function verifyCsrf(?string $providedToken = null): bool
    {
        self::startSession();
        $sessionToken = $_SESSION['csrf_token'] ?? '';
        if (!is_string($sessionToken) || $sessionToken === '') {
            return false;
        }

        $token = $providedToken
            ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null)
            ?? ($_POST['_csrf'] ?? null);

        if (!is_string($token) || $token === '') {
            return false;
        }

        return hash_equals($sessionToken, $token);
    }

    public static function hashPassword(string $password): string
    {
        return password_hash($password, PASSWORD_DEFAULT);
    }

    public static function verifyPassword(string $password, string $hash): bool
    {
        return password_verify($password, $hash);
    }

    public static function encrypt(string $plaintext): string
    {
        if ($plaintext === '') {
            return '';
        }

        if (!function_exists('openssl_encrypt')) {
            throw new RuntimeException('OpenSSL extension is required for encrypting secrets.');
        }

        $key = self::encryptionKey();
        $ivLength = openssl_cipher_iv_length(self::CIPHER);
        $iv = random_bytes($ivLength);
        $tag = '';

        $ciphertext = openssl_encrypt($plaintext, self::CIPHER, $key, OPENSSL_RAW_DATA, $iv, $tag);
        if ($ciphertext === false) {
            throw new RuntimeException('Failed to encrypt sensitive value.');
        }

        return 'v1:' . base64_encode($iv . $tag . $ciphertext);
    }

    public static function decrypt(?string $encoded): string
    {
        if ($encoded === null || $encoded === '') {
            return '';
        }

        if (!str_starts_with($encoded, 'v1:')) {
            return '';
        }

        if (!function_exists('openssl_decrypt')) {
            return '';
        }

        $raw = base64_decode(substr($encoded, 3), true);
        if ($raw === false) {
            return '';
        }

        $ivLength = openssl_cipher_iv_length(self::CIPHER);
        $tagLength = 16;
        if (strlen($raw) <= ($ivLength + $tagLength)) {
            return '';
        }

        $iv = substr($raw, 0, $ivLength);
        $tag = substr($raw, $ivLength, $tagLength);
        $ciphertext = substr($raw, $ivLength + $tagLength);

        $plaintext = openssl_decrypt($ciphertext, self::CIPHER, self::encryptionKey(), OPENSSL_RAW_DATA, $iv, $tag);
        return $plaintext === false ? '' : $plaintext;
    }

    public static function maskSecret(string $secret): string
    {
        $len = strlen($secret);
        if ($len === 0) {
            return '';
        }
        if ($len <= 8) {
            return str_repeat('*', $len);
        }

        return substr($secret, 0, 4) . str_repeat('*', min(12, $len - 8)) . substr($secret, -4);
    }

    public static function e(mixed $value): string
    {
        return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    public static function sanitizeFilename(string $filename): string
    {
        $base = basename(str_replace('\\', '/', $filename));
        $clean = preg_replace('/[^a-zA-Z0-9._-]/', '_', $base) ?? 'file';
        $clean = ltrim($clean, '.');
        return $clean === '' ? 'file' : substr($clean, 0, 180);
    }

    public static function classifyExtension(string $extension): ?string
    {
        $ext = strtolower(ltrim($extension, '.'));
        if (in_array($ext, self::ALLOWED_IMAGE_EXTENSIONS, true)) {
            return 'image';
        }
        if (in_array($ext, self::ALLOWED_CODE_EXTENSIONS, true)) {
            return 'code';
        }
        if (in_array($ext, self::ALLOWED_TEXT_EXTENSIONS, true)) {
            return 'text';
        }

        return null;
    }

    private static function encryptionKey(): string
    {
        $secret = (string) Config::get('app.secret', '');
        if ($secret === '') {
            throw new RuntimeException('Application secret key is not configured.');
        }

        return hash('sha256', $secret, true);
    }
}