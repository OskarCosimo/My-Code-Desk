<?php
// app/Core/Response.php

declare(strict_types=1);

namespace App\Core;

final class Response
{
    /** @param array<string, mixed> $data */
    public static function json(array $data, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store, no-cache, must-revalidate');
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    /** @param array<string, mixed> $extra */
    public static function error(string $message, int $status = 400, array $extra = []): never
    {
        self::json(array_merge(['ok' => false, 'error' => $message], $extra), $status);
    }

    public static function redirect(string $path, int $status = 302): never
    {
        $target = preg_match('#^https?://#i', $path) ? $path : Config::url($path);
        header('Location: ' . $target, true, $status);
        exit;
    }

    public static function startSse(): void
    {
        @set_time_limit(0);
        @ini_set('output_buffering', 'off');
        @ini_set('zlib.output_compression', '0');

        while (ob_get_level() > 0) {
            ob_end_flush();
        }

        header('Content-Type: text/event-stream; charset=utf-8');
        header('Cache-Control: no-cache, no-transform');
        header('Connection: keep-alive');
        header('X-Accel-Buffering: no');

        // Send 2KB SSE comment padding so Apache/FastCGI proxies start flushing chunks immediately.
        echo ':' . str_repeat(' ', 2048) . "\n\n";
        flush();
    }

    /** @param array<string, mixed> $payload */
    public static function sendSseEvent(string $event, array $payload): void
    {
        echo 'event: ' . $event . "\n";
        echo 'data: ' . json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n\n";

        if (ob_get_level() > 0) {
            @ob_flush();
        }
        flush();
    }

    /** @return array<string, mixed> */
    public static function readJsonBody(): array
    {
        $raw = file_get_contents('php://input');
        if ($raw === false || trim($raw) === '') {
            return [];
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            return [];
        }

        // Transparently unwrap base64 envelopes used to prevent WAF false positives on code/prompts.
        if (isset($decoded['_b64']) && is_string($decoded['_b64'])) {
            $unpacked = base64_decode($decoded['_b64'], true);
            if ($unpacked !== false) {
                $inner = json_decode($unpacked, true);
                if (is_array($inner)) {
                    return $inner;
                }
            }
        }

        return $decoded;
    }
}
