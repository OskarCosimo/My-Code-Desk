<?php
// app/Models/Message.php

declare(strict_types=1);

namespace App\Models;

use App\Core\Database;
use PDO;

final class Message
{
    /** @return array<int, array<string, mixed>> */
    public static function forConversation(int $conversationId): array
    {
        $stmt = Database::connection()->prepare(
            'SELECT * FROM messages
             WHERE conversation_id = :conversation_id
             ORDER BY id ASC'
        );
        $stmt->execute(['conversation_id' => $conversationId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        return is_array($rows) ? array_map([self::class, 'format'], $rows) : [];
    }

    /** @return array<string, mixed>|null */
    public static function find(int $id): ?array
    {
        $stmt = Database::connection()->prepare('SELECT * FROM messages WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? self::format($row) : null;
    }

    /** @param array<string, mixed> $data */
    public static function create(array $data): int
    {
        $role = (string) ($data['role'] ?? 'user');
        if (!in_array($role, ['user', 'assistant', 'system'], true)) {
            $role = 'user';
        }

        $stmt = Database::connection()->prepare(
            'INSERT INTO messages (
                conversation_id, role, content, reasoning_content,
                provider_id, model_name_snapshot, estimated_tokens,
                real_prompt_tokens, real_completion_tokens, generation_ms
            ) VALUES (
                :conversation_id, :role, :content, :reasoning_content,
                :provider_id, :model_name_snapshot, :estimated_tokens,
                :real_prompt_tokens, :real_completion_tokens, :generation_ms
            )'
        );

        $stmt->execute([
            'conversation_id' => (int) $data['conversation_id'],
            'role' => $role,
            'content' => (string) ($data['content'] ?? ''),
            'reasoning_content' => isset($data['reasoning_content']) && $data['reasoning_content'] !== ''
                ? (string) $data['reasoning_content']
                : null,
            'provider_id' => !empty($data['provider_id']) ? (int) $data['provider_id'] : null,
            'model_name_snapshot' => !empty($data['model_name_snapshot']) ? (string) $data['model_name_snapshot'] : null,
            'estimated_tokens' => max(0, (int) ($data['estimated_tokens'] ?? 0)),
            'real_prompt_tokens' => isset($data['real_prompt_tokens']) ? max(0, (int) $data['real_prompt_tokens']) : null,
            'real_completion_tokens' => isset($data['real_completion_tokens']) ? max(0, (int) $data['real_completion_tokens']) : null,
            'generation_ms' => isset($data['generation_ms']) ? max(0, (int) $data['generation_ms']) : null,
        ]);

        return (int) Database::connection()->lastInsertId();
    }

    public static function delete(int $id, int $conversationId): bool
    {
        $stmt = Database::connection()->prepare(
            'DELETE FROM messages WHERE id = :id AND conversation_id = :conversation_id'
        );
        return $stmt->execute([
            'id' => $id,
            'conversation_id' => $conversationId,
        ]);
    }

    public static function sumEstimatedTokens(int $conversationId): int
    {
        $stmt = Database::connection()->prepare(
            'SELECT COALESCE(SUM(estimated_tokens), 0) FROM messages WHERE conversation_id = :conversation_id'
        );
        $stmt->execute(['conversation_id' => $conversationId]);
        return (int) $stmt->fetchColumn();
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private static function format(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'conversation_id' => (int) $row['conversation_id'],
            'role' => (string) $row['role'],
            'content' => (string) $row['content'],
            'reasoning_content' => (string) ($row['reasoning_content'] ?? ''),
            'provider_id' => $row['provider_id'] !== null ? (int) $row['provider_id'] : null,
            'model_name_snapshot' => $row['model_name_snapshot'] !== null ? (string) $row['model_name_snapshot'] : null,
            'estimated_tokens' => (int) $row['estimated_tokens'],
            'real_prompt_tokens' => $row['real_prompt_tokens'] !== null ? (int) $row['real_prompt_tokens'] : null,
            'real_completion_tokens' => $row['real_completion_tokens'] !== null ? (int) $row['real_completion_tokens'] : null,
            'generation_ms' => $row['generation_ms'] !== null ? (int) $row['generation_ms'] : null,
            'created_at' => (string) $row['created_at'],
        ];
    }
}