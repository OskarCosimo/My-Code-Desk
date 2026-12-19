<?php
// app/Models/Conversation.php

declare(strict_types=1);

namespace App\Models;

use App\Core\Database;
use PDO;

final class Conversation
{
    /** @return array<int, array<string, mixed>> */
    public static function allForUser(int $userId, int $limit = 100): array
    {
        $stmt = Database::connection()->prepare(
            'SELECT c.*, p.name AS provider_name, p.model_name AS provider_model_name, p.protocol AS provider_protocol
             FROM conversations c
             LEFT JOIN providers p ON p.id = c.provider_id
             WHERE c.user_id = :user_id
             ORDER BY c.updated_at DESC, c.id DESC
             LIMIT :limit'
        );
        $stmt->bindValue(':user_id', $userId, PDO::PARAM_INT);
        $stmt->bindValue(':limit', max(1, min(500, $limit)), PDO::PARAM_INT);
        $stmt->execute();

        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        return is_array($rows) ? array_map([self::class, 'format'], $rows) : [];
    }

    /** @return array<string, mixed>|null */
    public static function findForUser(int $id, int $userId): ?array
    {
        $stmt = Database::connection()->prepare(
            'SELECT c.*, p.name AS provider_name, p.model_name AS provider_model_name, p.protocol AS provider_protocol
             FROM conversations c
             LEFT JOIN providers p ON p.id = c.provider_id
             WHERE c.id = :id AND c.user_id = :user_id
             LIMIT 1'
        );
        $stmt->execute(['id' => $id, 'user_id' => $userId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? self::format($row) : null;
    }

    /** @param array<string, mixed> $data */
    public static function create(int $userId, array $data): int
    {
        $stmt = Database::connection()->prepare(
            'INSERT INTO conversations (
                user_id, provider_id, title, system_instruction,
                reasoning_level, temperature, top_p, max_output_tokens, context_window_override
            ) VALUES (
                :user_id, :provider_id, :title, :system_instruction,
                :reasoning_level, :temperature, :top_p, :max_output_tokens, :context_window_override
            )'
        );

        $title = trim((string) ($data['title'] ?? 'New Conversation'));
        if ($title === '') {
            $title = 'New Conversation';
        }

        $stmt->execute([
            'user_id' => $userId,
            'provider_id' => !empty($data['provider_id']) ? (int) $data['provider_id'] : null,
            'title' => mb_substr($title, 0, 200),
            'system_instruction' => isset($data['system_instruction']) ? (string) $data['system_instruction'] : null,
            'reasoning_level' => trim((string) ($data['reasoning_level'] ?? 'medium')),
            'temperature' => max(0.0, min(2.0, (float) ($data['temperature'] ?? 0.2))),
            'top_p' => max(0.05, min(1.0, (float) ($data['top_p'] ?? 0.95))),
            'max_output_tokens' => !empty($data['max_output_tokens']) ? max(64, (int) $data['max_output_tokens']) : null,
            'context_window_override' => !empty($data['context_window_override']) ? max(512, (int) $data['context_window_override']) : null,
        ]);

        return (int) Database::connection()->lastInsertId();
    }

    /** @param array<string, mixed> $data */
    public static function update(int $id, int $userId, array $data): bool
    {
        $existing = self::findForUser($id, $userId);
        if ($existing === null) {
            return false;
        }

        $title = array_key_exists('title', $data)
            ? trim((string) $data['title'])
            : (string) $existing['title'];

        if ($title === '') {
            $title = 'New Conversation';
        }

        $stmt = Database::connection()->prepare(
            'UPDATE conversations SET
                provider_id = :provider_id,
                title = :title,
                system_instruction = :system_instruction,
                reasoning_level = :reasoning_level,
                temperature = :temperature,
                top_p = :top_p,
                max_output_tokens = :max_output_tokens,
                context_window_override = :context_window_override
             WHERE id = :id AND user_id = :user_id'
        );

        return $stmt->execute([
            'id' => $id,
            'user_id' => $userId,
            'provider_id' => array_key_exists('provider_id', $data)
                ? (!empty($data['provider_id']) ? (int) $data['provider_id'] : null)
                : $existing['provider_id'],
            'title' => mb_substr($title, 0, 200),
            'system_instruction' => array_key_exists('system_instruction', $data)
                ? (string) $data['system_instruction']
                : $existing['system_instruction'],
            'reasoning_level' => array_key_exists('reasoning_level', $data)
                ? trim((string) $data['reasoning_level'])
                : (string) $existing['reasoning_level'],
            'temperature' => array_key_exists('temperature', $data)
                ? max(0.0, min(2.0, (float) $data['temperature']))
                : (float) $existing['temperature'],
            'top_p' => array_key_exists('top_p', $data)
                ? max(0.05, min(1.0, (float) $data['top_p']))
                : (float) $existing['top_p'],
            'max_output_tokens' => array_key_exists('max_output_tokens', $data)
                ? (!empty($data['max_output_tokens']) ? max(64, (int) $data['max_output_tokens']) : null)
                : $existing['max_output_tokens'],
            'context_window_override' => array_key_exists('context_window_override', $data)
                ? (!empty($data['context_window_override']) ? max(512, (int) $data['context_window_override']) : null)
                : $existing['context_window_override'],
        ]);
    }

    public static function recordTokenUsage(
        int $id,
        int $userId,
        int $promptTokens,
        int $completionTokens,
        ?int $realPromptTokens = null
    ): void {
        $stmt = Database::connection()->prepare(
            'UPDATE conversations SET
                total_prompt_tokens = total_prompt_tokens + :prompt_tokens,
                total_completion_tokens = total_completion_tokens + :completion_tokens,
                last_real_prompt_tokens = COALESCE(:real_prompt_tokens, last_real_prompt_tokens),
                updated_at = CURRENT_TIMESTAMP
             WHERE id = :id AND user_id = :user_id'
        );
        $stmt->execute([
            'id' => $id,
            'user_id' => $userId,
            'prompt_tokens' => max(0, $promptTokens),
            'completion_tokens' => max(0, $completionTokens),
            'real_prompt_tokens' => $realPromptTokens,
        ]);
    }

    public static function touch(int $id, int $userId): void
    {
        $stmt = Database::connection()->prepare(
            'UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = :id AND user_id = :user_id'
        );
        $stmt->execute(['id' => $id, 'user_id' => $userId]);
    }

    public static function delete(int $id, int $userId): bool
    {
        $stmt = Database::connection()->prepare(
            'DELETE FROM conversations WHERE id = :id AND user_id = :user_id'
        );
        return $stmt->execute(['id' => $id, 'user_id' => $userId]);
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private static function format(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'user_id' => (int) $row['user_id'],
            'provider_id' => $row['provider_id'] !== null ? (int) $row['provider_id'] : null,
            'provider_name' => $row['provider_name'] ?? null,
            'provider_model_name' => $row['provider_model_name'] ?? null,
            'provider_protocol' => $row['provider_protocol'] ?? null,
            'title' => (string) $row['title'],
            'system_instruction' => (string) ($row['system_instruction'] ?? ''),
            'reasoning_level' => (string) $row['reasoning_level'],
            'temperature' => (float) $row['temperature'],
            'top_p' => (float) $row['top_p'],
            'max_output_tokens' => $row['max_output_tokens'] !== null ? (int) $row['max_output_tokens'] : null,
            'context_window_override' => $row['context_window_override'] !== null ? (int) $row['context_window_override'] : null,
            'total_prompt_tokens' => (int) $row['total_prompt_tokens'],
            'total_completion_tokens' => (int) $row['total_completion_tokens'],
            'last_real_prompt_tokens' => $row['last_real_prompt_tokens'] !== null ? (int) $row['last_real_prompt_tokens'] : null,
            'created_at' => (string) $row['created_at'],
            'updated_at' => (string) $row['updated_at'],
        ];
    }
}