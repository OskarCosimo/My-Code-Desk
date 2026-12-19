<?php
// app/Core/Database.php

declare(strict_types=1);

namespace App\Core;

use PDO;
use RuntimeException;

final class Database
{
    private static ?PDO $instance = null;

    public static function driver(): string
    {
        $driver = strtolower(trim((string) Config::get('db.driver', 'mysql')));
        return $driver === 'sqlite' ? 'sqlite' : 'mysql';
    }

    public static function isSqlite(): bool
    {
        return self::driver() === 'sqlite';
    }

    public static function connection(): PDO
    {
        if (self::$instance instanceof PDO) {
            return self::$instance;
        }

        if (self::isSqlite()) {
            $path = trim((string) Config::get('db.path', 'storage/database.sqlite'));
            if ($path === '') {
                throw new RuntimeException('SQLite database path is missing.');
            }
            $resolved = self::resolveSqlitePath($path);
            self::$instance = self::connectSqlite($resolved);
            return self::$instance;
        }

        $host = (string) Config::get('db.host', '127.0.0.1');
        $port = (int) Config::get('db.port', 3306);
        $name = (string) Config::get('db.name', '');
        $user = (string) Config::get('db.user', '');
        $pass = (string) Config::get('db.pass', '');
        $charset = (string) Config::get('db.charset', 'utf8mb4');

        if ($name === '' || $user === '') {
            throw new RuntimeException('Database configuration is missing.');
        }

        self::$instance = self::connectWith($host, $port, $name, $user, $pass, $charset);
        return self::$instance;
    }

    public static function connectWith(
        string $host,
        int $port,
        string $name,
        string $user,
        string $pass,
        string $charset = 'utf8mb4'
    ): PDO {
        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=%s',
            $host,
            $port,
            $name,
            $charset
        );

        return new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES {$charset} COLLATE {$charset}_unicode_ci",
        ]);
    }

    public static function connectSqlite(string $absolutePath): PDO
    {
        $dir = dirname($absolutePath);
        if (!is_dir($dir) && !@mkdir($dir, 0755, true)) {
            throw new RuntimeException("Unable to create SQLite directory: {$dir}");
        }

        $pdo = new PDO('sqlite:' . $absolutePath, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);

        $pdo->exec('PRAGMA foreign_keys = ON;');
        $pdo->exec('PRAGMA journal_mode = WAL;');
        $pdo->exec('PRAGMA busy_timeout = 5000;');

        return $pdo;
    }

    public static function resolveSqlitePath(string $path): string
    {
        $normalized = str_replace(['/', '\\'], DIRECTORY_SEPARATOR, trim($path));
        if (
            str_starts_with($normalized, DIRECTORY_SEPARATOR)
            || preg_match('/^[a-zA-Z]:\\\\/', $normalized) === 1
        ) {
            return $normalized;
        }

        return Config::rootPath($normalized);
    }

    public static function reset(): void
    {
        self::$instance = null;
    }
}