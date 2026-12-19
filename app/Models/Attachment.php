<?php
// app/Models/Attachment.php

declare(strict_types=1);

namespace App\Models;

use App\Core\Config;
use App\Core\Database;
use PDO;

final class Attachment
{
    /** @return array<int, array<string, mixed>> */
    public static function forConversation(int $conversationId): array
    {
        $stmt = Database::connection()->prepare(
            'SELECT * FROM attachments
             WHERE conversation_id = :conversation_id
             ORDER BY id ASC'
        );
        $stmt->execute(['conversation_id' => $conversationId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        return is_array($rows) ? array_map([self::class, 'format'], $rows) : [];
    }

    /** @return array<int, array<string, mixed>> */
    public static function draftsForConversation(int $conversationId, int $userId): array
    {
        $stmt = Database::connection()->prepare(
            'SELECT * FROM attachments
             WHERE conversation_id = :conversation_id
               AND user_id = :user_id
               AND message_id IS NULL
             ORDER BY id ASC'
        );
        $stmt->execute([
            'conversation_id' => $conversationId,
            'user_id' => $userId,
        ]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        return is_array($rows) ? array_map([self::class, 'format'], $rows) : [];
    }

    /** @return array<string, mixed>|null */
    public static function findForUser(int $id, int $userId): ?array
    {
        $stmt = Database::connection()->prepare(
            'SELECT * FROM attachments WHERE id = :id AND user_id = :user_id LIMIT 1'
        );
        $stmt->execute(['id' => $id, 'user_id' => $userId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        return is_array($row) ? self::format($row) : null;
    }

    /** @param array<string, mixed> $data */
    public static function create(array $data): int
    {
        $stmt = Database::connection()->prepare(
            'INSERT INTO attachments (
                conversation_id, message_id, user_id, original_name, stored_name,
                mime_type, extension, file_kind, file_size, estimated_tokens,
                storage_path, sha256_hash
            ) VALUES (
                :conversation_id, :message_id, :user_id, :original_name, :stored_name,
                :mime_type, :extension, :file_kind, :file_size, :estimated_tokens,
                :storage_path, :sha256_hash
            )'
        );

        $stmt->execute([
            'conversation_id' => (int) $data['conversation_id'],
            'message_id' => !empty($data['message_id']) ? (int) $data['message_id'] : null,
            'user_id' => (int) $data['user_id'],
            'original_name' => (string) $data['original_name'],
            'stored_name' => (string) $data['stored_name'],
            'mime_type' => (string) $data['mime_type'],
            'extension' => strtolower((string) $data['extension']),
            'file_kind' => (string) $data['file_kind'],
            'file_size' => max(0, (int) $data['file_size']),
            'estimated_tokens' => max(0, (int) ($data['estimated_tokens'] ?? 0)),
            'storage_path' => (string) $data['storage_path'],
            'sha256_hash' => !empty($data['sha256_hash']) ? (string) $data['sha256_hash'] : null,
        ]);

        return (int) Database::connection()->lastInsertId();
    }

    /** @param int[] $ids */
    public static function attachToMessage(array $ids, int $messageId, int $conversationId, int $userId): void
    {
        $cleanIds = array_values(array_unique(array_filter(array_map('intval', $ids), static fn (int $v): bool => $v > 0)));
        if ($cleanIds === []) {
            return;
        }

        $placeholders = implode(',', array_fill(0, count($cleanIds), '?'));
        $sql = "UPDATE attachments
                SET message_id = ?
                WHERE conversation_id = ?
                  AND user_id = ?
                  AND message_id IS NULL
                  AND id IN ({$placeholders})";

        $params = array_merge([$messageId, $conversationId, $userId], $cleanIds);
        $stmt = Database::connection()->prepare($sql);
        $stmt->execute($params);
    }

    public static function deleteForUser(int $id, int $userId): bool
    {
        $attachment = self::findForUser($id, $userId);
        if ($attachment === null) {
            return false;
        }

        $absPath = self::absolutePath($attachment);
        $stmt = Database::connection()->prepare('DELETE FROM attachments WHERE id = :id AND user_id = :user_id');
        $deleted = $stmt->execute(['id' => $id, 'user_id' => $userId]);

        if ($deleted && $absPath !== '' && is_file($absPath)) {
            @unlink($absPath);
        }

        return $deleted;
    }

    public static function deleteDiskFilesForConversation(int $conversationId): void
    {
        $attachments = self::forConversation($conversationId);
        foreach ($attachments as $attachment) {
            $absPath = self::absolutePath($attachment);
            if ($absPath !== '' && is_file($absPath)) {
                @unlink($absPath);
            }
        }
    }

    /** @param array<string, mixed> $attachment */
    public static function absolutePath(array $attachment): string
    {
        $relative = (string) ($attachment['storage_path'] ?? '');
        if ($relative === '' || str_contains($relative, '..')) {
            return '';
        }

        return Config::uploadsPath($relative);
    }

    /** @param array<string, mixed> $attachment */
    public static function readTextContent(array $attachment): string
    {
        $path = self::absolutePath($attachment);
        if ($path === '' || !is_file($path)) {
            return '';
        }

        $content = @file_get_contents($path);
        return $content === false ? '' : $content;
    }

    /** @param array<string, mixed> $attachment */
    public static function readBase64(array $attachment): string
    {
        $path = self::absolutePath($attachment);
        if ($path === '' || !is_file($path)) {
            return '';
        }

        $raw = @file_get_contents($path);
        return $raw === false ? '' : base64_encode($raw);
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private static function format(array $row): array
    {
        $id = (int) $row['id'];
        return [
            'id' => $id,
            'conversation_id' => (int) $row['conversation_id'],
            'message_id' => $row['message_id'] !== null ? (int) $row['message_id'] : null,
            'user_id' => (int) $row['user_id'],
            'original_name' => (string) $row['original_name'],
            'stored_name' => (string) $row['stored_name'],
            'mime_type' => (string) $row['mime_type'],
            'extension' => (string) $row['extension'],
            'file_kind' => (string) $row['file_kind'],
            'file_size' => (int) $row['file_size'],
            'estimated_tokens' => (int) $row['estimated_tokens'],
            'storage_path' => (string) $row['storage_path'],
            'sha256_hash' => (string) ($row['sha256_hash'] ?? ''),
            'download_url' => Config::url('/api/attachments/' . $id),
            'created_at' => (string) $row['created_at'],
        ];
    }
}