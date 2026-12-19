<?php
// app/Models/Setting.php

declare(strict_types=1);

namespace App\Models;

use App\Core\Database;
use PDO;

final class Setting
{
    /** @var array<string, string>|null */
    private static ?array $cache = null;

    /** @return array<string, string> */
    public static function all(bool $forceRefresh = false): array
    {
        if (self::$cache !== null && !$forceRefresh) {
            return self::$cache;
        }

        $stmt = Database::connection()->query('SELECT setting_key, setting_value FROM settings');
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $map = [];
        foreach ($rows as $row) {
            $map[(string) $row['setting_key']] = (string) ($row['setting_value'] ?? '');
        }

        self::$cache = $map;
        return $map;
    }

    public static function get(string $key, string $default = ''): string
    {
        $all = self::all();
        return array_key_exists($key, $all) ? $all[$key] : $default;
    }

    public static function getInt(string $key, int $default = 0): int
    {
        $val = self::get($key, '');
        return $val === '' ? $default : (int) $val;
    }

    public static function getFloat(string $key, float $default = 0.0): float
    {
        $val = self::get($key, '');
        return $val === '' ? $default : (float) $val;
    }

    public static function getNullableFloat(string $key): ?float
    {
        $val = trim(self::get($key, ''));
        return $val === '' ? null : (float) $val;
    }

    public static function set(string $key, string $value): void
    {
        $stmt = Database::connection()->prepare(self::upsertSql());
        $stmt->execute([
            'key' => $key,
            'value' => $value,
        ]);

        if (self::$cache !== null) {
            self::$cache[$key] = $value;
        }
    }

    /** @param array<string, string> $pairs */
    public static function setMany(array $pairs): void
    {
        if ($pairs === []) {
            return;
        }

        $pdo = Database::connection();
        $stmt = $pdo->prepare(self::upsertSql());

        foreach ($pairs as $key => $value) {
            $stmt->execute([
                'key' => (string) $key,
                'value' => (string) $value,
            ]);
            if (self::$cache !== null) {
                self::$cache[(string) $key] = (string) $value;
            }
        }
    }

    /** @return array<string, mixed> */
    public static function publicSettings(): array
    {
        $all = self::all();
        $rawTotal = trim((string) ($all['machine_total_ram_gb'] ?? ''));
        $rawReserved = trim((string) ($all['machine_os_reserved_gb'] ?? ''));

        $totalRam = $rawTotal !== '' && (float) $rawTotal > 0 ? (float) $rawTotal : null;
        $osReserved = $rawReserved !== '' ? max(0.0, (float) $rawReserved) : null;
        $usableVram = $totalRam !== null ? max(0.5, $totalRam - ($osReserved ?? 0.0)) : null;

        return [
            'app_name' => $all['app_name'] ?? 'My Code Desk',
            'app_version' => $all['app_version'] ?? '1.0.0',
            'schema_version' => $all['schema_version'] ?? '1',
            'github_repo' => $all['github_repo'] ?? '',
            'has_github_token' => !empty($all['github_token_encrypted']),
            'machine_total_ram_gb' => $totalRam,
            'machine_os_reserved_gb' => $osReserved,
            'usable_vram_gb' => $usableVram,
            'default_system_instruction' => $all['default_system_instruction'] ?? '',
            'max_upload_size_mb' => (int) ($all['max_upload_size_mb'] ?? 10),
            'request_timeout_sec' => (int) ($all['request_timeout_sec'] ?? 300),
        ];
    }

    private static function upsertSql(): string
    {
        if (Database::isSqlite()) {
            return 'INSERT INTO settings (setting_key, setting_value)
                    VALUES (:key, :value)
                    ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value';
        }

        return 'INSERT INTO settings (setting_key, setting_value)
                VALUES (:key, :value)
                ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)';
    }
}