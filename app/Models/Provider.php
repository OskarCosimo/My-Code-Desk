<?php
// app/Models/Provider.php

declare(strict_types=1);

namespace App\Models;

use App\Core\Database;
use App\Core\Security;
use PDO;

final class Provider
{
    /** @return array<int, array<string, mixed>> */
    public static function all(bool $onlyActive = false): array
    {
        $sql = 'SELECT * FROM providers';
        if ($onlyActive) {
            $sql .= ' WHERE is_active = 1';
        }
        $sql .= ' ORDER BY is_default DESC, is_local DESC, name ASC';

        $stmt = Database::connection()->query($sql);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        return is_array($rows) ? $rows : [];
    }

    /** @return array<int, array<string, mixed>> */
    public static function allPublic(bool $onlyActive = false): array
    {
        return array_map([self::class, 'toPublicArray'], self::all($onlyActive));
    }

    /** @return array<string, mixed>|null */
    public static function find(int $id): ?array
    {
        $stmt = Database::connection()->prepare('SELECT * FROM providers WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    /** @return array<string, mixed>|null */
    public static function findDefault(): ?array
    {
        $stmt = Database::connection()->query(
            'SELECT * FROM providers
             WHERE is_active = 1
             ORDER BY is_default DESC, id ASC
             LIMIT 1'
        );
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    /** @param array<string, mixed> $data */
    public static function create(array $data): int
    {
        $pdo = Database::connection();
        $isDefault = !empty($data['is_default']) ? 1 : 0;

        if ($isDefault === 1) {
            $pdo->exec('UPDATE providers SET is_default = 0');
        }

        $apiKeyPlain = trim((string) ($data['api_key'] ?? ''));
        $apiKeyEncrypted = $apiKeyPlain !== '' ? Security::encrypt($apiKeyPlain) : null;

        $stmt = $pdo->prepare(
            'INSERT INTO providers (
                name, protocol, server_flavor, base_url, model_name, api_key_encrypted,
                routing_mode, is_local, supports_vision, supports_reasoning, reasoning_param,
                default_reasoning_level, default_temperature, default_top_p,
                context_window, max_output_tokens, model_weights_gb, kv_mb_per_1k_ctx,
                compute_overhead_gb, keep_alive, default_system_instruction,
                extra_headers_json, extra_body_json, is_default, is_active
            ) VALUES (
                :name, :protocol, :server_flavor, :base_url, :model_name, :api_key_encrypted,
                :routing_mode, :is_local, :supports_vision, :supports_reasoning, :reasoning_param,
                :default_reasoning_level, :default_temperature, :default_top_p,
                :context_window, :max_output_tokens, :model_weights_gb, :kv_mb_per_1k_ctx,
                :compute_overhead_gb, :keep_alive, :default_system_instruction,
                :extra_headers_json, :extra_body_json, :is_default, :is_active
            )'
        );

        $stmt->execute(self::bindPayload($data, $apiKeyEncrypted, $isDefault));
        return (int) $pdo->lastInsertId();
    }

    /** @param array<string, mixed> $data */
    public static function update(int $id, array $data): bool
    {
        $existing = self::find($id);
        if ($existing === null) {
            return false;
        }

        $pdo = Database::connection();
        $isDefault = isset($data['is_default']) ? (!empty($data['is_default']) ? 1 : 0) : (int) $existing['is_default'];

        if ($isDefault === 1) {
            $pdo->exec('UPDATE providers SET is_default = 0');
        }

        $apiKeyEncrypted = $existing['api_key_encrypted'] !== null ? (string) $existing['api_key_encrypted'] : null;
        if (!empty($data['clear_api_key'])) {
            $apiKeyEncrypted = null;
        } elseif (isset($data['api_key']) && trim((string) $data['api_key']) !== '') {
            $apiKeyEncrypted = Security::encrypt(trim((string) $data['api_key']));
        }

        $merged = array_merge($existing, $data);
        $params = self::bindPayload($merged, $apiKeyEncrypted, $isDefault);
        $params['id'] = $id;

        $stmt = $pdo->prepare(
            'UPDATE providers SET
                name = :name,
                protocol = :protocol,
                server_flavor = :server_flavor,
                base_url = :base_url,
                model_name = :model_name,
                api_key_encrypted = :api_key_encrypted,
                routing_mode = :routing_mode,
                is_local = :is_local,
                supports_vision = :supports_vision,
                supports_reasoning = :supports_reasoning,
                reasoning_param = :reasoning_param,
                default_reasoning_level = :default_reasoning_level,
                default_temperature = :default_temperature,
                default_top_p = :default_top_p,
                context_window = :context_window,
                max_output_tokens = :max_output_tokens,
                model_weights_gb = :model_weights_gb,
                kv_mb_per_1k_ctx = :kv_mb_per_1k_ctx,
                compute_overhead_gb = :compute_overhead_gb,
                keep_alive = :keep_alive,
                default_system_instruction = :default_system_instruction,
                extra_headers_json = :extra_headers_json,
                extra_body_json = :extra_body_json,
                is_default = :is_default,
                is_active = :is_active
             WHERE id = :id'
        );

        return $stmt->execute($params);
    }

    public static function delete(int $id): bool
    {
        $stmt = Database::connection()->prepare('DELETE FROM providers WHERE id = :id');
        return $stmt->execute(['id' => $id]);
    }

    /** @param array<string, mixed> $row */
    public static function decryptedApiKey(array $row): string
    {
        $encrypted = isset($row['api_key_encrypted']) ? (string) $row['api_key_encrypted'] : '';
        return $encrypted === '' ? '' : Security::decrypt($encrypted);
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function toPublicArray(array $row): array
    {
        $decrypted = self::decryptedApiKey($row);

        return [
            'id' => (int) $row['id'],
            'name' => (string) $row['name'],
            'protocol' => (string) $row['protocol'],
            'server_flavor' => (string) $row['server_flavor'],
            'base_url' => (string) $row['base_url'],
            'model_name' => (string) $row['model_name'],
            'has_api_key' => $decrypted !== '',
            'api_key_masked' => Security::maskSecret($decrypted),
            'routing_mode' => (string) $row['routing_mode'],
            'is_local' => (bool) $row['is_local'],
            'supports_vision' => (bool) $row['supports_vision'],
            'supports_reasoning' => (bool) $row['supports_reasoning'],
            'reasoning_param' => (string) $row['reasoning_param'],
            'default_reasoning_level' => (string) $row['default_reasoning_level'],
            'default_temperature' => (float) $row['default_temperature'],
            'default_top_p' => (float) $row['default_top_p'],
            'context_window' => (int) $row['context_window'],
            'max_output_tokens' => (int) $row['max_output_tokens'],
            'model_weights_gb' => (float) $row['model_weights_gb'],
            'kv_mb_per_1k_ctx' => (float) $row['kv_mb_per_1k_ctx'],
            'compute_overhead_gb' => (float) $row['compute_overhead_gb'],
            'keep_alive' => (string) $row['keep_alive'],
            'default_system_instruction' => (string) ($row['default_system_instruction'] ?? ''),
            'extra_headers_json' => (string) ($row['extra_headers_json'] ?? ''),
            'extra_body_json' => (string) ($row['extra_body_json'] ?? ''),
            'is_default' => (bool) $row['is_default'],
            'is_active' => (bool) $row['is_active'],
            'created_at' => (string) ($row['created_at'] ?? ''),
            'updated_at' => (string) ($row['updated_at'] ?? ''),
        ];
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    private static function bindPayload(array $data, ?string $apiKeyEncrypted, int $isDefault): array
    {
        $protocol = (string) ($data['protocol'] ?? 'openai-mlx');
        if (!in_array($protocol, ['ollama', 'openai-mlx', 'gemini'], true)) {
            $protocol = 'openai-mlx';
        }

        $routingMode = (string) ($data['routing_mode'] ?? 'proxy');
        if (!in_array($routingMode, ['proxy', 'direct'], true)) {
            $routingMode = 'proxy';
        }

        $reasoningParam = (string) ($data['reasoning_param'] ?? 'none');
        if (!in_array($reasoningParam, ['none', 'openai_effort', 'ollama_think', 'gemini_budget'], true)) {
            $reasoningParam = 'none';
        }

        $extraHeaders = trim((string) ($data['extra_headers_json'] ?? ''));
        $extraBody = trim((string) ($data['extra_body_json'] ?? ''));

        return [
            'name' => trim((string) ($data['name'] ?? 'Unnamed Model')),
            'protocol' => $protocol,
            'server_flavor' => trim((string) ($data['server_flavor'] ?? ($protocol === 'ollama' ? 'ollama' : ($protocol === 'gemini' ? 'gemini' : 'mlx-lm')))),
            'base_url' => rtrim(trim((string) ($data['base_url'] ?? '')), '/'),
            'model_name' => trim((string) ($data['model_name'] ?? '')),
            'api_key_encrypted' => $apiKeyEncrypted,
            'routing_mode' => $routingMode,
            'is_local' => isset($data['is_local']) ? (!empty($data['is_local']) ? 1 : 0) : ($protocol === 'gemini' ? 0 : 1),
            'supports_vision' => !empty($data['supports_vision']) ? 1 : 0,
            'supports_reasoning' => !empty($data['supports_reasoning']) ? 1 : 0,
            'reasoning_param' => $reasoningParam,
            'default_reasoning_level' => trim((string) ($data['default_reasoning_level'] ?? 'medium')),
            'default_temperature' => max(0.0, min(2.0, (float) ($data['default_temperature'] ?? 0.2))),
            'default_top_p' => max(0.05, min(1.0, (float) ($data['default_top_p'] ?? 0.95))),
            'context_window' => max(512, (int) ($data['context_window'] ?? 8192)),
            'max_output_tokens' => max(64, (int) ($data['max_output_tokens'] ?? 4096)),
            'model_weights_gb' => max(0.0, (float) ($data['model_weights_gb'] ?? 0.0)),
            'kv_mb_per_1k_ctx' => max(0.0, (float) ($data['kv_mb_per_1k_ctx'] ?? 0.0)),
            'compute_overhead_gb' => max(0.0, (float) ($data['compute_overhead_gb'] ?? 1.0)),
            'keep_alive' => trim((string) ($data['keep_alive'] ?? '10m')),
            'default_system_instruction' => isset($data['default_system_instruction']) && $data['default_system_instruction'] !== ''
                ? (string) $data['default_system_instruction']
                : null,
            'extra_headers_json' => $extraHeaders !== '' ? $extraHeaders : null,
            'extra_body_json' => $extraBody !== '' ? $extraBody : null,
            'is_default' => $isDefault,
            'is_active' => isset($data['is_active']) ? (!empty($data['is_active']) ? 1 : 0) : 1,
        ];
    }
}