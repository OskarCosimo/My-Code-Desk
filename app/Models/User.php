<?php
// app/Models/User.php

declare(strict_types=1);

namespace App\Models;

use App\Core\Database;
use App\Core\Security;
use PDO;

final class User
{
    /** @return array<string, mixed>|null */
    public static function findByUsername(string $username): ?array
    {
        $stmt = Database::connection()->prepare(
            'SELECT id, username, email, password_hash, role, is_active, last_login_at, created_at
             FROM users
             WHERE username = :username
             LIMIT 1'
        );
        $stmt->execute(['username' => trim($username)]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    /** @return array<string, mixed>|null */
    public static function findById(int $id): ?array
    {
        $stmt = Database::connection()->prepare(
            'SELECT id, username, email, role, is_active, last_login_at, created_at
             FROM users
             WHERE id = :id
             LIMIT 1'
        );
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public static function create(
        string $username,
        ?string $email,
        string $plainPassword,
        string $role = 'admin'
    ): int {
        $stmt = Database::connection()->prepare(
            'INSERT INTO users (username, email, password_hash, role, is_active)
             VALUES (:username, :email, :password_hash, :role, 1)'
        );
        $stmt->execute([
            'username' => trim($username),
            'email' => $email !== null && trim($email) !== '' ? trim($email) : null,
            'password_hash' => Security::hashPassword($plainPassword),
            'role' => $role === 'admin' ? 'admin' : 'user',
        ]);

        return (int) Database::connection()->lastInsertId();
    }

    public static function updateLastLogin(int $id): void
    {
        $stmt = Database::connection()->prepare(
            'UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = :id'
        );
        $stmt->execute(['id' => $id]);
    }

    public static function countUsers(): int
    {
        $stmt = Database::connection()->query('SELECT COUNT(*) FROM users');
        return (int) $stmt->fetchColumn();
    }
}