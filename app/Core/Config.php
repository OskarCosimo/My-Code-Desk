<?php
// app/Core/Config.php

declare(strict_types=1);

namespace App\Core;

final class Config
{
    public const APP_NAME = 'My Code Desk';
    public const APP_VERSION = '0.1.15';

    /** @var array<string, mixed> */
    private static array $data = [];
    private static bool $loaded = false;

    public static function rootPath(string $subPath = ''): string
    {
        $root = dirname(__DIR__, 2);
        if ($subPath === '') {
            return $root;
        }

        return $root . DIRECTORY_SEPARATOR . ltrim(str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $subPath), DIRECTORY_SEPARATOR);
    }

    public static function configFilePath(): string
    {
        return self::rootPath('config/config.php');
    }

    public static function uploadsPath(string $subPath = ''): string
    {
        $base = self::rootPath('uploads');
        if ($subPath === '') {
            return $base;
        }

        return $base . DIRECTORY_SEPARATOR . ltrim(str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $subPath), DIRECTORY_SEPARATOR);
    }

    public static function isInstalled(): bool
    {
        return is_file(self::configFilePath()) && is_file(self::rootPath('config/.installed'));
    }

    public static function load(): void
    {
        if (self::$loaded) {
            return;
        }

        $file = self::configFilePath();
        if (is_file($file)) {
            $loaded = require $file;
            if (is_array($loaded)) {
                self::$data = $loaded;
            }
        }

        self::$loaded = true;
    }

    public static function get(string $key, mixed $default = null): mixed
    {
        self::load();

        $segments = explode('.', $key);
        $value = self::$data;

        foreach ($segments as $segment) {
            if (!is_array($value) || !array_key_exists($segment, $value)) {
                return $default;
            }
            $value = $value[$segment];
        }

        return $value;
    }

    public static function basePath(): string
    {
        $configured = self::get('app.base_path');
        if (is_string($configured) && $configured !== '') {
            return rtrim('/' . ltrim($configured, '/'), '/');
        }

        $scriptName = (string) ($_SERVER['SCRIPT_NAME'] ?? '');
        $dir = str_replace('\\', '/', dirname($scriptName));

        if ($dir === '/' || $dir === '.' || $dir === '') {
            return '';
        }

        return rtrim($dir, '/');
    }

    public static function isHttps(): bool
    {
        if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
            return true;
        }

        $forwardedProto = strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
        if ($forwardedProto === 'https') {
            return true;
        }

        return (int) ($_SERVER['SERVER_PORT'] ?? 0) === 443;
    }

    public static function baseUrl(): string
    {
        $scheme = self::isHttps() ? 'https' : 'http';
        $host = (string) ($_SERVER['HTTP_X_FORWARDED_HOST'] ?? $_SERVER['HTTP_HOST'] ?? 'localhost');
        // Take the first host if behind a multi-hop proxy header.
        if (str_contains($host, ',')) {
            $host = trim(explode(',', $host)[0]);
        }

        return $scheme . '://' . $host . self::basePath();
    }

    public static function url(string $path = '/'): string
    {
        $normalized = '/' . ltrim($path, '/');
        if ($normalized === '/') {
            return self::basePath() === '' ? '/' : self::basePath() . '/';
        }

        return self::basePath() . $normalized;
    }
}
